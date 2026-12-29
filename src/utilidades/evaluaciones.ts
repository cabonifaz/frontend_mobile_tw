import type { AccionEvaluacion, Evaluacion, EstadoEvaluacion } from '@/api/evaluaciones';
import type { FiltroServicios } from '@/api/servicios';
import { fechaLimaHoy, type ContadoresAgenda } from './agenda';

/**
 * M18 — Reglas de las evaluaciones que se resuelven en la app (funciones puras).
 * La evaluación se ve en Servicios Programados junto a las OS/OM: aquí se aplican las acciones guardadas sin señal, los filtros de la agenda
 * (Todos / Hoy / Pendientes / En curso), la búsqueda local y el orden.
 */

/** Estado que ve el técnico: el del servidor con sus acciones pendientes ya aplicadas; «finalizada» solo mientras la finalización espera la señal. */
export type EstadoVistaEvaluacion = EstadoEvaluacion | 'finalizada';

export interface EvaluacionVista extends Omit<Evaluacion, 'estado'> {
  estado: EstadoVistaEvaluacion;
  /** Hay una acción (iniciar o finalizar) guardada en el teléfono que todavía no llegó al servidor. */
  porEnviar: boolean;
}

export interface AccionEvaluacionLocal {
  idEvaluacion: number;
  accion: AccionEvaluacion;
  /** ISO 8601, UTC: la hora en que el técnico tocó el botón. */
  capturadoEn: string;
}

/** null si la acción corresponde al estado que ve el técnico; si no, el motivo para mostrarle. */
export function validarAccionEvaluacion(estado: EstadoVistaEvaluacion, accion: AccionEvaluacion): string | null {
  if (accion === 'iniciar') {
    if (estado === 'programada') return null;
    return estado === 'en_ejecucion' ? 'La evaluación ya está en ejecución.' : 'La evaluación ya está finalizada.';
  }
  if (estado === 'en_ejecucion') return null;
  return estado === 'programada' ? 'Primero inicia la evaluación.' : 'La evaluación ya está finalizada.';
}

/** Aplica las acciones guardadas sin señal (de la más antigua a la más reciente) sobre la lista del servidor. Una acción que no corresponde al estado se ignora. */
export function aplicarAccionesPendientes(lista: readonly Evaluacion[], pendientes: readonly AccionEvaluacionLocal[]): EvaluacionVista[] {
  const ordenadas = [...pendientes].sort((a, b) => a.capturadoEn.localeCompare(b.capturadoEn));
  return lista.map((e) => {
    let vista: EvaluacionVista = { ...e, porEnviar: false };
    for (const p of ordenadas) {
      if (p.idEvaluacion !== e.idEvaluacion || validarAccionEvaluacion(vista.estado, p.accion) !== null) continue;
      vista = { ...vista, estado: p.accion === 'iniciar' ? 'en_ejecucion' : 'finalizada', porEnviar: true };
    }
    return vista;
  });
}

/** Una evaluación en ejecución cuenta como «de hoy» aunque su fecha sea otra: es lo que el técnico tiene en las manos. */
export function filtrarEvaluaciones(lista: readonly EvaluacionVista[], filtro: FiltroServicios, hoy: string = fechaLimaHoy()): EvaluacionVista[] {
  switch (filtro) {
    case 'hoy':
      return lista.filter((e) => e.estado === 'en_ejecucion' || (e.estado === 'programada' && e.fechaEvaluacion.slice(0, 10) <= hoy));
    case 'pendientes':
      return lista.filter((e) => e.estado === 'programada' && e.fechaEvaluacion.slice(0, 10) > hoy);
    case 'en_ejecucion':
      return lista.filter((e) => e.estado === 'en_ejecucion');
    default:
      return [...lista];
  }
}

export function contarEvaluaciones(lista: readonly EvaluacionVista[], hoy: string = fechaLimaHoy()): ContadoresAgenda {
  return {
    todos: lista.length,
    hoy: filtrarEvaluaciones(lista, 'hoy', hoy).length,
    pendientes: filtrarEvaluaciones(lista, 'pendientes', hoy).length,
    enCurso: filtrarEvaluaciones(lista, 'en_ejecucion', hoy).length,
  };
}

/** Suma los contadores de las OS/OM y los de las evaluaciones. */
export function sumarContadores(a: ContadoresAgenda, b: ContadoresAgenda): ContadoresAgenda {
  return { todos: a.todos + b.todos, hoy: a.hoy + b.hoy, pendientes: a.pendientes + b.pendientes, enCurso: a.enCurso + b.enCurso };
}

/** Búsqueda local por N° de evaluación, RQ o cliente (sin distinguir mayúsculas ni comodines). */
export function buscarEvaluaciones(lista: readonly EvaluacionVista[], texto: string): EvaluacionVista[] {
  const q = texto.trim().toLowerCase();
  if (!q) return [...lista];
  return lista.filter((e) => [e.numeroEvaluacion, e.numeroRq, e.cliente].some((v) => !!v && v.toLowerCase().includes(q)));
}

/** En ejecución primero; luego por fecha (la más próxima primero) y por número. */
export function ordenarEvaluaciones(lista: readonly EvaluacionVista[]): EvaluacionVista[] {
  const rango = (e: EvaluacionVista) => (e.estado === 'en_ejecucion' ? 0 : e.estado === 'programada' ? 1 : 2);
  return [...lista].sort(
    (a, b) => rango(a) - rango(b) || a.fechaEvaluacion.localeCompare(b.fechaEvaluacion) || a.numeroEvaluacion.localeCompare(b.numeroEvaluacion),
  );
}

export const ETIQUETA_ESTADO_EVALUACION: Record<EstadoVistaEvaluacion, string> = {
  programada: 'PROGRAMADA',
  en_ejecucion: 'EN CURSO',
  finalizada: 'FINALIZADA',
};

export function textoRecojoEquipos(recojoEquipos: boolean): string {
  return recojoEquipos ? 'Equipos al laboratorio TW' : 'Evaluación en planta';
}

export function textoEquipos(n: number): string {
  return n === 0 ? 'Sin equipos' : n === 1 ? '1 equipo' : `${n} equipos`;
}

/** "TW-0101 · Balanza de plataforma" con lo que haya (código TW, código del cliente o serie y el nombre). */
export function tituloEquipoEvaluacion(e: { codigoTw: string | null; codigoCliente: string | null; nombre: string | null; numSerie: string | null }): string {
  const codigo = e.codigoTw || e.codigoCliente || (e.numSerie ? `S/N ${e.numSerie}` : '');
  return [codigo, e.nombre].filter(Boolean).join(' · ') || 'Equipo';
}
