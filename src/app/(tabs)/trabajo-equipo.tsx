import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cerrarEquipoProvisional } from '@/api/colaTrabajo';
import { ErrorApi } from '@/api/cliente';
import { precargarEquipo } from '@/api/descargaDelDia';
import { sincronizarTodo } from '@/api/sincronizador';
import { nombreDeCodigo, obtenerCatalogo } from '@/api/catalogos';
import type { SolicitudCorrelativo } from '@/api/correlativos';
import type { Evidencias } from '@/api/evidencias';
import { generarInforme, validarCierre, type CabeceraInforme, type CierreEquipo } from '@/api/informe';
import { guardarProgreso, marcarProgresoPorFirmar } from '@/api/progreso';
import { visitaDe } from '@/api/visita';
import { horaRespaldo, leerRespaldo } from '@/api/respaldo';
import { obtenerTrabajoEquipoConRespaldo, type EtapaTrabajo } from '@/api/trabajo';
import { Aviso } from '@/componentes/Aviso';
import { CertificadoModal } from '@/componentes/CertificadoModal';
import { CierreEquipoModal } from '@/componentes/CierreEquipoModal';
import { EncabezadoApp } from '@/componentes/EncabezadoApp';
import { HistorialEquipoModal } from '@/componentes/HistorialEquipoModal';
import { useConsulta } from '@/hooks/useConsulta';
import { useCapturasPendientes } from '@/hooks/useCapturasPendientes';
import { useDiseno } from '@/hooks/useDiseno';
import { useTrabajoPendiente } from '@/hooks/useTrabajoPendiente';
import { useSesion } from '@/sesion/SesionContext';
import { colores, radios } from '@/tema/colores';
import { porcentaje } from '@/utilidades/progreso';
import { avanceEtapas, etapaResuelta, etapasPorResolver, rutaDeEtapa, textoEstadoEtapa, textoPendientesPorResolver } from '@/utilidades/trabajo';
import { textoRegistros, trabajoConCorrelativoPedido, trabajoConFotosEnCola, trabajoConPendientes } from '@/utilidades/trabajoPendiente';

/**
 * HU-08 — Trabajo en el equipo.
 *  - Cabecera: servicio (sigla y tipo), equipo, tipo de orden definido por la RQ (OS = Servicio técnico · OM = Metrología), tiempos y avance.
 *  - Las 5 etapas con su estado: Variables ambientales (HU-09), Registro fotográfico, Ensayos y Calibración (bloqueada hasta guardar las variables),
 *    Cabecera del informe y Correlativo y certificado (HU-14: solicitud a Metrología, Mis tickets y el modal "Correlativo y certificado"). Las que aún no tienen
 *    pantalla avisan que se habilitan más adelante.
 *  - HU-16 · Hard Stop: "Finalizar trabajo en equipo" siempre responde. El servidor valida las 5 etapas con una sola regla: con pendientes muestra "No es posible
 *    finalizar el trabajo en el equipo" (pendientes por etapa; "Revisar pendientes" marca en rojo las etapas y ofrece "Ir al primer pendiente"); con todo conforme,
 *    "Validación completa" y "Generar informe técnico", que completa el equipo y sigue a Firma de informes (HU-17).
 *  - HU-18 · Sin conexión: las etapas con datos guardados en el teléfono (variables, ensayos, cabecera) muestran «en el teléfono» y su estado calculado aquí; mientras haya algo sin
 *    enviar con señal NO se puede finalizar el equipo: el Hard Stop lo valida el servidor. SIN señal se permite un CIERRE PROVISIONAL (con las etapas completas en el teléfono):
 *    queda guardado, el servicio sigue a la vista y, al volver la señal, se envía el informe y se avisa al técnico que ya puede cerrar el servicio conformemente.
 */
