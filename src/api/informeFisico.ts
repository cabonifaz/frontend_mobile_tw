import { entorno } from '@/config/entorno';
import { solicitar } from './cliente';

/**
 * Lectura con IA de la foto del INFORME A MANO (formato de campo «Cabecera del informe» u otros formatos).
 *   GET  api/movil/servicios/{idOs}/equipos/{idOsEquipo}/informe-fisico/lectura → SP_ObtenerLecturaInformeFisicoMovil (la última lectura; null si aún no se leyó)
 *   POST api/movil/servicios/{idOs}/equipos/{idOsEquipo}/informe-fisico/lectura → lee con IA las hojas vigentes del informe (SP_ObtenerHojasInformeFisicoMovil + Gemini
 *        + SP_GuardarLecturaInformeFisicoMovil). Límite: 5 lecturas por equipo cada 10 minutos. Exige conexión.
 * La IA solo PROPONE: la app pone los valores en Variables ambientales y Ensayos y el técnico los revisa y guarda como siempre (el servidor vuelve a validar y calcula
 * error, EMP y conformidad). Error E, EMP y Resultado escritos a mano no se leen. Si la hoja trae el pesaje «Antes» y «Después», el técnico
 * elige cuál usar (por defecto «Después», tras el ajuste). Temperatura y humedad solo se leen si están escritas en la hoja.
 */

export interface VariablesLeidas {
  temperaturaInicial: number | null;
  temperaturaFinal: number | null;
  humedadInicial: number | null;
  humedadFinal: number | null;
  procedencia: string | null;
}

export interface CargaPesajeLeida {
  carga: number | null;
  /** Si la hoja trae «Antes» y «Después», es la de «Después». */
  indicacion: number | null;
  /** Indicación «Antes» del ajuste, si la hoja la trae. */
  indicacionAntes?: number | null;
}

export interface GrupoExcentricidadLeido {
  carga: number | null;
  /** Indicaciones por posición: 1 centro, 2 a 5 esquinas; null = casilla vacía o ilegible. */
  lecturas: (number | null)[];
}

export interface EnsayosLeidos {
  patron: string | null;
  formaPlato: 'rectangular' | 'circular' | 'triangular' | null;
  pesaje: CargaPesajeLeida[];
  excentricidad: GrupoExcentricidadLeido[];
  /** Unidad en que se escribieron las cargas (mg, g, kg, t), si está en la hoja. */
  unidad?: string | null;
}

export interface ContenidoInformeFisico {
  legibilidad: 'BUENA' | 'REGULAR' | 'MALA' | string;
  variables: VariablesLeidas;
  ensayos: EnsayosLeidos;
  observaciones: string | null;
  /** Valores descartados o dudosos: revisarlos antes de guardar. */
  avisos: string[];
}

export interface LecturaInformeFisico {
  idLectura: number;
  /** ISO 8601 (hora de Lima). */
  leidoEn: string | null;
  hojas: number;
  /** false = la foto del informe se volvió a tomar después de leerla: hay que leerla de nuevo. */
  vigente: boolean;
  contenido: ContenidoInformeFisico;
}

const ruta = (idOs: number, idOsEquipo: number) =>
  `/api/movil/servicios/${encodeURIComponent(String(idOs))}/equipos/${encodeURIComponent(String(idOsEquipo))}/informe-fisico/lectura`;

export async function obtenerLecturaInformeFisico(token: string, idOs: number, idOsEquipo: number): Promise<LecturaInformeFisico | null> {
  if (entorno.usarMock) return mock.lectura;
  return (await solicitar<LecturaInformeFisico | null>(ruta(idOs, idOsEquipo), { token })).datos ?? null;
}

/** Lee con IA la foto del informe a mano (hasta 4 hojas). Puede tardar: hasta 75 s. */
export async function leerInformeFisico(token: string, idOs: number, idOsEquipo: number): Promise<{ mensaje: string; datos: LecturaInformeFisico | null }> {
  if (entorno.usarMock) {
    await new Promise<void>((r) => setTimeout(r, 900));
    mock.lectura = { ...LECTURA_DEMO, leidoEn: new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 19) };
    return { mensaje: 'Informe leído: revisa los valores antes de guardar.', datos: mock.lectura };
  }
  const r = await solicitar<LecturaInformeFisico>(ruta(idOs, idOsEquipo), { token, metodo: 'POST', timeoutMs: 75_000 });
  return { mensaje: r.mensaje, datos: r.datos ?? null };
}

