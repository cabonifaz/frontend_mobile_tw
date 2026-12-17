import type { FormaPlato } from '@/utilidades/ensayos';
import type { FormatoEquipo } from '@/utilidades/formatoEquipo';

export const FORMAS: { valor: FormaPlato; texto: string; icono: 'square-outline' | 'ellipse-outline' | 'triangle-outline' }[] = [
  { valor: 'rectangular', texto: 'Rectangular', icono: 'square-outline' },
  { valor: 'circular', texto: 'Circular', icono: 'ellipse-outline' },
  { valor: 'triangular', texto: 'Triangular', icono: 'triangle-outline' },
];

/** "Marcar / desmarcar todos": los pasos del catálogo que se ven y las casillas propias del formato, juntos. */
export function alternarFormato(
  actuales: ReadonlySet<string>,
  codigos: readonly string[],
  propias: readonly ('burbujaNivelacion' | 'accesoriosCompletos' | 'revisionBotones' | 'pernosCompletos')[],
  marcar: boolean,
): { marcados: Set<string>; casillas: FormatoEquipo } {
  const marcados = new Set(actuales);
  for (const c of codigos) {
    if (marcar) marcados.add(c);
    else marcados.delete(c);
  }
  const casillas: FormatoEquipo = {};
  for (const c of propias) casillas[c] = marcar;
  return { marcados, casillas };
}