export default function PantallaTrabajoEquipo() {
  const { sesion } = useSesion();
  const usuario = sesion?.usuario;
  const d = useDiseno();
  const params = useLocalSearchParams<{ id?: string; equipo?: string; usar?: string }>();
  const idOs = Number(params.id);
  const idOsEquipo = Number(params.equipo);
  const valido = Number.isInteger(idOs) && idOs > 0 && Number.isInteger(idOsEquipo) && idOsEquipo > 0;
  const [mensaje, setMensaje] = useState<{ tipo: 'error' | 'info'; texto: string } | null>(null);
  // HU-14: "Usar correlativo" (desde Mis tickets o la solicitud) llega con `usar=<marca>` (distinta cada vez) y abre el modal "Correlativo y certificado"
  const [usarAtendido, setUsarAtendido] = useState<string | null>(null);
  const modalCertificado = valido && !!params.usar && params.usar !== usarAtendido;
  // HU-16: Hard Stop de cierre
  const [cierre, setCierre] = useState<CierreEquipo | null>(null);
  const [cierreAbierto, setCierreAbierto] = useState(false);
  const [errorCierre, setErrorCierre] = useState<string | null>(null);
  const [generando, setGenerando] = useState(false);
  const [revisando, setRevisando] = useState(false);
  const [verHistorial, setVerHistorial] = useState(false);
  const token = sesion?.token ?? '';
  const [enviando, setEnviando] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);

  // HU-18: lo guardado en el teléfono sin enviar; al terminar un envío (`enviadas`) se vuelve a leer del servidor
  const { pendientes, enviadas } = useTrabajoPendiente(usuario?.idUsuario ?? 0, idOs, idOsEquipo);
  // Cierre provisional (sin señal): el informe se genera al volver la conexión; el servicio sigue a la vista
  const cierreProvisional = pendientes.some((p) => p.tipo === 'cierre');
  const pendientesDeTrabajo = pendientes.filter((p) => p.tipo !== 'cierre');

  const { datos, cargando, recargando, error, recargar } = useConsulta(async (token) => {
    if (!valido) throw new ErrorApi('Servicio o equipo no válido.', 400, 1);
    const [r, cargos] = await Promise.all([
      obtenerTrabajoEquipoConRespaldo(token, usuario?.idUsuario ?? 0, idOs, idOsEquipo),
      obtenerCatalogo(token, 'CARGO_USUARIO').catch(() => undefined),
    ]);
    // Lo último descargado de la cabecera del informe: con él se sabe si lo guardado en el teléfono la deja completa (etapa «Conforme»)
    const cabeceraInforme = await leerRespaldo<CabeceraInforme>(usuario?.idUsuario ?? 0, `informe.${idOs}.${idOsEquipo}`).catch(() => null);
    // Lo último descargado del registro fotográfico: con él y las tomas en cola se sabe si las fotos quedan completas en el teléfono
    const panelEvidencias = await leerRespaldo<Evidencias>(usuario?.idUsuario ?? 0, `evidencias.${idOs}.${idOsEquipo}`).catch(() => null);
    // Lo último descargado de la solicitud de correlativo: con él se sabe si el técnico ya pidió el correlativo anticipado
    const solicitudCorrelativo = await leerRespaldo<SolicitudCorrelativo>(usuario?.idUsuario ?? 0, `correlativo.solicitud.${idOs}.${idOsEquipo}`).catch(() => null);
    return { trabajo: r.datos, sinConexion: r.sinConexion, guardadoEn: r.guardadoEn, cargos, cabeceraInforme, panelEvidencias, solicitudCorrelativo };
  }, `${params.id ?? ''}|${params.equipo ?? ''}|${enviadas}`);

  // Con señal, se deja en el teléfono lo que las demás etapas (fotos, ensayos, cabecera, correlativo) necesitarán si luego se pierde la señal
  const trabajoEnLinea = !!datos && !datos.sinConexion;
  useEffect(() => {
    if (trabajoEnLinea && valido && token) void precargarEquipo(token, usuario?.idUsuario ?? 0, idOs, idOsEquipo);
  }, [trabajoEnLinea, valido, token, usuario?.idUsuario, idOs, idOsEquipo, enviadas]);

  // Al volver de una etapa (p. ej. de guardar las variables) se relee
  const primeraVez = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (primeraVez.current) primeraVez.current = false;
      else void recargar();
    }, [recargar]),
  );

  const cargo = nombreDeCodigo(datos?.cargos, usuario?.cargo) ?? usuario?.cargo ?? 'Técnico de Campo';
  const capturasEnCola = useCapturasPendientes(usuario?.idUsuario, idOs, idOsEquipo);
  const t = useMemo(() => {
    if (!datos?.trabajo) return undefined;
    const conTrabajo = trabajoConPendientes(datos.trabajo, pendientes, datos.cabeceraInforme);
    const conFotos = trabajoConFotosEnCola(conTrabajo, datos.panelEvidencias, new Set(capturasEnCola.map((c) => c.codigo as string)));
    // Solo sin señal: con señal el servidor valida la etapa del correlativo de verdad
    return datos.sinConexion ? trabajoConCorrelativoPedido(conFotos, datos.solicitudCorrelativo) : conFotos;
  }, [datos, pendientes, capturasEnCola]);
  const c = t?.cabecera;

  // HU-21: el trabajo en curso queda en "Progreso Guardado" (paso donde se quedó y avance); al completarse el equipo sale de la lista
  const idUsuario = usuario?.idUsuario ?? 0;
  const pasoActual = t ? (etapasPorResolver(t.etapas)[0]?.nombre ?? 'Finalizar trabajo en equipo') : '';
  const estadoEquipo = c?.estado ?? '';
  const conformes = c?.etapasConformes ?? 0;
  const totalEtapas = c?.etapasTotal ?? 5;
  const tituloProgreso = c ? [c.nombre, c.codigoTw ?? c.codigoCliente].filter(Boolean).join(' · ') : '';
  const subtituloProgreso = c ? `${c.tipoOrden} ${c.numeroOs.replace(/^(OS|OM)-?/i, '')}${c.cliente ? ` · ${c.cliente}` : ''}` : '';
  useEffect(() => {
    if (!valido || !idUsuario || !estadoEquipo || datos?.sinConexion) return;
    const id = `srv-${idOs}-${idOsEquipo}`;
    if (estadoEquipo === 'completado') {
      void visitaDe(idOs).then((v) => marcarProgresoPorFirmar(idUsuario, id, v));
      return;
    }
    void guardarProgreso(idUsuario, {
      id,
      tipo: 'servicio',
      titulo: tituloProgreso,
      subtitulo: subtituloProgreso,
      paso: pasoActual,
      porcentaje: porcentaje(conformes, totalEtapas),
      ruta: '/trabajo-equipo',
      params: { id: String(idOs), equipo: String(idOsEquipo) },
      descartable: false,
    });
  }, [valido, idUsuario, idOs, idOsEquipo, estadoEquipo, pasoActual, conformes, totalEtapas, tituloProgreso, subtituloProgreso, datos?.sinConexion]);

  function abrirEtapa(e: EtapaTrabajo) {
    setMensaje(null);
    if (e.estado === 'bloqueado') return setMensaje({ tipo: 'info', texto: `${e.nombre}: ${e.detalle ?? 'etapa bloqueada.'}` });
    if (!e.disponible) return setMensaje({ tipo: 'info', texto: `${e.nombre} se habilita en la siguiente etapa de la app.` });
    const ruta = rutaDeEtapa(e.codigo);
    if (!ruta) return;
    // La cabecera del informe recibe el equipo como `eq` (ruta /cabecera-informe?id&eq&tab); las demás pantallas, como `equipo`
    const params = ruta === '/cabecera-informe' ? { id: String(idOs), eq: String(idOsEquipo), tab: 'datos' } : { id: String(idOs), equipo: String(idOsEquipo) };
    router.push({ pathname: ruta, params } as Href);
  }

  /** HU-16: el servidor valida las 5 etapas y la app muestra el modal que corresponda. */
  /** Resultado visible del toque: aviso en pantalla (con scroll hasta él) y alerta, para que nunca quede en silencio. */
  function avisar(tipo: 'error' | 'info', texto: string, titulo = 'Finalizar trabajo') {
    setMensaje({ tipo, texto });
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    Alert.alert(titulo, texto);
  }

  async function abrirCierre() {
    setMensaje(null);
    if (enviando) return;
    if (cierreProvisional && !datos?.sinConexion) {
      // Con señal: el cierre provisional guardado se envía solo; se intenta enviar ahora mismo
      setEnviando(true);
      try {
        const r = await sincronizarTodo(token, idUsuario);
        void recargar();
        return avisar('info', r.sinConexion ? 'Sin conexión con el servidor: el cierre provisional sigue guardado y se enviará solo.' : r.avisos.length > 0 ? r.avisos.join(' ') : r.pendientes > 0 ? `Aún quedan ${r.pendientes} registros por enviar; se reintentará solo.` : 'Cierre provisional enviado. Te avisaremos para cerrar el servicio.', 'Cierre provisional');
      } catch {
        return avisar('error', 'No se pudo enviar el cierre provisional. Se reintentará solo cuando haya señal.', 'Cierre provisional');
      } finally {
        setEnviando(false);
      }
    }
    if (cierreProvisional) {
      return avisar('info', 'El cierre provisional de este equipo ya está guardado en el teléfono: cuando vea señal se enviará el informe a la intranet y te avisaremos para cerrar el servicio.', 'Cierre provisional');
    }
    // Sin señal: cierre PROVISIONAL (el servidor valida el Hard Stop y genera el informe al volver la conexión)
    if (datos?.sinConexion) return void ofrecerCierreProvisional();
    // HU-18: el Hard Stop lo valida el servidor con TODO lo registrado; con señal y trabajo sin enviar se espera a que se envíe
    if (pendientesDeTrabajo.length > 0) {
      setEnviando(true);
      try {
        await sincronizarTodo(token, idUsuario);
      } catch {
        // se informa abajo
      } finally {
        setEnviando(false);
      }
      void recargar();
      return avisar('info', `Había ${textoRegistros(pendientesDeTrabajo.length)} guardados en el teléfono; se intentó enviarlos ahora. Toca de nuevo «Finalizar trabajo en equipo» en unos segundos. Si sigue igual, abre la etapa marcada «en el teléfono» y revisa el error.`);
    }
    setErrorCierre(null);
    setCierre(null);
    setCierreAbierto(true);
    try {
      setCierre(await validarCierre(token, idOs, idOsEquipo));
    } catch (e) {
      if (e instanceof ErrorApi && e.estadoHttp === 0) {
        setCierreAbierto(false);
        return void ofrecerCierreProvisional();
      }
      setErrorCierre(e instanceof Error ? e.message : 'No se pudo validar el cierre del equipo.');
    }
  }

  /** Sin señal: con las etapas completas en el teléfono se ofrece el cierre provisional (las fotos pueden estar en cola: la IA las valida al llegar y el servidor acepta solas las que rechace). */
  async function ofrecerCierreProvisional() {
    const faltan = etapasPorResolver(t?.etapas ?? []);
    if (!t || faltan.length > 0) {
      return avisar('error', `Sin señal no se puede cerrar el equipo ni de forma provisional: falta completar ${faltan.map((e) => e.nombre).join(', ') || 'el trabajo del equipo'}.`, 'Cierre provisional');
    }
    Alert.alert(
      'Cierre provisional',
      'No hay señal. Con lo guardado en el teléfono el trabajo está completo. Cuando vea señal se enviará el informe a la intranet y el servidor revisará que todo esté conforme. El servicio seguirá a la vista y te avisaremos para que lo cierres conformemente.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Cerrar provisionalmente', onPress: () => void confirmarProvisional() },
      ],
    );
  }

  async function confirmarProvisional() {
    try {
      const r = await cerrarEquipoProvisional({ idUsuario, numeroOs: c?.numeroOs ?? '', equipo: tituloProgreso || 'el equipo', idOs, idOsEquipo });
      avisar('info', r.mensaje, 'Cierre provisional');
      // Sin señal el cliente puede firmar ya el informe provisional; la constancia espera a que todo se envíe
      router.push({ pathname: '/firma-informes', params: { id: String(idOs), equipo: String(idOsEquipo) } } as Href);
    } catch (e) {
      avisar('error', e instanceof Error ? e.message : 'No se pudo guardar el cierre provisional.', 'Cierre provisional');
    }
  }

  async function generar() {
    setGenerando(true);
    setErrorCierre(null);
    try {
      await generarInforme(token, idOs, idOsEquipo);
      // Ya terminó: en «Progreso Guardado» queda pendiente de firma, aunque esta pantalla no llegue a releer
      void visitaDe(idOs).then((v) => marcarProgresoPorFirmar(usuario?.idUsuario ?? 0, `srv-${idOs}-${idOsEquipo}`, v));
      setCierreAbierto(false);
      void recargar();
      router.push({ pathname: '/firma-informes', params: { id: String(idOs), equipo: String(idOsEquipo) } } as Href);
    } catch (e) {
      setErrorCierre(e instanceof Error ? e.message : 'No se pudo generar el informe técnico.');
    } finally {
      setGenerando(false);
    }
  }

  function revisarPendientes() {
    setCierreAbierto(false);
    setRevisando(true);
    void recargar();
  }

  function irAEtapaDesdeCierre(codigo: string) {
    setCierreAbierto(false);
    const e = t?.etapas.find((x) => x.codigo === codigo);
    if (e) abrirEtapa(e);
  }

  function alCerrarCertificado(guardado: boolean) {
    setUsarAtendido(params.usar ?? null);
    if (guardado) {
      setMensaje({ tipo: 'info', texto: 'Certificado guardado: forma parte del informe técnico del equipo.' });
      void recargar();
    }
  }

  const avance = avanceEtapas(c?.etapasConformes ?? 0, c?.etapasTotal ?? 5);
  const porResolver = t ? etapasPorResolver(t.etapas) : [];

  return (
    <SafeAreaView style={estilos.area} edges={['top']}>
      <EncabezadoApp nombre={usuario?.nombre ?? ''} apellido={usuario?.apellido} subtitulo={`${usuario?.nombre ?? ''} · ${cargo}`} />
      <ScrollView
        ref={scroll}
        contentContainerStyle={[estilos.contenido, { paddingHorizontal: d.margen, maxWidth: d.anchoMaximo }]}
        refreshControl={<RefreshControl refreshing={recargando} onRefresh={() => void recargar()} colors={[colores.primario]} />}
      >
        <View style={estilos.tituloFila}>
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Volver">
            <Ionicons name="arrow-back" size={24} color={colores.titulo} />
          </Pressable>
          <Text style={[estilos.titulo, { fontSize: d.tituloPantalla }]} accessibilityRole="header">
            Trabajo en el equipo
          </Text>
        </View>

        {cargando ? (
          <ActivityIndicator color={colores.primario} style={{ marginTop: 40 }} />
        ) : error || !t || !c ? (
          <Aviso tipo="error" mensaje={error ?? 'No se encontró el equipo.'} />
        ) : (
          <>
            <Text style={estilos.subtitulo}>
              {c.tipoOrden} {c.numeroOs.replace(/^(OS|OM)-?/i, '')}
              {c.cliente ? ` · ${c.cliente}` : ''}
            </Text>
            {datos?.sinConexion && (
              <View style={{ marginBottom: 10 }}>
                <Aviso mensaje={`Sin conexión: se muestra lo último guardado (${horaRespaldo(datos.guardadoEn)}). Lo que registres se guarda en el teléfono.`} />
              </View>
            )}
            {pendientesDeTrabajo.length > 0 && (
              <View style={{ marginBottom: 10 }} testID="aviso-trabajo-en-telefono">
                <Aviso mensaje={`${textoRegistros(pendientesDeTrabajo.length)} guardados en el teléfono · por enviar. Se envían solos cuando vuelva la señal.`} />
              </View>
            )}
            {cierreProvisional && (
              <View style={{ marginBottom: 10 }} testID="cierre-provisional">
                <Aviso mensaje="Cierre provisional guardado en el teléfono. El servicio sigue a la vista: cuando vea señal se enviará el informe a la intranet y te avisaremos para que cierres el servicio conformemente." />
              </View>
            )}

            <View style={estilos.tarjeta} testID="cabecera-trabajo">
              <View style={estilos.filaCabecera}>
                <Text style={[estilos.servicio, { flex: 1 }]}>
                  SERVICIO: {[c.servicioSigla, c.servicio && c.servicio !== c.servicioSigla ? c.servicio : null].filter(Boolean).join(' · ') || c.nombre}
                </Text>
                <Etiqueta texto={c.estado === 'pausado' ? 'PAUSADO' : c.estado === 'completado' ? 'COMPLETADO' : 'EN EJECUCIÓN'}
                  fondo={c.estado === 'pausado' ? colores.amarilloFondo : c.estado === 'completado' ? colores.verdeEtiquetaFondo : colores.azulFondo}
                  color={c.estado === 'pausado' ? colores.amarilloTexto : c.estado === 'completado' ? colores.verdeEtiquetaTexto : colores.azulTexto} />
              </View>
              <Text style={estilos.equipo}>
                {c.nombre} · NS: {c.numeroSerie ?? '—'} · COD: {c.codigoCliente ?? '—'}
              </Text>
              <Text style={estilos.equipo}>
                Marca: {c.marca ?? '—'} · Modelo: {c.modelo ?? '—'}
                {c.ubicacion ? ` · ${c.ubicacion}` : ''}
              </Text>
              <View style={estilos.tipoOrden} testID="tipo-orden">
                <Ionicons name="git-branch-outline" size={18} color={colores.primario} />
                <Text style={estilos.tipoOrdenTexto}>
                  Tipo de orden definido por la RQ{c.numeroRq ? ` ${c.numeroRq.replace(/^RQ-?/i, '')}` : ''}:{' '}
                  <Text style={{ fontWeight: '800' }}>{c.tipoOrden === 'OM' ? 'OM · Metrología' : 'OS · Servicio técnico'}</Text>
                </Text>
              </View>
              <View style={estilos.tiempos}>
                <View style={{ flex: 1 }}>
                  <Text style={estilos.tiempoK}>T. ESTIMADO</Text>
                  <Text style={estilos.tiempoV}>{c.tiempoEstimadoMin !== null ? `${c.tiempoEstimadoMin} min` : '—'}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={estilos.tiempoK}>T. REAL</Text>
                  <Text style={estilos.tiempoV}>{c.tiempoRealMin} min</Text>
                </View>
              </View>
              <View style={estilos.avanceFila}>
                <Text style={estilos.avanceK}>AVANCE DEL EQUIPO</Text>
                <Text style={estilos.avanceK}>{avance.texto}</Text>
              </View>
              <View style={estilos.barra}>
                <View style={[estilos.barraRelleno, { width: `${Math.round(avance.fraccion * 100)}%` }]} />
              </View>
              <Pressable onPress={() => setVerHistorial(true)} style={estilos.historial} accessibilityRole="button" testID="ver-historial">
                <Ionicons name="time-outline" size={20} color={colores.primario} />
                <Text style={estilos.historialTexto}>Historial de informes</Text>
                <Ionicons name="chevron-forward" size={18} color={colores.primario} />
              </Pressable>
            </View>

            {revisando && porResolver.length > 0 && (
              <View style={estilos.bannerRojo} testID="banner-pendientes">
                <Ionicons name="alert-circle" size={22} color={colores.rojo} />
                <Text style={estilos.bannerRojoTexto}>{textoPendientesPorResolver(porResolver.length)}</Text>
              </View>
            )}
            <Text style={estilos.seccion}>ETAPAS</Text>
            {t.etapas.map((e) => (
              <Pressable
                key={e.codigo}
                onPress={() => abrirEtapa(e)}
                style={[estilos.etapa, e.estado === 'bloqueado' && { opacity: 0.7 }, revisando && !etapaResuelta(e.estado) && estilos.etapaRoja]}
                accessibilityRole="button"
                testID={`etapa-${e.codigo}`}
              >
                <Ionicons name={iconoDe(e.codigo)} size={28} color={colores.primario} />
                <View style={{ flex: 1 }}>
                  <Text style={estilos.etapaNombre}>{e.nombre}</Text>
                  {!!e.detalle && <Text style={estilos.etapaDetalle}>{e.detalle}</Text>}
                  {e.enTelefono && (
                    <View style={estilos.enTelefono} testID={`en-telefono-${e.codigo}`}>
                      <Ionicons name="phone-portrait-outline" size={13} color={colores.naranja} />
                      <Text style={estilos.enTelefonoTexto}>en el teléfono · por enviar</Text>
                    </View>
                  )}
                </View>
                <View style={{ alignItems: 'flex-end', gap: 6 }}>
                  <EtiquetaEtapa estado={e.estado} />
                  <Ionicons name={e.estado === 'bloqueado' ? 'lock-closed-outline' : 'chevron-forward'} size={20} color={colores.textoSecundario} />
                </View>
              </Pressable>
            ))}

            {mensaje && (
              <View style={{ marginTop: 12 }} testID="mensaje-trabajo">
                <Aviso tipo={mensaje.tipo} mensaje={mensaje.texto} />
              </View>
            )}

            <View style={estilos.info}>
              <Ionicons name="information-circle-outline" size={20} color={colores.primario} />
              <Text style={estilos.infoTexto}>
                Al finalizar, con toda la información recopilada se genera el <Text style={{ fontWeight: '800' }}>Informe técnico</Text>.
              </Text>
            </View>

            <View style={{ marginTop: 14 }}>
              {revisando && porResolver.length > 0 && (
                <Pressable onPress={() => abrirEtapa(porResolver[0])} style={estilos.irPrimero} accessibilityRole="button" testID="ir-primer-pendiente">
                  <Ionicons name="arrow-forward" size={20} color={colores.primario} />
                  <Text style={estilos.irPrimeroTexto}>Ir al primer pendiente</Text>
                </Pressable>
              )}
              <Pressable
                onPress={() => void abrirCierre()}
                style={[estilos.finalizar, cierreProvisional ? estilos.finalizarBloqueado : estilos.finalizarActivo, revisando && porResolver.length > 0 && { marginTop: 10 }]}
                accessibilityRole="button"
                testID="finalizar-trabajo"
              >
                <Ionicons name={cierreProvisional ? 'time-outline' : 'checkmark-done'} size={22} color={colores.blanco} />
                <Text style={estilos.finalizarTexto}>{cierreProvisional ? 'Cierre provisional guardado' : datos?.sinConexion ? 'Cierre provisional (sin señal)' : 'Finalizar trabajo en equipo'}</Text>
              </Pressable>
              <Text style={estilos.ayuda}>Si falta algo o no está conforme, el sistema no deja cerrar (Hard Stop). Con señal el cierre se valida al instante; sin señal queda como cierre provisional y el servidor lo confirma al volver la conexión.</Text>
            </View>
          </>
        )}
      </ScrollView>
      {verHistorial && <HistorialEquipoModal idOs={idOs} idOsEquipo={idOsEquipo} onCerrar={() => setVerHistorial(false)} />}
      <CertificadoModal visible={modalCertificado} idOs={idOs} idOsEquipo={idOsEquipo} onCerrar={alCerrarCertificado} />
      <CierreEquipoModal
        visible={cierreAbierto}
        cierre={cierre}
        error={errorCierre}
        generando={generando}
        onRevisar={revisarPendientes}
        onIrEtapa={irAEtapaDesdeCierre}
        onGenerar={() => void generar()}
        onIrFirma={() => {
          setCierreAbierto(false);
          router.push({ pathname: '/firma-informes', params: { id: String(idOs) } } as Href);
        }}
        onCerrar={() => setCierreAbierto(false)}
      />
    </SafeAreaView>
  );
}

