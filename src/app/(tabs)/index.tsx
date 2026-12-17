import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { obtenerBiblioteca, sincronizarProcedimientos } from '@/api/procedimientos';
import { depurarProgreso } from '@/api/pendientesTecnico';
import { RUTA_POR_FIRMAR, listarProgreso, suscribirProgreso, type Progreso } from '@/api/progreso';
import { Boton } from '@/componentes/Boton';
import { nombreDeCodigo, obtenerCatalogo } from '@/api/catalogos';
import { fijarVisita } from '@/api/visita';
import { obtenerResumenMenu } from '@/api/menu';
import { conRespaldo, horaRespaldo } from '@/api/respaldo';
import { Aviso } from '@/componentes/Aviso';
import { BannerProximoServicio } from '@/componentes/BannerProximoServicio';
import { EncabezadoApp } from '@/componentes/EncabezadoApp';
import { TarjetaModulo } from '@/componentes/TarjetaModulo';
import { useConsulta } from '@/hooks/useConsulta';
import { useDescargaDelDia } from '@/hooks/useDescargaDelDia';
import { useDiseno } from '@/hooks/useDiseno';
import { modulosMenu, type ModuloMenu } from '@/menu/modulos';
import { useSesion } from '@/sesion/SesionContext';
import { colores } from '@/tema/colores';
import { textoDescargaDelDia } from '@/utilidades/conexion';
import { perfilDe } from '@/utilidades/perfil';
import { ETIQUETA_TIPO, textoContador, textoGuardado } from '@/utilidades/progreso';
import { MenuJefatura } from '@/componentes/MenuJefatura';

/**
 * HU-02 — Menú principal y accesos operativos.
 *  - Cuadrícula de módulos con íconos.
 *  - Indicadores dinámicos desde la BD: servicios asignados, y en Viáticos y Gastos el saldo por rendir y los gastos en revisión.
 *  - Banner "Próximo Hit" con el servicio en curso o el más cercano.
 *  Sin "Online · Sincronizado", sin tarjeta de sincronización y sin botón de refresh.
 *  Los indicadores se actualizan al abrir el menú, cada vez que se vuelve a él y al deslizar hacia abajo.
 *  Sin conexión (HU-01 · modo offline): se muestran los últimos indicadores guardados en el teléfono
 *  con un aviso "Sin conexión" y la app reintenta sola cada 30 s hasta que vuelve la señal.
 */
const REINTENTO_SIN_CONEXION_MS = 30000;
/** HU-21: «Recuperamos tu avance» se muestra una vez por cada vez que se abre la app. */
let recuperacionAvisada = false;
/** HU-24: los procedimientos de los servicios de hoy se bajan al teléfono una vez por cada vez que se abre la app. */
let procedimientosSincronizados = false;

/** HU-28: el rol y el área definen el menú. Jefe de Metrología (supervisor del área) → menú de Jefatura; el resto → menú de campo. */
export default function PantallaMenu() {
  const { sesion } = useSesion();
  return perfilDe(sesion?.usuario) === 'jefatura' ? <MenuJefatura /> : <MenuCampo />;
}

