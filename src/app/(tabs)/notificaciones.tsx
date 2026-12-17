import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { fijarVisita } from '@/api/visita';
import { nombreDeCodigo, obtenerCatalogo } from '@/api/catalogos';
import {
  marcarNotificacionLeida,
  marcarTodasLeidas,
  obtenerNotificaciones,
  type Notificacion,
  type TipoNotificacion,
} from '@/api/notificaciones';
import { Aviso } from '@/componentes/Aviso';
import { EncabezadoApp } from '@/componentes/EncabezadoApp';
import { useConsulta } from '@/hooks/useConsulta';
import { useDiseno } from '@/hooks/useDiseno';
import { useSesion } from '@/sesion/SesionContext';
import { colores, radios } from '@/tema/colores';
import {
  conLeidas,
  destinoNotificacion,
  filtrarNotificaciones,
  filtroInicial,
  pendientesComoLista,
  tituloNotificacion,
  type DestinoNotificacion,
  type FiltroNotificaciones,
} from '@/utilidades/notificaciones';
import { perfilDe } from '@/utilidades/perfil';

/**
 * Pestaña Notificaciones (HU-02 / HU-04 / HU-28): avisos agrupados por día (Hoy, Ayer, fecha),
 * filtro Todas / No leídas (y Críticas para el jefe), punto azul en las no leídas. Al tocar una queda leída (también en el servidor).
 * La autorización de salida aprobada muestra los pendientes que el jefe aprobó y lleva al servicio.
 * Jefatura (HU-28): recibe además los avisos de error crítico de ensayo (HU-10), evidencia forzada (HU-12), equipo nuevo por aprobar y alertas del
 * Control de Campo; "Críticas" es la prioridad que ya clasifica el Centro de Notificaciones. La tarjeta "Alertas de Campo" del menú abre esta pestaña
 * con el filtro Críticas (`?filtro=criticas`).
 */
type IconoIon =
  | 'lock-closed-outline'
  | 'checkmark-circle'
  | 'close-circle'
  | 'shield-checkmark-outline'
  | 'paper-plane-outline'
  | 'ribbon-outline'
  | 'receipt-outline'
  | 'swap-horizontal-outline'
  | 'calendar-outline'
  | 'alert-circle'
  | 'alert-circle-outline'
  | 'time-outline'
  | 'hand-left-outline'
  | 'camera-outline'
  | 'add-circle-outline'
  | 'stop-circle-outline'
  | 'warning-outline'
  | 'notifications-outline';
const iconos: Record<TipoNotificacion, { nombre: IconoIon; color: string }> = {
  autorizacion_aprobada: { nombre: 'checkmark-circle', color: colores.verde },
  autorizacion_rechazada: { nombre: 'close-circle', color: colores.rojo },
  autorizacion_solicitud: { nombre: 'hand-left-outline', color: colores.naranja },
  solicitud_enviada: { nombre: 'paper-plane-outline', color: colores.primario },
  llegada_forzada_solicitud: { nombre: 'hand-left-outline', color: colores.naranja },
  llegada_forzada_aprobada: { nombre: 'checkmark-circle', color: colores.verde },
  llegada_forzada_rechazada: { nombre: 'close-circle', color: colores.rojo },
  reemplazo_solicitud: { nombre: 'swap-horizontal-outline', color: colores.naranja },
  reemplazo_aprobado: { nombre: 'checkmark-circle', color: colores.verde },
  reemplazo_rechazado: { nombre: 'close-circle', color: colores.rojo },
  cierre_solicitud: { nombre: 'lock-closed-outline', color: colores.naranja },
  cierre_aprobado: { nombre: 'checkmark-circle', color: colores.verde },
  cierre_rechazado: { nombre: 'close-circle', color: colores.rojo },
  correlativo: { nombre: 'ribbon-outline', color: colores.primario },
  correlativo_asignado: { nombre: 'ribbon-outline', color: colores.primario },
  correlativo_solicitado: { nombre: 'paper-plane-outline', color: colores.primario },
  correlativo_solicitud: { nombre: 'ribbon-outline', color: colores.naranja },
  viatico_asignado: { nombre: 'receipt-outline', color: colores.verde },
  informe_observado: { nombre: 'alert-circle-outline', color: colores.naranja },
  informe_revisado: { nombre: 'checkmark-circle', color: colores.verde },
  gasto_aprobado: { nombre: 'receipt-outline', color: colores.verde },
  gasto_observado: { nombre: 'alert-circle-outline', color: colores.naranja },
  gasto_rechazado: { nombre: 'close-circle', color: colores.rojo },
  servicio: { nombre: 'calendar-outline', color: colores.primario },
  demora: { nombre: 'time-outline', color: colores.naranja },
  ensayo_critico: { nombre: 'alert-circle', color: colores.rojo },
  evidencia_forzada: { nombre: 'camera-outline', color: colores.naranja },
  equipo_nuevo: { nombre: 'add-circle-outline', color: colores.primario },
  servicio_detenido: { nombre: 'stop-circle-outline', color: colores.rojo },
  alerta_campo: { nombre: 'warning-outline', color: colores.naranja },
  general: { nombre: 'notifications-outline', color: colores.primario },
};