function iconoDe(codigo: string): keyof typeof Ionicons.glyphMap {
  switch (codigo) {
    case 'variables':
      return 'thermometer-outline';
    case 'fotos':
      return 'camera-outline';
    case 'ensayos':
      return 'speedometer-outline';
    case 'cabecera':
      return 'document-text-outline';
    default:
      return 'ribbon-outline';
  }
}

function Etiqueta({ texto, fondo, color }: { texto: string; fondo: string; color: string }) {
  return (
    <View style={[estilos.etiqueta, { backgroundColor: fondo }]}>
      <Text style={[estilos.etiquetaTexto, { color }]}>{texto}</Text>
    </View>
  );
}

const etapaEstilos: Record<string, { texto: string; fondo: string; color: string }> = {
  conforme: { texto: 'CONFORME', fondo: colores.verdeEtiquetaFondo, color: colores.verdeEtiquetaTexto },
  en_curso: { texto: 'EN CURSO', fondo: colores.azulFondo, color: colores.azulTexto },
  pendiente: { texto: 'PENDIENTE', fondo: colores.amarilloFondo, color: colores.amarilloTexto },
  bloqueado: { texto: 'BLOQUEADO', fondo: colores.grisFondo, color: colores.grisTexto },
  no_conforme: { texto: 'NO CONFORME', fondo: colores.rojoEtiquetaFondo, color: colores.rojoEtiquetaTexto },
  notificado: { texto: 'NOTIFICADO', fondo: colores.amarilloFondo, color: colores.amarilloTexto },
};

