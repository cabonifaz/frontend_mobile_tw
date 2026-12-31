import { entorno } from '@/config/entorno';
import { solicitar, type EnvioDiferido } from './cliente';
import { mockEvaluaciones } from './mock';
import { conRespaldo, leerRespaldo } from './respaldo';

/**
 * M18 — Evaluaciones de Servicio Técnico en la app (Servicios Programados).
 * Backend: GET  api/movil/evaluaciones                          → SP_ObtenerEvaluacionesMovil
 *          POST api/movil/evaluaciones/{id}/iniciar|finalizar   → SP_CambiarEstadoEvaluacionMovil
 * Tablas: evaluacion, evaluacion_equipo, evaluacion_historial, equipo_cliente, requerimiento, cliente, sede_cliente, usuario.
 * La evaluación no pasa por Programación (Mód 8): la intranet la deja «programada» con fecha, técnico responsable y apoyo opcional. No crea OS ni visita.
 * Solo vienen las evaluaciones programadas o en ejecución donde el técnico del token es responsable o apoyo; las finalizadas, anuladas o reprogramadas a otro técnico dejan de venir.
 * Se ven sin señal con lo último guardado (clave `evaluaciones`) e Iniciar / Finalizar también funcionan sin señal (`api/colaEvaluaciones.ts`).
 */
export type EstadoEvaluacion = 'programada' | 'en_ejecucion';
export type AccionEvaluacion = 'iniciar' | 'finalizar';
export type RolEvaluacion = 'responsable' | 'apoyo';

export interface EquipoEvaluacion {
  idEquipo: number;
  codigoTw: string | null;
  codigoCliente: string | null;
  nombre: string | null;
  marca: string | null;
  modelo: string | null;
  numSerie: string | null;
  /** Etapas (de 4) del trabajo de evaluación de este equipo ya conformes. Un back anterior no lo envía. */
  etapasConformes?: number;
  /** El Informe de Evaluación de este equipo ya se generó. Un back anterior no lo envía. */
  informeGenerado?: boolean;
  /** IE-####-AAAA del Informe de Evaluación ya generado. */
  numeroInforme?: string | null;
}

export interface Evaluacion {
  idEvaluacion: number;
  /** "EV-0001-2026". */
  numeroEvaluacion: string;
  numeroRq: string | null;
  cliente: string | null;
  sede: string | null;
  direccion: string | null;
  /** true = los equipos van al laboratorio de TW; false = el técnico evalúa en la planta del cliente. */
  recojoEquipos: boolean;
  /** "yyyy-MM-dd" (hora de Lima). */
  fechaEvaluacion: string;
  estado: EstadoEvaluacion;
  rol: RolEvaluacion;
  responsable: string | null;
  apoyo: string | null;
  /** Observaciones internas de la ficha (no van al cliente). */
  observaciones: string | null;
  /** Hora de Lima sin zona (usar `fechaDesdeApi`). */
  iniciadaEn: string | null;
  equipos: EquipoEvaluacion[];
}

export interface ResultadoCambioEvaluacion {
  idEvaluacion: number;
  estado: 'en_ejecucion' | 'finalizada';
}

/** Máximo de la observación al finalizar (el back admite 500; con menos cabe en el almacenamiento seguro del teléfono cuando se guarda sin señal). */
export const MAX_OBSERVACION_EVALUACION = 300;

/** Mis evaluaciones programadas o en ejecución. Sin señal devuelve lo último guardado. */
export async function obtenerEvaluaciones(token: string, idUsuario: number): Promise<Evaluacion[]> {
  if (entorno.usarMock) return mockEvaluaciones.listar();
  return (await conRespaldo(idUsuario, 'evaluaciones', async () => (await solicitar<Evaluacion[]>('/api/movil/evaluaciones', { token })).datos ?? [])).datos;
}

/**
 * Inicia o finaliza una evaluación. Idempotente en el servidor: repetir la misma acción responde éxito. `capturadoEn` es la hora (ISO UTC) en que el técnico tocó el botón;
 * `diferido` marca el envío como reenvío de lo guardado en el teléfono (lo usa la cola).
 */
export async function cambiarEstadoEvaluacion(
  token: string,
  idEvaluacion: number,
  accion: AccionEvaluacion,
  opciones: { capturadoEn?: string; observacion?: string | null; diferido?: EnvioDiferido } = {},
): Promise<ResultadoCambioEvaluacion> {
  if (entorno.usarMock) return mockEvaluaciones.cambiar(idEvaluacion, accion);
  const observacion = accion === 'finalizar' ? opciones.observacion?.trim() || undefined : undefined;
  const r = await solicitar<ResultadoCambioEvaluacion>(`/api/movil/evaluaciones/${idEvaluacion}/${accion}`, {
    token,
    metodo: 'POST',
    cuerpo: { capturadoEn: opciones.capturadoEn, observacion },
    diferido: opciones.diferido,
  });
  return r.datos ?? { idEvaluacion, estado: accion === 'iniciar' ? 'en_ejecucion' : 'finalizada' };
}

/**
 * Deja en el respaldo local (lo que se ve sin señal) el estado que ya aceptó el servidor: iniciada pasa a «en ejecución» y finalizada sale de la lista. Así, sin señal y
 * después de enviar, la tarjeta no vuelve al estado viejo. Nunca lanza error.
 */
export async function actualizarRespaldoEvaluacion(idUsuario: number, idEvaluacion: number, estado: ResultadoCambioEvaluacion['estado']): Promise<void> {
  if (entorno.usarMock || !idUsuario) return;
  try {
    const guardada = await leerRespaldo<Evaluacion[]>(idUsuario, 'evaluaciones');
    if (!guardada) return;
    const nueva =
      estado === 'finalizada'
        ? guardada.filter((e) => e.idEvaluacion !== idEvaluacion)
        : guardada.map((e) => (e.idEvaluacion === idEvaluacion ? { ...e, estado: 'en_ejecucion' as const } : e));
    await conRespaldo(idUsuario, 'evaluaciones', async () => nueva);
  } catch {
    // el respaldo es una ayuda: si no se puede escribir, la próxima descarga lo corrige
  }
}
