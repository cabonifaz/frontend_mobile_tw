/**
 * Capacidad, d y e del equipo que el técnico puede corregir en Ensayos y Calibración (siempre en kg). Mismas reglas que el servidor
 * (SP_AjustarEspecificacionEquipoMovil), que las vuelve a validar: mayores que 0, hasta 4 decimales y d ≤ e ≤ capacidad.
 */
export const MAX_DECIMALES_ESPEC = 4;
export const MAX_VALOR_ESPEC = 100_000_000;

export interface EspecificacionEquipo {
  capacidad: number;
  d: number;
  e: number;
}

/** "0,5" o "0.5" → 0.5; vacío o no numérico → null. */
export function numeroDeTexto(texto: string): number | null {
  const t = texto.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Texto de un número para el campo de edición (sin notación científica). */
export function textoDeNumero(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '';
  return String(Number(n.toFixed(MAX_DECIMALES_ESPEC)));
}

const decimalesDe = (t: string) => (t.trim().replace(',', '.').split('.')[1] ?? '').length;

/** Valida lo digitado: devuelve los valores o el mensaje para el técnico. `anterior` evita pedir cambios si nada cambió. */
export function validarEspecificacion(
  capacidad: string,
  d: string,
  e: string,
  anterior?: { capMaxima: number | null; d: number | null; e: number | null },
): { valores: EspecificacionEquipo } | { error: string } {
  const c = numeroDeTexto(capacidad);
  const dd = numeroDeTexto(d);
  const ee = numeroDeTexto(e);
  if (c === null || dd === null || ee === null) return { error: 'Escribe la capacidad, d y e con números (por ejemplo 20 o 0.001).' };
  if (c <= 0 || dd <= 0 || ee <= 0) return { error: 'La capacidad, d y e deben ser mayores que 0.' };
  if (c > MAX_VALOR_ESPEC || dd > MAX_VALOR_ESPEC || ee > MAX_VALOR_ESPEC) return { error: 'Revisa los valores: son demasiado grandes.' };
  if ([capacidad, d, e].some((t) => decimalesDe(t) > MAX_DECIMALES_ESPEC)) return { error: `La capacidad, d y e admiten hasta ${MAX_DECIMALES_ESPEC} decimales.` };
  if (dd > ee) return { error: 'La división de verificación (e) no puede ser menor que d.' };
  if (ee > c) return { error: 'La división de verificación (e) no puede ser mayor que la capacidad.' };
  if (anterior && anterior.capMaxima === c && anterior.d === dd && anterior.e === ee) return { error: 'No hay cambios en la capacidad, d ni e.' };
  return { valores: { capacidad: c, d: dd, e: ee } };
}
