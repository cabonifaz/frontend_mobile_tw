import { guardar, leer } from '@/sesion/almacenamiento';
import { conRespaldo, type ConRespaldo } from './respaldo';

/**
 * Programación parcial: una OS puede atenderse en varias visitas, cada una con su fecha, sus técnicos, sus equipos, su llegada, sus firmas y su constancia.
 *
 * La app recuerda qué visita abrió el técnico en cada OS (la fila de la agenda que tocó) y la capa de API la manda como `?idProgramacion=`.
 * Sin visita recordada el back elige la del técnico (hoy → la próxima → la última) y la app adopta la que venga en la respuesta.
 * Una OS que se atiende entera no tiene visita: no se manda nada y todo queda como antes.
 */

const CLAVE = 'tw.visitas';
/** Tope de órdenes recordadas (SecureStore admite valores pequeños). */
const MAXIMO = 60;

let memoria: Map<number, number> | null = null;
let version = 0;
const escuchas = new Set<() => void>();

async function cargar(): Promise<Map<number, number>> {
  if (memoria) return memoria;
  const mapa = new Map<number, number>();
  try {
    const crudo = await leer(CLAVE);
    const pares = crudo ? (JSON.parse(crudo) as unknown) : [];
    for (const par of Array.isArray(pares) ? pares : []) {
      if (Array.isArray(par) && Number.isInteger(par[0]) && Number.isInteger(par[1])) mapa.set(par[0] as number, par[1] as number);
    }
  } catch {
    // valor dañado: se empieza sin visitas recordadas
  }
  memoria ??= mapa;
  return memoria;
}

async function persistir(m: Map<number, number>) {
  await guardar(CLAVE, JSON.stringify([...m].slice(-MAXIMO)));
}

/** La visita recordada de esa OS, o null. */
export async function visitaDe(idOs: number): Promise<number | null> {
  return (await cargar()).get(idOs) ?? null;
}

/**
 * El técnico abrió esa visita (o, con null, entró a la OS sin elegir una: el back decidirá).
 * Las pantallas que siguen montadas vuelven a consultar, porque su id de OS puede ser el mismo.
 */
export async function fijarVisita(idOs: number, idProgramacion: number | null | undefined): Promise<void> {
  const m = await cargar();
  const nueva = idProgramacion ?? null;
  if ((m.get(idOs) ?? null) === nueva) return;
  m.delete(idOs);
  if (nueva !== null) m.set(idOs, nueva);
  await persistir(m);
  version++;
  escuchas.forEach((f) => f());
}

/** Recuerda la visita que eligió el back, solo si todavía no hay una. */
export async function adoptarVisita(idOs: number, idProgramacion: number | null | undefined): Promise<void> {
  if (!idProgramacion) return;
  const m = await cargar();
  if (m.has(idOs)) return;
  m.set(idOs, idProgramacion);
  await persistir(m);
}

/** `undefined` = la visita recordada; un número o `null` = esa visita exactamente. */
export async function resolverVisita(idOs: number, idProgramacion: number | null | undefined): Promise<number | null> {
  return idProgramacion !== undefined ? idProgramacion : visitaDe(idOs);
}

/** Agrega `idProgramacion` a la ruta cuando hay visita. */
export function conVisita(url: string, idProgramacion: number | null): string {
  if (!idProgramacion) return url;
  return `${url}${url.includes('?') ? '&' : '?'}idProgramacion=${idProgramacion}`;
}

/** Clave de lo guardado en el teléfono: cada visita guarda lo suyo; sin visita, la clave de siempre. */
export function claveVisita(base: string, idOs: number, idProgramacion: number | null): string {
  return idProgramacion ? `${base}.${idOs}.v${idProgramacion}` : `${base}.${idOs}`;
}

/**
 * `conRespaldo` separado por visita. Si se preguntó sin visita y el back respondió con una, la respuesta se guarda también con la clave de esa visita
 * (es la que se leerá sin señal) y, si el llamador no pidió una visita concreta, se adopta.
 */
export async function conRespaldoDeVisita<T>(
  idUsuario: number,
  base: string,
  idOs: number,
  idProgramacion: number | null | undefined,
  consulta: (idProgramacion: number | null) => Promise<T>,
  visitaDeDatos: (datos: T) => number | null | undefined,
): Promise<ConRespaldo<T>> {
  const visita = await resolverVisita(idOs, idProgramacion);
  const r = await conRespaldo(idUsuario, claveVisita(base, idOs, visita), () => consulta(visita));
  const respondida = r.sinConexion || visita !== null ? null : (visitaDeDatos(r.datos) ?? null);
  if (respondida !== null) {
    await conRespaldo(idUsuario, claveVisita(base, idOs, respondida), async () => r.datos);
    if (idProgramacion === undefined) await adoptarVisita(idOs, respondida);
  }
  return r;
}

/** Cambia cada vez que el técnico abre otra visita (ver `useConsulta`). */
export function versionVisita(): number {
  return version;
}

export function suscribirVisita(f: () => void): () => void {
  escuchas.add(f);
  return () => {
    escuchas.delete(f);
  };
}
