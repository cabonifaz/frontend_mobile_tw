import { Ionicons } from '@expo/vector-icons';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePathname } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { AvisoConexionRecuperada, VigilanteConexion } from '@/componentes/AvisoConexion';
import { MonitorCampo } from '@/componentes/MonitorCampo';
import { useAprobacionesPendientes } from '@/hooks/useAprobacionesPendientes';
import { useSesion } from '@/sesion/SesionContext';
import { colores } from '@/tema/colores';
import { perfilDe } from '@/utilidades/perfil';

/**
 * Pestañas inferiores (HU-02): Menú, Notificaciones, Asistente y Perfil.
 * Las pantallas de la ruta del técnico (HU-03 en adelante) viven aquí sin botón propio, para que la
 * barra inferior se siga viendo; mientras están abiertas, la pestaña "Menú" queda marcada.
 * "Mi cuenta" también vive aquí sin botón y marca la pestaña "Perfil".
 * El rol y el área definen la barra (HU-28): el técnico ve Menú · Notificaciones · Asistente · Perfil; el Jefe de Metrología
 * (supervisor del área) ve Menú · Aprobaciones (con globo) · Notificaciones · Perfil.
 */
export default function LayoutPestanas() {
  const pathname = usePathname();
  const { sesion } = useSesion();
  const esJefatura = perfilDe(sesion?.usuario) === 'jefatura';
  const aprobacionesPendientes = useAprobacionesPendientes(esJefatura, pathname);
  // Pestaña que no corresponde al perfil: existe pero sin botón (no se usa href: null, ver nota de HU-03).
  const sinBoton = { tabBarButton: () => null, tabBarItemStyle: { display: 'none' as const } };
  // Android (edge-to-edge) dibuja la app detrás de la barra de navegación del sistema
  // (botones ◁ ○ ▢ o gestos): la barra de pestañas suma ese espacio para no quedar tapada.
  const { bottom: margenInferior } = useSafeAreaInsets();
  // En celulares angostos (320 dp) la etiqueta "Notificaciones" no entra a 11 pt.
  const tamanoEtiqueta = useWindowDimensions().width < 360 ? 8.5 : 11;
  // Pantallas de la ruta del técnico que no tienen botón propio: marcan la pestaña "Menú".
  const enServicios = [
    '/servicios-programados',
    // Evaluaciones de Servicio Técnico (M18): detalle desde Servicios Programados
    '/evaluacion',
    '/evaluacion-equipo',
    '/evaluacion-variables',
    '/evaluacion-fotos',
    '/evaluacion-ensayos',
    '/evaluacion-cabecera',
    '/detalle-servicio',
    '/checklist-salida',
    '/demoras',
    '/llegada',
    '/objetivos',
    '/seleccionar-equipo',
    '/equipo-nuevo',
    '/trabajo-equipo',
    '/variables-ambientales',
    '/ensayos',
    '/registro-fotografico',
    // Cabecera del informe (HU-15)
    '/cabecera-informe',
    // Viáticos y Gastos (HU-25 / HU-26)
    '/viaticos-gastos',
    '/viatico',
    '/solicitud-gasto',
    '/rendir-gasto',
    // Ingreso de equipos de la OS (HU-22)
    '/ingreso-equipo',
    '/ingreso-equipo-activo',
    // Recepción de instrumentos OM en el taller (HU-23)
    '/recepcion-om',
    '/recepcion-om-detalle',
    '/recepcion-om-instrumento',
    '/recepcion-om-constancia',
    // Biblioteca de procedimientos (HU-24)
    '/procedimientos',
    '/procedimiento-ficha',
    // Progreso guardado (HU-21)
    '/progreso',
    // Correlativos de Metrología (HU-14: solicitud y mis tickets del técnico)
    '/solicitud-correlativo',
    '/mis-tickets',
    // Reloj marcador de jornada (HU-20)
    '/reloj-marcador',
    // Firma de informes y constancia de servicio (HU-17)
    '/firma-informes',
    '/firma',
    '/constancia',
    '/constancia-formato-fisico',
  ].includes(pathname);
  const enCuenta = pathname === '/mi-cuenta' || pathname === '/configuraciones';
  // HU-19: la fuente consultada y los guardados del asistente marcan la pestaña "Asistente".
  const enAsistente = ['/asistente-fuente', '/asistente-guardados'].includes(pathname);
  // Jefatura entra al Asistente IA desde la tarjeta del menú (su barra no tiene pestaña Asistente): ahí queda marcada la pestaña Menú.
  // HU-29 / HU-30: el Panel de Campo y el seguimiento de un servicio (pantallas del jefe) marcan la pestaña "Menú".
  // HU-34: los Correlativos del Jefe de Metrología también marcan "Menú".
  const enPanelCampo = ['/panel-campo', '/servicios-activos', '/servicio-jefatura', '/ruta-servicio', '/correlativos', '/alertas', '/alertas-incidencia', '/alertas-reasignar', '/informes-revision', '/informe-revision', '/viaticos-equipo', '/equipo', '/equipo-tecnico', '/equipo-horas', '/agenda-area'].includes(pathname);
  const menuMarcado = enServicios || (esJefatura && (enAsistente || pathname === '/asistente' || enPanelCampo));
  // En el detalle de una solicitud la pestaña Aprobaciones se pinta como activa (como Menú y Perfil en sus pantallas internas).
  const enDetalleAprobacion = pathname === '/aprobacion-salida' || pathname === '/aprobacion-llegada' || pathname === '/aprobacion-detalle';
  const itemActivo = {
    borderRadius: 12,
    overflow: 'hidden' as const,
    marginHorizontal: 3,
    marginVertical: 6,
    backgroundColor: colores.primario,
  };

  return (
    <>
    {/* GPS automático al entrar, seguimiento mientras hay un servicio en curso y envío de demoras guardadas sin conexión */}
    <MonitorCampo />
    {/* HU-18: confirma la conexión mientras no hay señal y avisa «Conexión recuperada» (el aviso «Sin conexión» va bajo la barra superior de cada pantalla) */}
    <VigilanteConexion />
    <Tabs
      // "Volver" regresa a la pantalla anterior (agenda → detalle → checklist), no siempre al menú.
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colores.blanco,
        tabBarInactiveTintColor: colores.textoSecundario,
        tabBarActiveBackgroundColor: colores.primario,
        tabBarItemStyle: { borderRadius: 12, overflow: 'hidden', marginHorizontal: 3, marginVertical: 6 },
        tabBarLabelStyle: { fontSize: tamanoEtiqueta, fontWeight: '600' },
        tabBarAllowFontScaling: false,
        tabBarStyle: {
          height: 72 + margenInferior,
          paddingBottom: margenInferior,
          paddingHorizontal: 4,
          borderTopColor: colores.bordeSuave,
        },
        sceneStyle: { backgroundColor: colores.fondo },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Menú',
          // En las pantallas de la ruta del técnico la pestaña Menú se pinta como activa
          ...(menuMarcado
            ? {
                tabBarItemStyle: itemActivo,
                tabBarLabelStyle: { fontSize: tamanoEtiqueta, fontWeight: '600', color: colores.blanco },
              }
            : {}),
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="grid-outline" color={menuMarcado ? colores.blanco : (color as string)} size={size} />
          ),
        }}
      />
      {/* HU-31: centro de aprobaciones (solo Jefatura). Va aquí para quedar entre Menú y Notificaciones. */}
      <Tabs.Screen
        name="aprobaciones"
        options={
          esJefatura
            ? {
                title: 'Aprobaciones',
                tabBarBadge: aprobacionesPendientes > 0 ? aprobacionesPendientes : undefined,
                tabBarBadgeStyle: { backgroundColor: colores.error, color: colores.blanco, fontSize: 10 },
                ...(enDetalleAprobacion
                  ? {
                      tabBarItemStyle: itemActivo,
                      tabBarLabelStyle: { fontSize: tamanoEtiqueta, fontWeight: '600', color: colores.blanco },
                    }
                  : {}),
                tabBarIcon: ({ color, size }) => (
                  <Ionicons name="checkmark-done-outline" color={enDetalleAprobacion ? colores.blanco : (color as string)} size={size} />
                ),
              }
            : { title: 'Aprobaciones', ...sinBoton }
        }
      />
      <Tabs.Screen
        name="notificaciones"
        options={{
          title: 'Notificaciones',
          tabBarIcon: ({ color, size }) => <Ionicons name="notifications-outline" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="asistente"
        options={
          esJefatura
            ? { title: 'Asistente', ...sinBoton }
            : {
                title: 'Asistente',
                // En la fuente consultada y en Guardados la pestaña Asistente se pinta como activa
                ...(enAsistente
                  ? {
                      tabBarItemStyle: itemActivo,
                      tabBarLabelStyle: { fontSize: tamanoEtiqueta, fontWeight: '600', color: colores.blanco },
                    }
                  : {}),
                tabBarIcon: ({ color, size }) => <Ionicons name="headset-outline" color={enAsistente ? colores.blanco : (color as string)} size={size} />,
              }
        }
      />
      {/* HU-19: fuente consultada y guardados del asistente (se entra desde la pestaña Asistente). */}
      <Tabs.Screen
        name="asistente-fuente"
        options={{ title: 'Fuente consultada', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="asistente-guardados"
        options={{ title: 'Guardados', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      {/* HU-29 / HU-30: Panel de Campo y seguimiento del servicio (solo Jefatura; se entra desde la tarjeta "Panel de Campo" del menú). */}
      <Tabs.Screen name="panel-campo" options={{ title: 'Panel de Campo', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="servicios-activos" options={{ title: 'Servicios activos', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="servicio-jefatura" options={{ title: 'Seguimiento del servicio', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="ruta-servicio" options={{ title: 'Ubicación y ruta', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      {/* HU-14 / HU-34: correlativos de Metrología (solicitud y tickets del técnico; solicitudes del Jefe de Metrología). */}
      <Tabs.Screen name="solicitud-correlativo" options={{ title: 'Solicitud de correlativo', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="mis-tickets" options={{ title: 'Mis tickets', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="reloj-marcador" options={{ title: 'Reloj marcador', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="firma-informes" options={{ title: 'Lista de informes', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="firma" options={{ title: 'Firma del responsable', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="constancia" options={{ title: 'Constancia de servicio', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="constancia-formato-fisico" options={{ title: 'Formato físico', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="correlativos" options={{ title: 'Correlativos', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen
        name="perfil"
        options={{
          title: 'Perfil',
          // En "Mi cuenta" la pestaña Perfil se pinta como activa
          ...(enCuenta
            ? {
                tabBarItemStyle: itemActivo,
                tabBarLabelStyle: { fontSize: tamanoEtiqueta, fontWeight: '600', color: colores.blanco },
              }
            : {}),
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person-outline" color={enCuenta ? colores.blanco : (color as string)} size={size} />
          ),
        }}
      />
      {/* HU-02: Mi cuenta (datos del técnico y cambio de contraseña), se entra desde Perfil. */}
      <Tabs.Screen
        name="mi-cuenta"
        options={{ title: 'Mi cuenta', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      {/* Configuraciones: descarga para trabajar sin señal (se entra desde Perfil o desde el menú). */}
      <Tabs.Screen
        name="configuraciones"
        options={{ title: 'Configuraciones', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      {/* HU-03: sin botón propio en la barra (se entra desde el menú).
          No se usa href: null porque en SDK 58 eso deja la pantalla inaccesible. */}
      <Tabs.Screen
        name="servicios-programados"
        options={{ title: 'Servicios Programados', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      {/* M18: detalle de una evaluación de Servicio Técnico (se entra desde la agenda). */}
      <Tabs.Screen
        name="evaluacion"
        options={{ title: 'Evaluación', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="evaluacion-equipo"
        options={{ title: 'Equipo de la evaluación', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="evaluacion-variables"
        options={{ title: 'Variables ambientales', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="evaluacion-fotos"
        options={{ title: 'Registro fotográfico', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="evaluacion-ensayos"
        options={{ title: 'Ensayos y Calibración', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="evaluacion-cabecera"
        options={{ title: 'Cabecera del Informe de Evaluación', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      {/* HU-04: detalle del servicio y checklist de pre-salida (se entra desde la agenda). */}
      <Tabs.Screen
        name="detalle-servicio"
        options={{ title: 'Servicio Programado', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="checklist-salida"
        options={{ title: 'Validación antes de salir', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="demoras"
        options={{ title: 'Registro de Demoras', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="llegada"
        options={{ title: 'Registrar llegada', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="objetivos"
        options={{ title: 'Objetivos de Hoy', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="seleccionar-equipo"
        options={{ title: 'Seleccionar Equipo', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      {/* HU-32: alerta de campo, incidencia y reasignación de técnico (Jefatura; se entra desde Notificaciones). */}
      <Tabs.Screen name="alertas" options={{ title: 'Alerta de campo', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="alertas-incidencia" options={{ title: 'Registrar incidencia', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="alertas-reasignar" options={{ title: 'Reasignar técnico', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      {/* HU-22: ingreso de equipos de la OS y la ficha de cada equipo (se entra desde el Menú). */}
      <Tabs.Screen
        name="ingreso-equipo"
        options={{ title: 'Ingreso de equipos', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="ingreso-equipo-activo"
        options={{ title: 'Ingreso del equipo', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      {/* HU-23: recepción de instrumentos de una OM en el taller (se entra desde el Menú → Recepción Instrumentos OM). */}
      <Tabs.Screen name="recepcion-om" options={{ title: 'Recepción en taller', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="recepcion-om-detalle" options={{ title: 'Recepción de la OM', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="recepcion-om-instrumento" options={{ title: 'Estado del instrumento', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="recepcion-om-constancia" options={{ title: 'Registrar recepción', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      {/* HU-24: biblioteca de procedimientos y su ficha (se entra desde el Menú). */}
      <Tabs.Screen
        name="procedimientos"
        options={{ title: 'Procedimientos', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="procedimiento-ficha"
        options={{ title: 'Ficha del procedimiento', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      {/* HU-21: trabajos sin terminar guardados en el teléfono (se entra desde el Menú). */}
      <Tabs.Screen
        name="progreso"
        options={{ title: 'Progreso Guardado', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="equipo-nuevo"
        options={{ title: 'Equipo nuevo', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="trabajo-equipo"
        options={{ title: 'Trabajo en el equipo', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="variables-ambientales"
        options={{ title: 'Variables ambientales', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="ensayos"
        options={{ title: 'Ensayos y Calibración', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="registro-fotografico"
        options={{ title: 'Registro fotográfico', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      {/* HU-15: cabecera del informe del equipo (Datos · Detalle Serv. · Observación y pruebas). */}
      <Tabs.Screen
        name="cabecera-informe"
        options={{ title: 'Cabecera del informe', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      {/* HU-37: Agenda y carga del área (Jefatura; se entra desde el menú). */}
      <Tabs.Screen name="agenda-area" options={{ title: 'Agenda del área', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      {/* HU-36: Mi equipo (asistencia y ubicación), ficha del técnico y sus horas contabilizadas (Jefatura; se entra desde el menú). */}
      <Tabs.Screen name="equipo" options={{ title: 'Mi equipo', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="equipo-tecnico" options={{ title: 'Ficha del técnico', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tabs.Screen name="equipo-horas" options={{ title: 'Horas contabilizadas', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      {/* HU-35: viáticos y gastos del equipo (Jefatura; se entra desde el menú). */}
      <Tabs.Screen
        name="viaticos-equipo"
        options={{ title: 'Viáticos y gastos del equipo', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      {/* HU-33: informes por revisar y revisión de un informe técnico (Jefatura; se entra desde el menú). */}
      <Tabs.Screen
        name="informes-revision"
        options={{ title: 'Informes por revisar', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="informe-revision"
        options={{ title: 'Revisar informe', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      {/* HU-31: detalle de una solicitud de salida (se entra desde Aprobaciones). */}
      <Tabs.Screen
        name="aprobacion-salida"
        options={{ title: 'Autorización de salida', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      {/* HU-06 / HU-31: detalle de una llegada forzada (se entra desde Aprobaciones). */}
      <Tabs.Screen
        name="aprobacion-llegada"
        options={{ title: 'Llegada forzada', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      {/* HU-31: detalle de una evidencia forzada, un ensayo con error o un gasto (se entra desde Aprobaciones). */}
      <Tabs.Screen
        name="aprobacion-detalle"
        options={{ title: 'Aprobación', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      {/* HU-25 / HU-26: viáticos asignados al programar y gastos rendidos (se entra desde el menú). */}
      <Tabs.Screen
        name="viaticos-gastos"
        options={{ title: 'Viáticos y Gastos', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="viatico"
        options={{ title: 'Viático', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      <Tabs.Screen
        name="solicitud-gasto"
        options={{ title: 'Gasto', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      {/* HU-25 / HU-27: rendir un gasto, solicitar un reembolso o corregir un gasto observado. */}
      <Tabs.Screen
        name="rendir-gasto"
        options={{ title: 'Rendir gasto', tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
    </Tabs>
    <AvisoConexionRecuperada />
    </>
  );
}