function MenuCampo() {
  const { sesion } = useSesion();
  const usuario = sesion?.usuario;
  const d = useDiseno();

  const { datos, cargando, recargando, error, recargar } = useConsulta(async (token) => {
    const [r, cargos] = await Promise.all([
      conRespaldo(usuario?.idUsuario ?? 0, 'menu.resumen', () => obtenerResumenMenu(token)),
      obtenerCatalogo(token, 'CARGO_USUARIO').catch(() => null),
    ]);
    return { resumen: r.datos, sinConexion: r.sinConexion, guardadoEn: r.guardadoEn, cargos };
  });

  // Al volver al menú se vuelve a consultar: un servicio recién concluido deja de salir como asignado o en curso
  const primeraVez = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (primeraVez.current) primeraVez.current = false;
      else void recargar();
    }, [recargar]),
  );

  // HU-21: progreso guardado en el teléfono (contador de la tarjeta y aviso al abrir la app)
  const idUsuario = usuario?.idUsuario ?? 0;
  // HU-18: hora en que hoy se descargaron la agenda, las órdenes y lo demás para trabajar sin señal
  const descarga = useDescargaDelDia(idUsuario);
  const [guardados, setGuardados] = useState<Progreso[]>([]);
  const [recuperar, setRecuperar] = useState<Progreso | null>(null);
  const cargarGuardados = useCallback(async () => setGuardados(await listarProgreso(idUsuario)), [idUsuario]);
  const tokenProgreso = sesion?.token ?? '';
  useFocusEffect(
    useCallback(() => {
      // El contador no cuenta lo que ya se terminó (la depuración avisa y la lista se vuelve a leer)
      void cargarGuardados().then(() => depurarProgreso(tokenProgreso, idUsuario));
    }, [cargarGuardados, tokenProgreso, idUsuario]),
  );
  useEffect(() => suscribirProgreso(() => void cargarGuardados()), [cargarGuardados]);
  useEffect(() => {
    if (recuperacionAvisada || !idUsuario) return;
    void listarProgreso(idUsuario).then((l) => {
      recuperacionAvisada = true;
      if (l.length > 0) setRecuperar(l[0]);
    });
  }, [idUsuario]);

  // HU-24: con señal, descarga solos los procedimientos de tus servicios de hoy (y reemplaza versiones anteriores)
  const tokenSesion = sesion?.token ?? '';
  const hayConexion = !!datos && !datos.sinConexion;
  useEffect(() => {
    if (procedimientosSincronizados || !hayConexion || !tokenSesion || !idUsuario) return;
    procedimientosSincronizados = true;
    void obtenerBiblioteca(tokenSesion, idUsuario)
      .then((b) => (b.sinConexion ? undefined : sincronizarProcedimientos(tokenSesion, b.datos)))
      .catch(() => {
        procedimientosSincronizados = false;
      });
  }, [hayConexion, tokenSesion, idUsuario]);

  const cargo = nombreDeCodigo(datos?.cargos, usuario?.cargo) ?? usuario?.cargo ?? 'Técnico de Campo';
  const resumen = datos?.resumen ?? null;
  const sinConexion = !!datos?.sinConexion;

  // Sin señal: se vuelve a intentar solo, sin botones.
  useEffect(() => {
    if (!sinConexion) return;
    const id = setInterval(() => void recargar(), REINTENTO_SIN_CONEXION_MS);
    return () => clearInterval(id);
  }, [sinConexion, recargar]);

  function abrir(modulo: ModuloMenu) {
    if (modulo.ruta) router.push(modulo.ruta as never);
    else router.push({ pathname: '/modulo/[id]', params: { id: modulo.id } });
  }

  // Cuadrícula: 2 columnas en celular, 3 en tablet
  const columnas = d.columnasMenu;
  const filas: ModuloMenu[][] = [];
  for (let i = 0; i < modulosMenu.length; i += columnas) filas.push(modulosMenu.slice(i, i + columnas));

  return (
    <SafeAreaView style={estilos.area} edges={['top']}>
      <EncabezadoApp
        nombre={usuario?.nombre ?? ''}
        apellido={usuario?.apellido}
        subtitulo={`${usuario?.nombre ?? ''} · ${cargo}`}
      />
      <ScrollView
        contentContainerStyle={[estilos.contenido, { paddingHorizontal: d.margen, maxWidth: d.anchoMaximo }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={recargando} onRefresh={recargar} colors={[colores.primario]} />
        }
      >
        <Text style={[estilos.titulo, { fontSize: d.tituloPantalla + 2 }]} accessibilityRole="header">
          Menú Principal
        </Text>
        <Text style={estilos.subtitulo} testID="menu-descarga-del-dia">
          Accesos operativos{descarga ? ` · ${textoDescargaDelDia(descarga.hora)}` : ''}
        </Text>

        {sinConexion && datos?.guardadoEn && (
          <View style={{ marginBottom: 16 }} testID="menu-sin-conexion">
            <Aviso
              tipo="info"
              mensaje={`Sin conexión · se muestra lo guardado a las ${horaRespaldo(datos.guardadoEn)}. Se actualiza solo al volver la señal.`}
            />
          </View>
        )}

        {!!error && (
          <View style={{ marginBottom: 16 }}>
            <Aviso tipo="error" mensaje={`No se pudieron cargar los indicadores. ${error}`} />
          </View>
        )}

        <View style={estilos.cuadricula}>
          {filas.map((fila) => (
            <View key={fila[0].id} style={estilos.fila}>
              {fila.map((m) => (
                <TarjetaModulo
                  key={m.id}
                  modulo={m}
                  indicadores={
                    m.id === 'progreso-guardado'
                      ? guardados.length > 0
                        ? [{ texto: textoContador(guardados.length), tono: 'azul' }]
                        : []
                      : m.indicadores && resumen
                        ? m.indicadores(resumen)
                        : []
                  }
                  onPress={() => abrir(m)}
                />
              ))}
              {Array.from({ length: columnas - fila.length }, (_, k) => (
                <View key={`hueco-${k}`} style={{ flex: 1 }} />
              ))}
            </View>
          ))}
        </View>

        {!cargando && !error && (
          <BannerProximoServicio
            servicio={resumen?.proximoServicio ?? null}
            onPress={() =>
              resumen?.proximoServicio
                ? void fijarVisita(resumen.proximoServicio.idOs, null).then(() => router.push({ pathname: '/detalle-servicio', params: { id: String(resumen.proximoServicio!.idOs) } }))
                : router.push('/servicios-programados')
            }
          />
        )}
      </ScrollView>

      <Modal visible={!!recuperar} transparent animationType="fade" onRequestClose={() => setRecuperar(null)}>
        <View style={estilos.velo}>
          <View style={estilos.dialogo} testID="recuperamos-avance">
            <Pressable
              onPress={() => setRecuperar(null)}
              hitSlop={12}
              style={estilos.dialogoCerrar}
              accessibilityRole="button"
              accessibilityLabel="Cerrar y seguir en el menú"
              testID="recuperamos-avance-cerrar"
            >
              <Ionicons name="close" size={22} color={colores.textoSecundario} />
            </Pressable>
            <Ionicons name="refresh-circle-outline" size={44} color={colores.primario} style={{ alignSelf: 'center' }} />
            <Text style={estilos.dialogoTitulo}>Recuperamos tu avance</Text>
            <Text style={estilos.dialogoTexto}>No se perdió nada de lo que registraste.</Text>
            {!!recuperar && (
              <View style={estilos.dialogoCaja}>
                <Text style={estilos.dialogoTipo}>{ETIQUETA_TIPO[recuperar.tipo]}</Text>
                <Text style={estilos.dialogoNombre}>{recuperar.titulo}</Text>
                <Text style={estilos.dialogoTexto}>
                  {recuperar.paso} · guardado {textoGuardado(recuperar.guardadoEn)}
                </Text>
              </View>
            )}
            <Boton
              titulo="Continuar donde lo dejé"
              onPress={() => {
                const p = recuperar;
                setRecuperar(null);
                if (!p) return;
                const abrir = () => router.push({ pathname: p.ruta, params: p.params } as Href);
                if (p.ruta === RUTA_POR_FIRMAR) void fijarVisita(Number(p.params.id), p.idProgramacion ?? null).then(abrir);
                else abrir();
              }}
            />
            <Boton
              titulo="Ver Progreso Guardado"
              variante="secundario"
              onPress={() => {
                setRecuperar(null);
                router.push('/progreso' as Href);
              }}
            />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const estilos = StyleSheet.create({
  velo: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 24 },
  dialogo: { backgroundColor: colores.tarjeta, borderRadius: 18, padding: 20, gap: 12, width: '100%', maxWidth: 420, alignSelf: 'center' },
  dialogoCerrar: { position: 'absolute', top: 10, right: 10, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  dialogoTitulo: { fontSize: 20, fontWeight: '800', color: colores.titulo, textAlign: 'center' },
  dialogoTexto: { fontSize: 13.5, color: colores.textoSecundario, textAlign: 'center' },
  dialogoCaja: { backgroundColor: colores.fondo, borderRadius: 12, padding: 12, gap: 3 },
  dialogoTipo: { fontSize: 10.5, fontWeight: '700', letterSpacing: 0.6, color: colores.textoSecundario },
  dialogoNombre: { fontSize: 15.5, fontWeight: '800', color: colores.titulo },
  area: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 20, paddingBottom: 28, maxWidth: 520, width: '100%', alignSelf: 'center' },
  titulo: { fontSize: 24, fontWeight: '700', color: colores.titulo, marginTop: 4 },
  subtitulo: { fontSize: 15, color: colores.textoSecundario, marginTop: 4, marginBottom: 20 },
  cuadricula: { gap: 14, marginBottom: 18 },
  fila: { flexDirection: 'row', gap: 14 },
});
