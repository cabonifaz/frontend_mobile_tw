import type { ComponentProps } from 'react';
import type { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import type { ResumenMenu } from '@/api/menu';
import { soles } from '@/utilidades/dinero';

/**
 * Módulos del menú principal (HU-02), en el orden del mockup y con los nombres
 * que ya usan los técnicos en la app actual de TW (menú lateral): Reloj Marcador,
 * Servicios Programados, Procedimientos, Recepción Instrumentos OM, Ingreso de
 * Equipos OS, Viáticos y Gastos (viáticos y solicitudes de gastos en un solo acceso, HU-25/26/27) y Configuraciones.
 * Nuevos respecto a la app actual: Progreso Guardado y Asistente IA.
 * "Cerrar App" de la app actual está en la pestaña Perfil como "Salir de la app".
 * Los indicadores salen de GET api/movil/menu/resumen; los módulos que aún no tienen
 * datos en el backend se muestran sin indicador.
 * Para habilitar un módulo: crea su pantalla y cambia `ruta` (mientras no tenga,
 * abre la pantalla "Próximamente").
 */
export type Icono =
  | { familia: 'ion'; nombre: ComponentProps<typeof Ionicons>['name'] }
  | { familia: 'mci'; nombre: ComponentProps<typeof MaterialCommunityIcons>['name'] };

export interface Indicador {
  texto: string;
  tono: 'amarillo' | 'azul' | 'gris' | 'rojo' | 'verde';
}

export interface ModuloMenu {
  id: string;
  titulo: string;
  icono: Icono;
  /** Ruta de la pantalla; null = todavía no desarrollada. */
  ruta: string | null;
  destacado?: boolean;
  /** Indicadores bajo el título (puede haber más de uno, p. ej. saldo y gastos en revisión). */
  indicadores?: (r: ResumenMenu) => Indicador[];
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export const modulosMenu: ModuloMenu[] = [
  { id: 'reloj-marcador', titulo: 'Reloj Marcador', icono: { familia: 'ion', nombre: 'time-outline' }, ruta: '/reloj-marcador' }, // HU-20
  {
    id: 'servicios-programados',
    titulo: 'Servicios Programados',
    icono: { familia: 'ion', nombre: 'clipboard-outline' },
    ruta: '/servicios-programados', // HU-03
    indicadores: (r) => [
      {
        texto: r.serviciosAsignados > 0 ? plural(r.serviciosAsignados, 'asignado', 'asignados') : 'Sin asignar',
        tono: r.serviciosAsignados > 0 ? 'amarillo' : 'gris',
      },
    ],
  },
  { id: 'procedimientos', titulo: 'Procedimientos', icono: { familia: 'ion', nombre: 'book-outline' }, ruta: '/procedimientos' }, // HU-24
  {
    id: 'recepcion-instrumentos-om',
    titulo: 'Recepción Instrumentos OM',
    icono: { familia: 'ion', nombre: 'file-tray-outline' },
    ruta: '/recepcion-om', // HU-23
  },
  { id: 'ingreso-equipos-os', titulo: 'Ingreso de Equipos OS', icono: { familia: 'ion', nombre: 'cube-outline' }, ruta: '/ingreso-equipo' }, // HU-22
  {
    id: 'viaticos-gastos',
    titulo: 'Viáticos y Gastos',
    icono: { familia: 'ion', nombre: 'wallet-outline' },
    ruta: '/viaticos-gastos', // HU-25 / HU-26
    // Saldo por rendir de los viáticos activos y gastos que esperan al Jefe de Operaciones (solo si hay algo que mostrar).
    indicadores: (r) => {
      const lista: Indicador[] = [];
      if ((r.viaticosActivos ?? 0) > 0) lista.push({ texto: soles(r.viaticosSaldoPorRendir ?? 0), tono: 'azul' });
      if ((r.gastosEnRevisionCantidad ?? 0) > 0) lista.push({ texto: `${r.gastosEnRevisionCantidad} en revisión`, tono: 'amarillo' });
      return lista;
    },
  },
  { id: 'progreso-guardado', titulo: 'Progreso Guardado', icono: { familia: 'ion', nombre: 'save-outline' }, ruta: '/progreso' }, // HU-21 (el contador sale del teléfono, no del servidor)
  { id: 'configuracion', titulo: 'Configuraciones', icono: { familia: 'ion', nombre: 'settings-outline' }, ruta: '/configuraciones' }, // descarga para trabajar sin señal
  {
    id: 'asistente-ia',
    titulo: 'Asistente IA',
    icono: { familia: 'mci', nombre: 'robot-outline' },
    ruta: '/asistente', // misma pantalla que la pestaña Asistente
    destacado: true,
  },
];

export function moduloPorId(id: string | undefined): ModuloMenu | undefined {
  return modulosMenu.find((m) => m.id === id);
}