// ── Valores para los formularios ───────────────────────────────────────────────────────────

/** Temperatura y humedad a proponer en Variables ambientales: la medición inicial (o la final si la inicial no se leyó). */
export function variablesPropuestas(c: ContenidoInformeFisico): { temperatura: number | null; humedad: number | null; procedencia: string | null } {
  const v = c.variables;
  return { temperatura: v.temperaturaInicial ?? v.temperaturaFinal, humedad: v.humedadInicial ?? v.humedadFinal, procedencia: v.procedencia };
}

export const tieneVariables = (c: ContenidoInformeFisico): boolean => variablesPropuestas(c).temperatura !== null || variablesPropuestas(c).humedad !== null;
export const tieneEnsayos = (c: ContenidoInformeFisico): boolean => c.ensayos.pesaje.length > 0 || c.ensayos.excentricidad.length > 0;

export type Medicion = 'despues' | 'antes';

export const tieneAntes = (c: ContenidoInformeFisico): boolean => c.ensayos.pesaje.some((p) => (p.indicacionAntes ?? null) !== null);

const GRAMOS: Record<string, number> = { mg: 0.001, g: 1, kg: 1000, t: 1_000_000 };

/**
 * Lecturas a poner en Ensayos: la fila elegida del pesaje («Después» o «Antes») y la excentricidad. Si la hoja está en una unidad distinta a la del equipo
 * (p. ej. g y el equipo en kg) se convierten y `conversion` lo dice, para que el técnico lo revise.
 */
export function ensayosPropuestos(c: ContenidoInformeFisico, medicion: Medicion, unidadEquipo: string) {
  const origen = (c.ensayos.unidad ?? '').trim().toLowerCase();
  const destino = unidadEquipo.trim().toLowerCase();
  const factor = origen && origen !== destino && GRAMOS[origen] && GRAMOS[destino] ? GRAMOS[origen] / GRAMOS[destino] : 1;
  const valor = (v: number | null | undefined): number | null => (v === null || v === undefined ? null : Number((v * factor).toFixed(6)));
  return {
    pesaje: c.ensayos.pesaje.map((p) => ({ carga: valor(p.carga), indicacion: valor(medicion === 'antes' ? p.indicacionAntes : p.indicacion) })),
    excentricidad: c.ensayos.excentricidad.map((g) => ({ carga: valor(g.carga), lecturas: g.lecturas.map(valor) })),
    conversion: factor === 1 ? null : `La hoja está en ${origen} y el equipo en ${destino}: los valores se convirtieron.`,
  };
}

// ── Modo demo ──────────────────────────────────────────────────────────────────────────────
const LECTURA_DEMO: LecturaInformeFisico = {
  idLectura: 1,
  leidoEn: null,
  hojas: 1,
  vigente: true,
  contenido: {
    legibilidad: 'BUENA',
    variables: { temperaturaInicial: 21.5, temperaturaFinal: 22.4, humedadInicial: 58, humedadFinal: 55, procedencia: 'N.I' },
    ensayos: {
      patron: 'Juego M1 · PA-A v3',
      formaPlato: 'rectangular',
      unidad: 'kg',
      pesaje: [
        { carga: 375, indicacionAntes: 374.5, indicacion: 375 },
        { carga: 750, indicacionAntes: 749, indicacion: 750.5 },
        { carga: 1500, indicacionAntes: 1498.5, indicacion: 1500.5 },
        { carga: 3000, indicacionAntes: 2997, indicacion: 3001 },
      ],
      excentricidad: [{ carga: 1000, lecturas: [1000, 1000.5, 999.5, 1000, null] }],
    },
    observaciones: null,
    avisos: ['Excentricidad · Esquina 5: casilla poco legible.'],
  },
};
const mock = { lectura: null as LecturaInformeFisico | null };
