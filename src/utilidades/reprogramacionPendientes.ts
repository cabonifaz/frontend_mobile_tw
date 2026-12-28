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
  if (!fechaValida(fecha)) return 'Elige la nueva fecha.';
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

const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const aUtc = (iso: string): Date => new Date(`${iso}T00:00:00Z`);

/** «2026-12-28» + n días → «2026-12-29» (n puede ser negativo). */
export function sumarDias(iso: string, dias: number): string {
  const f = aUtc(iso);
  f.setUTCDate(f.getUTCDate() + dias);
  return f.toISOString().slice(0, 10);
}

/** «2026-12-28» → «lunes 28/12/2026»; vacío o no válido → «». */
export function fechaConDia(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  return `${DIAS_SEMANA[aUtc(iso).getUTCDay()]} ${fechaTexto(iso)}`;
}

/** Mes mostrado en el calendario: «diciembre 2026». */
export function nombreMes(anio: number, mes: number): string {
  return `${MESES[mes]} ${anio}`;
}

/** Mes (0-11) anterior o siguiente. */
export function moverMes(anio: number, mes: number, delta: number): { anio: number; mes: number } {
  const total = anio * 12 + mes + delta;
  return { anio: Math.floor(total / 12), mes: ((total % 12) + 12) % 12 };
}

/** Semanas del mes (lunes a domingo): cada celda es «yyyy-MM-dd» o null (relleno). */
export function semanasDelMes(anio: number, mes: number): (string | null)[][] {
  const primero = new Date(Date.UTC(anio, mes, 1));
  const diasMes = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  const hueco = (primero.getUTCDay() + 6) % 7; // lunes = 0
  const celdas: (string | null)[] = Array(hueco).fill(null);
  for (let d = 1; d <= diasMes; d++) celdas.push(new Date(Date.UTC(anio, mes, d)).toISOString().slice(0, 10));
  while (celdas.length % 7 !== 0) celdas.push(null);
  const semanas: (string | null)[][] = [];
  for (let i = 0; i < celdas.length; i += 7) semanas.push(celdas.slice(i, i + 7));
  return semanas;
}

/** Atajos de horario para no escribir las horas. */
export const HORARIOS_RAPIDOS = [
  { texto: 'Mañana', horaInicio: '08:00', horaFin: '12:00' },
  { texto: 'Tarde', horaInicio: '13:00', horaFin: '17:00' },
  { texto: 'Día completo', horaInicio: '08:00', horaFin: '17:00' },
] as const;
