import { useEffect, useRef } from 'react';
import { Alert, AppState, Linking, Platform } from 'react-native';
import * as Location from 'expo-location';
import { descargarDelDia } from '@/api/descargaDelDia';
import { enviarUbicacionJornada, obtenerJornada } from '@/api/jornada';
import type { Ubicacion } from '@/api/ruta';
import { obtenerServiciosProgramados } from '@/api/servicios';
import { sincronizarTodo } from '@/api/sincronizador';
import { enviarUbicacion, type ExtrasUbicacion } from '@/api/ubicacion';
import { anotarEnviadosTrasRecuperar, leerEstadoConexion, suscribirConexion } from '@/conexion/estadoConexion';
import { entorno } from '@/config/entorno';
import { useSesion } from '@/sesion/SesionContext';
import { perfilDe } from '@/utilidades/perfil';
import { jornadaEnCurso } from '@/utilidades/jornada';
import { jornadaReciente, olvidarJornada, recordarJornada } from '@/utilidades/jornadaActual';
import { olvidarPosicion, recordarPosicion } from '@/utilidades/posicionActual';

/** Estados de la OS en los que el back acepta la posición del técnico (SP_RegistrarUbicacionMovil). */
const ESTADOS_EN_CURSO = ['en_ruta', 'en_ejecucion', 'pausada'];
const CADA_LATIDO_MS = 45_000;
const CADA_COLA_MS = 30_000;
const LISTA_VIGENTE_MS = 120_000;
const POSICION_VIGENTE_MS = 3 * 60_000;
const JORNADA_VIGENTE_MS = 120_000;

/**
 * Trabajo de fondo de la app mientras el técnico la tiene abierta (no pinta nada). Se monta en las pestañas, o sea, apenas
 * entra con su sesión:
 *  1. GPS: pide el permiso de ubicación y, si el GPS del teléfono está apagado, pide encenderlo; sigue la posición mientras la app
 *     está en primer plano (se pausa al salir, para cuidar la batería, y se retoma al volver).
 *  2. Seguimiento (HU-51): mientras el técnico tiene un servicio en curso (en ruta, en ejecución o en pausa) envía su posición al
 *     back cada ~45 s para el Seguimiento Operativo de la intranet. Sin servicio en curso no se envía nada; sin conexión se omite.
 *     HU-20: con la JORNADA en curso (inicio de labores marcado, sin fin de labores) también envía su posición, aunque no haya un servicio en curso: es lo que
 *     muestra al técnico en el mapa y alimenta la alerta de Jefatura «Sin movimiento» (10 min sin moverse).
 *  3. Todo lo guardado en el teléfono sin conexión (HU-18: jornada, llegadas, acciones de los equipos, demoras, trabajo del equipo, evidencias, gastos y guardados del asistente):
 *     lo envía `sincronizarTodo`, en orden y sin botón, al abrir la app, al volver a ella, cada 30 s y EN CUANTO vuelve la señal (el aviso «Conexión recuperada» dice cuántos
 *     registros salieron).
 *  4. Descarga del día (HU-18): la primera vez que se abre la app con señal cada día (y al volver la señal si aún no se pudo) baja y guarda en el teléfono la agenda, las órdenes,
 *     los formatos, los correlativos reservados y los contactos para poder trabajar sin señal (`descargarDelDia`).
 * El perfil de Jefatura no sale a ruta: no se le pide ubicación.
 */