function EtiquetaEtapa({ estado }: { estado: string }) {
  const s = etapaEstilos[estado] ?? etapaEstilos.pendiente;
  return <Etiqueta texto={textoEstadoEtapa(estado)} fondo={s.fondo} color={s.color} />;
}

const estilos = StyleSheet.create({
  area: { flex: 1, backgroundColor: colores.fondo },
  contenido: { paddingTop: 18, paddingBottom: 28, width: '100%', alignSelf: 'center' },
  tituloFila: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 },
  titulo: { fontWeight: '700', color: colores.titulo, flexShrink: 1 },
  subtitulo: { color: colores.textoSecundario, fontSize: 14, marginBottom: 12 },
  historial: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 46, marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: colores.bordeSuave },
  historialTexto: { flex: 1, color: colores.primario, fontWeight: '700', fontSize: 16 },
  tarjeta: { backgroundColor: colores.blanco, borderWidth: 1, borderColor: colores.bordeSuave, borderRadius: radios.tarjeta, padding: 16 },
  filaCabecera: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  servicio: { fontSize: 19, fontWeight: '800', color: colores.titulo, lineHeight: 25 },
  equipo: { fontSize: 15.5, color: colores.textoSecundario, marginTop: 6, lineHeight: 22 },
  etiqueta: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  etiquetaTexto: { fontSize: 11, fontWeight: '800', letterSpacing: 0.4 },
  tipoOrden: { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: colores.primarioSuave, borderRadius: 10, padding: 10, marginTop: 12 },
  tipoOrdenTexto: { flex: 1, color: colores.titulo, fontSize: 15.5, lineHeight: 21 },
  tiempos: { flexDirection: 'row', marginTop: 14 },
  tiempoK: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, color: colores.textoSecundario },
  tiempoV: { fontSize: 19, color: colores.titulo, marginTop: 2 },
  avanceFila: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 },
  avanceK: { fontSize: 12.5, fontWeight: '800', color: colores.primario, letterSpacing: 0.4 },
  barra: { height: 6, backgroundColor: colores.grisFondo, borderRadius: 3, overflow: 'hidden', marginTop: 8 },
  barraRelleno: { height: '100%', backgroundColor: colores.primario },
  seccion: { marginTop: 22, marginBottom: 2, fontSize: 12.5, fontWeight: '700', letterSpacing: 1.4, color: colores.textoSecundario },
  etapa: {
    marginTop: 12,
    backgroundColor: colores.blanco,
    borderWidth: 1,
    borderColor: colores.bordeSuave,
    borderRadius: radios.tarjeta,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  etapaNombre: { fontSize: 18, fontWeight: '700', color: colores.titulo },
  etapaDetalle: { fontSize: 15, color: colores.textoSecundario, marginTop: 3, lineHeight: 20 },
  enTelefono: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  enTelefonoTexto: { fontSize: 12.5, color: colores.naranja, fontWeight: '600' },
  etapaRoja: { borderColor: colores.rojo, borderWidth: 1.5, backgroundColor: '#FFF7F7' },
  bannerRojo: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FCA5A5', borderRadius: radios.tarjeta, padding: 14, marginTop: 16 },
  bannerRojoTexto: { flex: 1, color: colores.titulo, fontSize: 15.5, lineHeight: 21 },
  irPrimero: { minHeight: 52, borderRadius: radios.boton, borderWidth: 1.5, borderColor: colores.primario, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colores.blanco },
  irPrimeroTexto: { color: colores.primario, fontSize: 17, fontWeight: '700' },
  info: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: colores.primarioSuave, borderRadius: radios.tarjeta, padding: 14, marginTop: 16 },
  infoTexto: { flex: 1, color: colores.titulo, fontSize: 16, lineHeight: 22 },
  finalizar: { minHeight: 56, borderRadius: radios.boton, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  finalizarActivo: { backgroundColor: colores.primario },
  finalizarBloqueado: { backgroundColor: '#CBD3DF' },
  finalizarTexto: { color: colores.blanco, fontSize: 18, fontWeight: '700' },
  ayuda: { textAlign: 'center', color: colores.textoSecundario, fontSize: 15, marginTop: 8 },
});
