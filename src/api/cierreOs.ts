import { entorno } from '@/config/entorno';
import { solicitar } from './cliente';

/**
 * Cierre de una OS / OM con objetivos sin terminar (con aprobación de Jefatura).
 * Backend: GET y POST api/movil/servicios/{idOs}/cierre-anticipado → SP_ObtenerCierreOsMovil y SP_SolicitarCierreOsMovil. Tabla: cierre_os_solicitud.
 */
export interface CierreOs {
  numeroOs: string;
  estadoOs: string;
  /** De la orden completa (todas sus visitas). */
  objetivos: number;
  sinTerminar: number;
  firmados: number;
  /** Última solicitud de cierre; null si nunca se pidió. */
  estado: 'pendiente' | 'aprobada' | 'rechazada' | null;
  motivo: string | null;
  /** Lo que respondió Jefatura. */
  comentario: string | null;
}

const ruta = (idOs: number) => `/api/movil/servicios/${encodeURIComponent(String(idOs))}/cierre-anticipado`;

/** Memoria del modo demo (EXPO_PUBLIC_USE_MOCK): se pierde al cerrar la app. */
const demo = new Map<number, CierreOs>();
const demoDe = (idOs: number): CierreOs => demo.get(idOs) ?? { numeroOs: 'OS-DEMO', estadoOs: 'en_ejecucion', objetivos: 4, sinTerminar: 2, firmados: 1, estado: null, motivo: null, comentario: null };

export async function obtenerCierreOs(token: string, idOs: number): Promise<CierreOs> {
  if (entorno.usarMock) return demoDe(idOs);
  return (await solicitar<CierreOs>(ruta(idOs), { token })).datos!;
}

/** Envía la solicitud a Jefatura. No cierra la orden. Devuelve el mensaje del servidor. */
export async function solicitarCierreOs(token: string, idOs: number, motivo: string): Promise<string> {
  if (entorno.usarMock) {
    demo.set(idOs, { ...demoDe(idOs), estado: 'pendiente', motivo, comentario: null });
    return 'Solicitud enviada a Jefatura.';
  }
  return (await solicitar<boolean>(ruta(idOs), { token, metodo: 'POST', cuerpo: { motivo: motivo.trim() } })).mensaje;
}