export function MonitorCampo() {
  const { sesion } = useSesion();
  const token = sesion?.token ?? null;
  const idUsuario = sesion?.usuario.idUsuario ?? 0;
  const esTecnico = !!sesion && perfilDe(sesion.usuario) !== 'jefatura';
  const activo = !!token && esTecnico && !entorno.usarMock && Platform.OS !== 'web';

  const posicion = useRef<{ u: Ubicacion; extras: ExtrasUbicacion; en: number } | null>(null);
  const servicios = useRef<{ ids: number[]; en: number }>({ ids: [], en: 0 });
  const ultimoLatido = useRef(0);
  const avisoGps = useRef(false);
  /** Diálogo del sistema abierto (permiso o "Activar ubicación") y hasta cuándo se ignora el regreso a primer plano que provoca al cerrarse. */
  const dialogo = useRef({ enCurso: false, hasta: 0 });

  // 1 y 2 · GPS y seguimiento
  useEffect(() => {
    if (!activo || !token) return;
    let vigente = true;
    let suscripcion: Location.LocationSubscription | null = null;
    let latiendo = false;
    let rechazosEncender = 0;

    function avisarGps(motivo: 'permiso' | 'apagado') {
      if (avisoGps.current) return; // no se apila: solo uno visible a la vez; al cerrarlo, el próximo regreso a la app lo vuelve a mostrar si sigue apagada
      avisoGps.current = true;
      const cerrar = () => {
        avisoGps.current = false;
      };
      Alert.alert(
        'Activa tu ubicación',
        motivo === 'permiso'
          ? 'Permite el acceso a la ubicación para que Operaciones vea tu posición mientras tienes un servicio en curso y puedas registrar demoras y tu llegada.'
          : 'Enciende el GPS del teléfono para que Operaciones vea tu posición mientras tienes un servicio en curso y puedas registrar demoras y tu llegada.',
        [
          { text: 'Ahora no', style: 'cancel', onPress: cerrar },
          {
            text: 'Abrir ajustes',
            onPress: () => {
              cerrar();
              void Linking.openSettings();
            },
          },
        ],
        { onDismiss: cerrar },
      );
    }

    async function latir() {
      const pos = posicion.current;
      if (latiendo || !token || !pos || Date.now() - pos.en > POSICION_VIGENTE_MS) return;
      if (Date.now() - ultimoLatido.current < CADA_LATIDO_MS - 5_000) return;
      latiendo = true;
      try {
        if (Date.now() - servicios.current.en > LISTA_VIGENTE_MS) {
          const lista = await obtenerServiciosProgramados(token, 'todos', '');
          servicios.current = { ids: [...new Set(lista.filter((s) => ESTADOS_EN_CURSO.includes(s.estadoOs)).map((s) => s.idOs))], en: Date.now() };
        }
        ultimoLatido.current = Date.now();
        for (const idOs of servicios.current.ids) await enviarUbicacion(token, idOs, pos.u, pos.extras).catch(() => undefined);
        // HU-20: jornada en curso (el estado lo deja la pantalla «Reloj marcador»; si no lo conoce, se consulta al servidor cada 2 min)
        let estadoJornada = jornadaReciente(JORNADA_VIGENTE_MS);
        if (!estadoJornada) {
          try {
            estadoJornada = (await obtenerJornada(token)).estado;
            recordarJornada(estadoJornada);
          } catch {
            estadoJornada = null;
          }
        }
        if (estadoJornada && jornadaEnCurso(estadoJornada)) await enviarUbicacionJornada(token, pos.u, pos.extras).catch(() => undefined);
      } catch {
        // sin conexión: se intenta en el siguiente latido
      } finally {
        latiendo = false;
      }
    }

    async function iniciarGps() {
      if (suscripcion) return;
      try {
        // Los diálogos del sistema (permiso y "Activar ubicación") sacan a la app de primer plano y al cerrarse la devuelven, y ese regreso volvería a
        // llamar a esta función: sin freno entraría en bucle (y taparía el diálogo del micrófono del Asistente). Mientras hay un diálogo abierto, y 2,5 s
        // después de cerrarse, se ignora ese regreso; en cualquier OTRO regreso a la app (p. ej. el técnico apagó la ubicación) se vuelve a comprobar.
        if (dialogo.current.enCurso || Date.now() < dialogo.current.hasta) return;
        let permiso = await Location.getForegroundPermissionsAsync();
        if (permiso.status !== 'granted') {
          if (!permiso.canAskAgain) return avisarGps('permiso');
          dialogo.current.enCurso = true;
          try {
            permiso = await Location.requestForegroundPermissionsAsync();
          } finally {
            dialogo.current = { enCurso: false, hasta: Date.now() + 2_500 };
          }
          if (permiso.status !== 'granted') return avisarGps('permiso');
        }
        if (Platform.OS === 'android' && !(await Location.hasServicesEnabledAsync())) {
          dialogo.current.enCurso = true;
          let activada = true;
          try {
            await Location.enableNetworkProviderAsync(); // diálogo del sistema: "Activar ubicación"
          } catch {
            activada = false; // "No, gracias" (o el sistema no pudo mostrar el diálogo)
          } finally {
            dialogo.current = { enCurso: false, hasta: Date.now() + (activada ? 2_500 : 900) };
          }
          if (!activada) {
            // Con "No, gracias" el diálogo vuelve a salir de inmediato (~1 s). Si lo rechaza 3 veces seguidas se muestra el aviso con "Abrir ajustes" como salida
            // (por si el teléfono no puede mostrar el diálogo) y no se vuelve a pedir hasta cerrarlo.
            rechazosEncender += 1;
            if (rechazosEncender >= 3) {
              rechazosEncender = 0;
              return avisarGps('apagado');
            }
            setTimeout(() => void vigilarUbicacion(), 1_000);
            return;
          }
          rechazosEncender = 0;
        }
        const nueva = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, timeInterval: 30_000, distanceInterval: 15 },
          (p) => {
            if (p.mocked) return; // GPS falso: se ignora (igual que al registrar demoras y llegada)
            const u: Ubicacion = {
              latitud: p.coords.latitude,
              longitud: p.coords.longitude,
              precisionMetros: Math.max(0, Math.round((p.coords.accuracy ?? 999) * 10) / 10),
            };
            recordarPosicion(u); // respaldo para las pantallas que piden el GPS (llegada, demoras)
            posicion.current = {
              u,
              // Velocidad (m/s → km/h) y altitud, si el teléfono las da: el panel GPS de la intranet las muestra
              extras: {
                velocidadKmh: p.coords.speed != null && p.coords.speed >= 0 ? Math.round(p.coords.speed * 3.6 * 10) / 10 : null,
                altitudM: p.coords.altitude != null ? Math.round(p.coords.altitude * 10) / 10 : null,
              },
              en: Date.now(),
            };
            void latir();
          },
        );
        if (vigente && !suscripcion) suscripcion = nueva;
        else nueva.remove();
      } catch {
        // sin GPS por ahora: se vuelve a intentar cuando la app regrese a primer plano
      }
    }

    function pausarGps() {
      suscripcion?.remove();
      suscripcion = null;
    }

    /**
     * La ubicación puede apagarse con la app abierta (panel rápido de Android): el sistema no avisa, así que se comprueba cada pocos segundos. Al detectarlo se
     * corta el seguimiento y se pide encenderla de inmediato (diálogo del sistema "Activar"); con "No, gracias" vuelve a salir en ~1 s, y al 3.er rechazo
     * seguido aparece el aviso con "Abrir ajustes". En cuanto se enciende, el seguimiento se retoma solo. No se pide nada mientras haya un diálogo abierto.
     */
    async function vigilarUbicacion() {
      if (!vigente || AppState.currentState !== 'active' || avisoGps.current) return;
      if (dialogo.current.enCurso || Date.now() < dialogo.current.hasta) return;
      try {
        const [encendida, permiso] = await Promise.all([Location.hasServicesEnabledAsync(), Location.getForegroundPermissionsAsync()]);
        if (encendida && permiso.status === 'granted') {
          if (!suscripcion) void iniciarGps();
          return;
        }
        pausarGps();
        void iniciarGps();
      } catch {
        // sin respuesta del sistema por ahora: se vuelve a comprobar en el siguiente ciclo
      }
    }

    void iniciarGps();
    const reloj = setInterval(() => void latir(), CADA_LATIDO_MS);
    const vigilancia = setInterval(() => void vigilarUbicacion(), 2_000);
    const estadoApp = AppState.addEventListener('change', (e) => (e === 'active' ? void iniciarGps() : pausarGps()));
    return () => {
      vigente = false;
      clearInterval(reloj);
      clearInterval(vigilancia);
      estadoApp.remove();
      pausarGps();
      olvidarPosicion();
      olvidarJornada();
    };
  }, [activo, token]);

  // 3 · Envío de todo lo guardado sin conexión (HU-18)
  useEffect(() => {
    if (!activo || !token || !idUsuario) return;
    const mostrados = new Set<string>();
    let vigente = true;

    function avisar(avisos: string[]) {
      const nuevos = avisos.filter((a) => !mostrados.has(a));
      nuevos.forEach((a) => mostrados.add(a));
      if (vigente && nuevos.length > 0) Alert.alert('Registros guardados', nuevos.join('\n\n'));
    }

    function avisarListos(listos: string[]) {
      const nuevos = listos.filter((a) => !mostrados.has(a));
      nuevos.forEach((a) => mostrados.add(a));
      if (vigente && nuevos.length > 0) Alert.alert('Ya puedes cerrar el servicio', nuevos.join('\n\n'));
    }

    async function enviar() {
      if (!token || AppState.currentState !== 'active') return;
      try {
        const r = await sincronizarTodo(token, idUsuario);
        avisar(r.avisos);
        avisarListos(r.listos);
        // Si la señal volvió hace poco, el aviso «Conexión recuperada» dice cuántos registros salieron
        if (r.enviadas > 0) anotarEnviadosTrasRecuperar(r.enviadas);
      } catch {
        // se reintenta en el siguiente ciclo
      }
    }

    void enviar();
    const reloj = setInterval(() => void enviar(), CADA_COLA_MS);
    const estadoApp = AppState.addEventListener('change', (e) => {
      if (e === 'active') void enviar();
    });
    // En cuanto el estado pasa de «sin conexión» a «en línea» se envía todo, sin esperar al siguiente ciclo
    let estabaEnLinea = leerEstadoConexion().enLinea;
    const bajaConexion = suscribirConexion(() => {
      const enLinea = leerEstadoConexion().enLinea;
      if (enLinea && !estabaEnLinea) void enviar();
      estabaEnLinea = enLinea;
    });
    return () => {
      vigente = false;
      clearInterval(reloj);
      estadoApp.remove();
      bajaConexion();
    };
  }, [activo, token, idUsuario]);

  // 4 · Descarga por adelantado (HU-18): al abrir la app, al volver la señal y cada 15 min se revisa la agenda; si cambió, se descarga
  useEffect(() => {
    if (!activo || !token || !idUsuario) return;
    const descargar = () => {
      if (AppState.currentState === 'active') void descargarDelDia(token, idUsuario);
    };
    descargar();
    const estadoApp = AppState.addEventListener('change', (e) => {
      if (e === 'active') descargar();
    });
    // Con la app abierta se revisa cada 3 min si toca (la descarga decide: 5 min si quedó algo sin bajar, 15 min si todo bajó); una orden nueva o reprogramada se descarga sola
    const revision = setInterval(descargar, 3 * 60_000);
    let estabaEnLinea = leerEstadoConexion().enLinea;
    const bajaConexion = suscribirConexion(() => {
      const enLinea = leerEstadoConexion().enLinea;
      if (enLinea && !estabaEnLinea) descargar();
      estabaEnLinea = enLinea;
    });
    return () => {
      clearInterval(revision);
      estadoApp.remove();
      bajaConexion();
    };
  }, [activo, token, idUsuario]);

  return null;
}
