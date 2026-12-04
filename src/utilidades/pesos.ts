/**
 * Pesos que llegan como texto libre del equipo (capacidad máxima, d y e). Se leen igual que en el servidor (SP_EspecEquipoMovil) para que lo armado
 * sin conexión coincida con lo que se ve con señal: "0,5" es decimal, "1,500" y "80 000" son miles, y todo se trabaja en kilogramos.
 */

/** "10 kg" / "0,5 g" / "1,500 kg" → 10 / 0.5 / 1500 (sin convertir la unidad). */
export function numeroDeTexto(texto: string | null | undefined): number | null {
  const t = (texto ?? '').trim();
  const limpio = /^\d+,\d{1,2}(\D|$)/.test(t) ? t.replace(',', '.') : t.replace(/[,\s]/g, '');
  const n = Number(/\d+(\.\d+)?/.exec(limpio)?.[0]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

const POR_KG: Record<string, number> = { mg: 1_000_000, g: 1000, t: 0.001 };
const unidadEscrita = (texto: string | null | undefined): string | undefined => /[a-zA-Z]+/.exec(texto ?? '')?.[0].toLowerCase();

/** El peso en kg: usa la unidad escrita en el texto; si no tiene, la de `textoUnidad` (la capacidad del equipo); si tampoco, kg. */
export function pesoEnKg(texto: string | null | undefined, textoUnidad?: string | null): number | null {
  const n = numeroDeTexto(texto);
  if (n === null) return null;
  return Number((n / (POR_KG[unidadEscrita(texto) ?? unidadEscrita(textoUnidad) ?? 'kg'] ?? 1)).toFixed(7));
}
