import { entorno } from '@/config/entorno';
import { solicitar } from './cliente';

/**
 * Reprogramación de los objetivos que quedaron pendientes en la visita, dentro de la MISMA OS / OM (con aprobación de Jefatura).
 * Backend: GET y POST api/movil/servicios/{idOs}/reprogramacion → SP_ObtenerReprogramacionMovil y SP_SolicitarReprogramacionMovil. Tabla: reprogramacion_os_solicitud.
 * Jefatura la resuelve en Aprobaciones (tipo `reprogramacion`).
 */
export interface ReprogramacionOs {
  numeroOs: string;
  estadoOs: string;
  /** El técnico puede proponerla ahora (la OS va por visitas y le quedan objetivos pendientes en su visita). */
  disponible: boolean;
  /** Por qué no se puede, cuando `disponible` es false. */
  motivoNoDisponible: string | null;
  objetivos: number;
  pendientes: number;
  /** Códigos de los equipos pendientes, separados por coma. */
  codigos: string | null;
  /** Última solicitud de la OS; null si nunca se pidió. */
  estado: 'pendiente' | 'aprobada' | 'rechazada' | null;
  /** «yyyy-MM-dd» */
  fechaPropuesta: string | null;
  horaInicio: string | null;
  horaFin: string | null;
  motivo: string | null;
  /** Lo que respondió Jefatura. */
  comentario: string | null;
}

export interface PropuestaReprogramacion {
  /** «yyyy-MM-dd», posterior a hoy. */
  fecha: string;
  /** «HH:mm» */
  horaInicio: string;
  horaFin: string;
  motivo: string;
}

const ruta = (idOs: number) => `/api/movil/servicios/${encodeURIComponent(String(idOs))}/reprogramacion`;

/** Memoria del modo demo (EXPO_PUBLIC_USE_MOCK): se pierde al cerrar la app. */
const demo = new Map<number, ReprogramacionOs>();
const demoDe = (idOs: number): ReprogramacionOs =>
  demo.get(idOs) ?? {
    numeroOs: 'OS-DEMO', estadoOs: 'en_ejecucion', disponible: true, motivoNoDisponible: null, objetivos: 4, pendientes: 2, codigos: 'BAL-012, BAL-015',
    estado: null, fechaPropuesta: null, horaInicio: null, horaFin: null, motivo: null, comentario: null,
  };

export async function obtenerReprogramacionOs(token: string, idOs: number): Promise<ReprogramacionOs> {
  if (entorno.usarMock) return demoDe(idOs);
  return (await solicitar<ReprogramacionOs>(ruta(idOs), { token })).datos!;
}

/** Envía la propuesta a Jefatura. No mueve nada hasta que la aprueben. Devuelve el mensaje del servidor. */
export async function solicitarReprogramacionOs(token: string, idOs: number, p: PropuestaReprogramacion): Promise<string> {
  if (entorno.usarMock) {
    demo.set(idOs, { ...demoDe(idOs), disponible: false, estado: 'pendiente', fechaPropuesta: p.fecha, horaInicio: p.horaInicio, horaFin: p.horaFin, motivo: p.motivo, comentario: null });
    return 'Solicitud enviada a Jefatura.';
  }
  const cuerpo = { fecha: p.fecha.trim(), horaInicio: p.horaInicio.trim(), horaFin: p.horaFin.trim(), motivo: p.motivo.trim() };
  return (await solicitar<boolean>(ruta(idOs), { token, metodo: 'POST', cuerpo })).mensaje;
}
