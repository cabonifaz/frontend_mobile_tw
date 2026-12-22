/**
 * Posiciones de excentricidad que fija el tipo de equipo, tal como las tiene la Cabecera del informe en este momento (aunque aún no se haya guardado).
 * Las pantallas de las pestañas quedan montadas: la cabecera las publica aquí y Ensayos se actualiza solo, sin guardar ni refrescar.
 */
type Valor = { posiciones: number | null };

const valores = new Map<string, Valor>();
const oyentes = new Set<() => void>();
const clave = (idOs: number, idOsEquipo: number) => `${idOs}|${idOsEquipo}`;

export function publicarPosiciones(idOs: number, idOsEquipo: number, posiciones: number | null): void {
  const k = clave(idOs, idOsEquipo);
  if (valores.get(k)?.posiciones === posiciones && valores.has(k)) return;
  valores.set(k, { posiciones });
  oyentes.forEach((o) => o());
}

export function suscribirPosiciones(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

/** undefined = la cabecera aún no se abrió en esta sesión (Ensayos usa lo guardado). */
export const leerPosiciones = (idOs: number, idOsEquipo: number): Valor | undefined => valores.get(clave(idOs, idOsEquipo));
