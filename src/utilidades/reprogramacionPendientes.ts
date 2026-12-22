import { fechaValida, horaValida } from '@/utilidades/agendaArea';

/** Reglas de pantalla de "Reprogramar lo pendiente" (las de fondo las vuelve a validar el back). */

export const MAX_MOTIVO_REPROGRAMACION = 500;
export const MIN_MOTIVO_REPROGRAMACION = 3;

export interface FormularioReprogramacion {
  fecha: string;
  horaInicio: string;
  horaFin: string;
  motivo: string;
}

/** Lo que falta o está mal en la propuesta (null = lista para enviar). `hoy` = fecha de hoy en Lima «yyyy-MM-dd»: la nueva fecha debe ser posterior. */
export function errorPropuestaReprogramacion(f: FormularioReprogramacion, hoy: string): string | null {
  const fecha = f.fecha.trim();
  if (!fechaValida(fecha)) return 'Escribe la nueva fecha como AAAA-MM-DD.';
  if (fecha <= hoy) return 'La nueva fecha debe ser posterior a hoy.';
  if (!horaValida(f.horaInicio) || !horaValida(f.horaFin)) return 'Escribe la hora de inicio y de fin como HH:MM (24 horas).';
  if (f.horaFin.trim() <= f.horaInicio.trim()) return 'La hora de fin debe ser posterior a la de inicio.';
  const motivo = f.motivo.trim();
  if (motivo.length < MIN_MOTIVO_REPROGRAMACION) return 'Indica por qué queda pendiente.';
  if (motivo.length > MAX_MOTIVO_REPROGRAMACION) return `El motivo puede tener hasta ${MAX_MOTIVO_REPROGRAMACION} caracteres.`;
  return null;
}

/** «2026-12-28» → «28/12/2026»; vacío → «—». */
export function fechaTexto(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '—';
}