function claveDia(iso: string): string {
  return iso.slice(0, 10);
}
function etiquetaDia(clave: string): string {
  const hoy = new Date();
  const f = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const ayer = new Date(hoy);
  ayer.setDate(hoy.getDate() - 1);
  if (clave === f(hoy)) return 'HOY';
  if (clave === f(ayer)) return 'AYER';
  const [a, m, d] = clave.split('-');
  return `${d}/${m}/${a}`;
}

export default function PantallaNotificaciones() {
  const { sesion } = useSesion();
  const usuario = sesion?.usuario;
  const token = sesion?.token ?? null;
  const d = useDiseno();
  const esJefe = perfilDe(usuario) === 'jefatura';
  // El filtro que llega por la ruta ("Alertas de Campo" → ?filtro=criticas) vale mientras el jefe no elija otro; una nueva visita con otro valor lo reemplaza
  const params = useLocalSearchParams<{ filtro?: string }>();
  const [elegido, setElegido] = useState<{ desde: string; valor: FiltroNotificaciones } | null>(null);
  const desde = filtroInicial(params.filtro);
  const filtro: FiltroNotificaciones = elegido && elegido.desde === desde ? elegido.valor : esJefe ? desde : 'todas';
  const setFiltro = (valor: FiltroNotificaciones) => setElegido({ desde, valor });
  const [leidas, setLeidas] = useState<Set<number>>(new Set());

  const { datos, cargando, recargando, error, recargar } = useConsulta(async (tk) => {
    const [lista, cargos] = await Promise.all([obtenerNotificaciones(tk), obtenerCatalogo(tk, 'CARGO_USUARIO')]);
    return { lista, cargos };
  });
  const cargo = nombreDeCodigo(datos?.cargos, usuario?.cargo) ?? usuario?.cargo ?? 'Técnico de Campo';

  const lista = useMemo(() => conLeidas(datos?.lista ?? [], leidas), [datos, leidas]);
  const noLeidas = lista.filter((n) => !n.leida).length;
  const visibles = filtrarNotificaciones(lista, filtro);

  // La marca local es inmediata; el servidor se actualiza aparte y, si falla, la próxima recarga muestra su estado real.
  const marcarLeida = (n: Notificacion) => {
    if (n.leida || !token) return;
    setLeidas((p) => new Set(p).add(n.id));
    marcarNotificacionLeida(token, n.id).catch(() => undefined);
  };
  const marcarTodas = () => {
    if (!token) return;
    setLeidas((p) => {
      const todas = new Set(p);
      lista.forEach((n) => todas.add(n.id));
      return todas;
    });
    marcarTodasLeidas(token).catch(() => undefined);
  };
  // «Leer todo»: en Todas / No leídas marca todas las del usuario; en Críticas, solo las críticas (las demás siguen sin leer)
  const sinLeerEnVista = visibles.filter((n) => !n.leida);
  const leerTodo = () => {
    if (!token || sinLeerEnVista.length === 0) return;
    if (filtro !== 'criticas') return marcarTodas();
    setLeidas((p) => {
      const nuevas = new Set(p);
      sinLeerEnVista.forEach((n) => nuevas.add(n.id));
      return nuevas;
    });
    void Promise.all(sinLeerEnVista.map((n) => marcarNotificacionLeida(token, n.id).catch(() => undefined)));
  };
  const abrir = async (n: Notificacion, destino: DestinoNotificacion) => {
    marcarLeida(n);
    // El aviso es de la OS: se suelta la visita que estuviera abierta y el servidor elige la que corresponde
    if (destino.idOs && ['servicio', 'llegada', 'equipos'].includes(destino.pantalla)) await fijarVisita(destino.idOs, null);
    if (destino.pantalla === 'servicio' && destino.idOs) router.push({ pathname: '/detalle-servicio', params: { id: String(destino.idOs) } });
    else if (destino.pantalla === 'aprobacion' && destino.idOs) router.push({ pathname: '/aprobacion-salida', params: { id: String(destino.idOs) } });
    else if (destino.pantalla === 'aprobacion_llegada' && destino.idOs) router.push({ pathname: '/aprobacion-llegada', params: { id: String(destino.idOs) } });
    else if (destino.pantalla === 'llegada' && destino.idOs) router.push({ pathname: '/llegada', params: { id: String(destino.idOs) } });
    else if (destino.pantalla === 'aprobaciones') router.push('/aprobaciones');
    else if (destino.pantalla === 'equipos' && destino.idOs) router.push({ pathname: '/seleccionar-equipo', params: { id: String(destino.idOs) } });
    else if (destino.pantalla === 'gastos') router.push({ pathname: '/viaticos-gastos', params: { tab: 'solicitudes' } });
    else if (destino.pantalla === 'tickets') router.push('/mis-tickets');
    else if (destino.pantalla === 'correlativos') router.push('/correlativos');
    else if (destino.pantalla === 'alerta' && destino.idNotificacion) router.push({ pathname: '/alertas', params: { id: String(destino.idNotificacion) } } as unknown as Href);
  };

  // Agrupa por día, del más reciente al más antiguo
  const grupos = useMemo(() => {
    const mapa = new Map<string, Notificacion[]>();
    [...visibles].sort((a, b) => b.fecha.localeCompare(a.fecha)).forEach((n) => {
      const k = claveDia(n.fecha);
      mapa.set(k, [...(mapa.get(k) ?? []), n]);
    });
    return [...mapa.entries()];
  }, [visibles]);

  return (
    <SafeAreaView style={estilos.area} edges={['top']}>
      <EncabezadoApp nombre={usuario?.nombre ?? ''} apellido={usuario?.apellido} subtitulo={`${usuario?.nombre ?? ''} · ${cargo}`} />
      <ScrollView
        contentContainerStyle={[estilos.contenido, { paddingHorizontal: d.margen, maxWidth: d.tablet ? 560 : 480 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={recargando} onRefresh={recargar} colors={[colores.primario]} />}
      >
        <Text style={estilos.titulo} accessibilityRole="header">
          Notificaciones
        </Text>

        <View style={estilos.filtros}>
          <Chip texto="Todas" activo={filtro === 'todas'} onPress={() => setFiltro('todas')} />
          <Chip texto={`No leídas (${noLeidas})`} activo={filtro === 'no-leidas'} onPress={() => setFiltro('no-leidas')} />
          {esJefe && <Chip texto="Críticas" activo={filtro === 'criticas'} onPress={() => setFiltro('criticas')} />}
        </View>
        {sinLeerEnVista.length > 0 && (
          <Pressable onPress={leerTodo} accessibilityRole="button" accessibilityLabel={filtro === 'criticas' ? 'Leer todas las críticas' : 'Leer todo'} style={estilos.leerTodo} testID="marcar-todas">
            <Ionicons name="checkmark-done" size={18} color={colores.primario} />
            <Text style={estilos.leerTodoTexto}>{filtro === 'criticas' ? 'Leer todas las críticas' : 'Leer todo'}</Text>
          </Pressable>
        )}

        {cargando ? (
          <ActivityIndicator color={colores.primario} style={{ marginTop: 32 }} />
        ) : error ? (
          <Aviso tipo="error" mensaje={`No se pudieron cargar las notificaciones. ${error}`} />
        ) : grupos.length === 0 ? (
          <View style={estilos.vacio}>
            <View style={estilos.circulo}>
              <Ionicons name="notifications-outline" size={32} color={colores.primario} />
            </View>
            <Text style={estilos.vacioTitulo}>
              {filtro === 'todas' ? 'Aún no tienes notificaciones' : filtro === 'criticas' ? 'No tienes notificaciones críticas' : 'No tienes notificaciones sin leer'}
            </Text>
            <Text style={estilos.vacioTexto}>Aquí verás los avisos de tus servicios, autorizaciones, correlativos y gastos.</Text>
          </View>
        ) : (
          grupos.map(([clave, items]) => (
            <View key={clave}>
              <Text style={estilos.seccion}>{etiquetaDia(clave)}</Text>
              <View style={estilos.tarjeta}>
                {items.map((n, i) => {
                  const destino = destinoNotificacion(n, esJefe);
                  const titulo = tituloNotificacion(n);
                  const pendientes = n.tipo === 'autorizacion_aprobada' ? pendientesComoLista(n.pendientesAprobados) : [];
                  return (
                    <View key={n.id} style={[estilos.fila, i > 0 && estilos.filaBorde]}>
                      <Pressable
                        onPress={() => marcarLeida(n)}
                        accessibilityRole="button"
                        accessibilityLabel={`${n.leida ? '' : 'No leída. '}${n.critica ? 'Crítica. ' : ''}${titulo}. ${n.cuerpo}`}
                        style={({ pressed }) => [estilos.filaContenido, pressed && { opacity: 0.7 }]}
                      >
                        <Ionicons name={iconos[n.tipo].nombre} size={24} color={iconos[n.tipo].color} style={{ marginTop: 1 }} />
                        <View style={{ flex: 1 }}>
                          <Text style={[estilos.filaTitulo, !n.leida && estilos.filaTituloNoLeida]}>{titulo}</Text>
                          <Text style={estilos.filaCuerpo}>{n.cuerpo}</Text>
                          <Text style={estilos.filaHora}>{n.fecha.slice(11, 16)}</Text>
                        </View>
                        {!n.leida && <View style={estilos.punto} />}
                      </Pressable>

                      {pendientes.length > 0 && (
                        <View style={estilos.pendientes} testID="pendientes-aprobados">
                          <Text style={estilos.pendientesTitulo}>PENDIENTES APROBADOS</Text>
                          {pendientes.map((p) => (
                            <Text key={p} style={estilos.pendientesItem}>
                              • {p}
                            </Text>
                          ))}
                        </View>
                      )}

                      {destino && (
                        <Pressable
                          onPress={() => abrir(n, destino)}
                          accessibilityRole="link"
                          accessibilityLabel={destino.etiqueta}
                          style={({ pressed }) => [estilos.accion, pressed && { opacity: 0.7 }]}
                          testID={`accion-${n.id}`}
                        >
                          <Text style={estilos.accionTexto}>{destino.etiqueta}</Text>
                          <Ionicons name="arrow-forward" size={16} color={colores.primario} />
                        </Pressable>
                      )}
                    </View>
                  );
                })}
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Chip({ texto, activo, onPress }: { texto: string; activo: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: activo }}
      style={[estilos.chip, activo && estilos.chipActivo]}
    >
      <Text style={[estilos.chipTexto, activo && estilos.chipTextoActivo]}>{texto}</Text>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  area: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 20, paddingBottom: 28, width: '100%', alignSelf: 'center' },
  titulo: { fontSize: 26, fontWeight: '700', color: colores.titulo, marginBottom: 12 },
  filtros: { flexDirection: 'row', gap: 8, marginBottom: 8, alignItems: 'center', flexWrap: 'wrap' },
  leerTodo: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, paddingHorizontal: 12, paddingVertical: 8, marginTop: 8, borderRadius: 18, borderWidth: 1, borderColor: colores.primario, backgroundColor: colores.blanco },
  leerTodoTexto: { fontSize: 13.5, fontWeight: '700', color: colores.primario },
  chip: { borderWidth: 1, borderColor: colores.borde, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: colores.tarjeta },
  chipActivo: { backgroundColor: colores.primario, borderColor: colores.primario },
  chipTexto: { fontSize: 14, color: colores.texto },
  chipTextoActivo: { color: colores.blanco, fontWeight: '600' },
  seccion: { fontSize: 13, fontWeight: '700', letterSpacing: 1.2, color: colores.textoSecundario, marginTop: 16, marginBottom: 8 },
  tarjeta: { backgroundColor: colores.tarjeta, borderRadius: radios.tarjeta, borderWidth: 1, borderColor: colores.bordeSuave, paddingHorizontal: 16 },
  fila: { paddingVertical: 14 },
  filaContenido: { flexDirection: 'row', gap: 14 },
  filaBorde: { borderTopWidth: 1, borderTopColor: '#EEF2F7' },
  filaTitulo: { fontSize: 15, color: colores.titulo },
  filaTituloNoLeida: { fontWeight: '700' },
  filaCuerpo: { fontSize: 13.5, color: colores.textoSecundario, marginTop: 2, lineHeight: 19 },
  filaHora: { fontSize: 12.5, color: colores.textoTenue, marginTop: 4 },
  pendientes: { marginTop: 10, marginLeft: 38, backgroundColor: colores.verdeFondo, borderWidth: 1, borderColor: colores.verdeBorde, borderRadius: 10, padding: 10, gap: 2 },
  pendientesTitulo: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8, color: colores.verdeEtiquetaTexto, marginBottom: 2 },
  pendientesItem: { fontSize: 13.5, color: colores.texto },
  accion: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, marginLeft: 38, alignSelf: 'flex-start', paddingVertical: 4 },
  accionTexto: { fontSize: 14, fontWeight: '700', color: colores.primario },
  punto: { width: 9, height: 9, borderRadius: 5, backgroundColor: colores.primario, marginTop: 6 },
  vacio: { alignItems: 'center', marginTop: 40, paddingHorizontal: 16 },
  circulo: { width: 72, height: 72, borderRadius: 36, backgroundColor: colores.primarioSuave, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  vacioTitulo: { fontSize: 17, fontWeight: '700', color: colores.titulo, textAlign: 'center' },
  vacioTexto: { fontSize: 14, color: colores.textoSecundario, textAlign: 'center', marginTop: 6, lineHeight: 20 },
});
