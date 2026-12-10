/**
 * HU-27 — Reglas de pantalla para rendir un gasto o solicitar un reembolso (las valida también el back; aquí solo se evita enviar algo que se sabe que fallará).
 */

/** Fotos del comprobante por gasto. */
export const MAX_FOTOS_GASTO = 5;

/** Identificador del gasto generado en el teléfono: un reintento con el mismo valor no duplica el gasto. */
export function nuevoIdCliente(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** "45", "45.5", "45,50" → número con hasta 2 decimales (> 0); otra cosa → null. */
export function leerMontoGasto(texto: string): number | null {
  const t = texto.trim().replace(/\s+/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Suma en céntimos, para que 30.00 + 15.50 sea exactamente 45.50. */
export function sumar(montos: number[]): number {
  return montos.reduce((a, m) => a + Math.round(m * 100), 0) / 100;
}

/** Momento actual en hora de Lima: la fecha y hora con las que se registra el gasto. */
export function momentoLima(ahora: number = Date.now()): { fecha: string; hora: string } {
  const iso = new Date(ahora - 5 * 3600_000).toISOString();
  return { fecha: iso.slice(0, 10), hora: iso.slice(11, 16) };
}

/** "dd/mm/aaaa · HH:mm" (los gastos anteriores no tienen hora). */
export function fechaHoraGasto(fecha: string | null | undefined, hora?: string | null): string {
  const [a, m, d] = (fecha ?? '').slice(0, 10).split('-');
  return a && m && d ? [`${d}/${m}/${a}`, hora].filter(Boolean).join(' · ') : '—';
}
