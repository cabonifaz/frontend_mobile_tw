/**
 * Posiciones de excentricidad que fija el tipo de equipo, tal como las tiene la Cabecera del informe en este momento (aunque aún no se haya guardado).
 * También dice si el equipo es una balanza de camiones (lleva la pestaña Carga rodante). Las pantallas de las pestañas quedan montadas: la cabecera las publica aquí y Ensayos se actualiza solo, sin guardar ni refrescar.
 */
type Valor = { posiciones: number | null; camiones: boolean };

const valores = new Map<string, Valor>();
const oyentes = new Set<() => void>();
const clave = (idOs: number, idOsEquipo: number) => `${idOs}|${idOsEquipo}`;

export function publicarPosiciones(idOs: number, idOsEquipo: number, posiciones: number | null, camiones = false): void {
  const k = clave(idOs, idOsEquipo);
  const actual = valores.get(k);
  if (actual && actual.posiciones === posiciones && actual.camiones === camiones) return;
  valores.set(k, { posiciones, camiones });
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
