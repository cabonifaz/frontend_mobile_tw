import { entorno } from '@/config/entorno';
import { agregarArchivo } from './archivosLocales';
import { solicitar, type EnvioDiferido } from './cliente';
import { mockEvaluacionEquipo } from './mock';
import { conRespaldo, type ConRespaldo } from './respaldo';
import type { Ubicacion } from './ruta';

/**
 * M18 — Trabajo por equipo de una evaluación (Informe de Evaluación). Todo el contrato con el servidor de esta pantalla vive AQUÍ (tipos, rutas y mapeos): si el
 * back cambia un nombre de campo, se ajusta en este archivo.
 *   GET  api/movil/evaluaciones/{idEvaluacion}/equipos/{idEquipo}/trabajo              → etapas, variables, ensayos, cabecera, fotos e informe del equipo
 *   PUT  …/variables-ambientales | …/ensayos | …/cabecera                               → guardan (el móvil nunca envía E ni EMP: los calcula el servidor)
 *   POST …/evidencias/{codigo} (multipart)                                                       → una foto del registro fotográfico (la del informe no existe en la evaluación)
 *   POST …/finalizar-equipo                                                             → Hard Stop + genera el Informe de Evaluación del equipo
 * Sin señal: lecturas con respaldo (`evaluacion.trabajo.{idEvaluacion}.{idEquipo}`) y escrituras en la cola `api/colaEvaluacionEquipo.ts`.
 */

export type CodigoEtapaEvaluacion = 'variables' | 'fotos' | 'ensayos' | 'cabecera';
export type EstadoEtapaEvaluacion = 'pendiente' | 'conforme' | 'bloqueado';

export interface EtapaEvaluacion {
  codigo: CodigoEtapaEvaluacion;
  nombre: string;
  estado: EstadoEtapaEvaluacion;
  detalle: string | null;
}

export interface EquipoEvaluacionTrabajo {
  idEquipo: number;
  codigoTw: string | null;
  codigoCliente: string | null;
  nombre: string | null;
  marca: string | null;
  modelo: string | null;
  numSerie: string | null;
  /** Capacidad máxima, d y e en la unidad del equipo (sirven para sugerir cargas y limitar decimales). */
  capacidadMax: number | null;
  d: number | null;
  e: number | null;
}

export interface VariablesEvaluacion {
  temperatura: number;
  humedad: number;
  procedencia: string;
}

export interface FilaPesajeEvaluacion {
  carga: number;
  indicacion: number | null;
  /** Calculados por el servidor al guardar. */
  error?: number | null;
  emp?: number | null;
  resultado?: 'conforme' | 'no_conforme' | null;
}

export interface GrupoExcentricidadEvaluacion {
  carga: number;
  lecturas: (number | null)[];
}

export interface EnsayosEvaluacion {
  pesaje: FilaPesajeEvaluacion[];
  excentricidad: GrupoExcentricidadEvaluacion[];
  formaPlato: string | null;
  critico: boolean;
  motivoCritico: string | null;
}

/** Estado de un componente: B bueno · R regular · M malo · NA no aplica. */
export type EstadoComponente = 'B' | 'R' | 'M' | 'NA';

export const COMPONENTES_INDICADOR = [
  ['carcaza', 'Carcaza'],
  ['teclado', 'Teclado'],
  ['conectores', 'Conectores'],
  ['cables', 'Cables'],
  ['bateria', 'Batería'],
  ['cablePoder', 'Cable de poder'],
  ['adaptador', 'Adaptador'],
  ['baseParante', 'Base parante'],
  ['baseIndicador', 'Base indicador'],
] as const;

export const COMPONENTES_PLATAFORMA = [
  ['estructura', 'Estructura'],
  ['cubierta', 'Cubierta'],
  ['montMec', 'Mont. mec.'],
  ['patas', 'Patas'],
  ['pernosFij', 'Pernos de fij.'],
  ['cajaSumat', 'Caja sumat.'],
  ['tarjetaSumat', 'Tarjeta sumat.'],
] as const;

export type ClaveIndicador = (typeof COMPONENTES_INDICADOR)[number][0];
export type ClavePlataforma = (typeof COMPONENTES_PLATAFORMA)[number][0];

export interface CondicionesEvaluacion {
  cie: string | null;
  /** "yyyy-MM-dd". */
  fechaEvaluacion: string | null;
  fuente: boolean | null;
  enciende: boolean | null;
  pesa: boolean | null;
  detalleCondicion: string | null;
}

export interface CeldaEvaluacion {
  celda: string;
  senalEnVacio: string;
  balanceo: string;
  aislamiento: string;
}

export interface CabeceraEvaluacion {
  condiciones: CondicionesEvaluacion;
  estadoComponentes: {
    indicador: Partial<Record<ClaveIndicador, EstadoComponente>>;
    plataforma: Partial<Record<ClavePlataforma, EstadoComponente>>;
  };
  celdas: CeldaEvaluacion[];
  tiempoEjecucionMin: number | null;
  detalleResultado: string | null;
  /** Visible en el presupuesto. */
  resumenResultado: string | null;
  recomendaciones: string | null;
}

export interface FotoEvaluacion {
  codigo: string;
  nombre: string;
  descripcion: string;
  obligatoria: boolean;
  estado: 'pendiente' | 'aprobada' | 'rechazada' | 'forzada' | 'omitida' | string;
  idEvidencia: number | null;
  capturadaEn: string | null;
  motivoRechazo?: string | null;
}

export interface FotosEvaluacion {
  evidencias: FotoEvaluacion[];
  /** Fotos extra, sin tope y sin ser obligatorias. */
  adicionales: number;
}

export interface InformeEvaluacion {
  generado: boolean;
  numero: string | null;
  generadoEn: string | null;
}

export interface TrabajoEvaluacionEquipo {
  evaluacion: { idEvaluacion: number; numeroEvaluacion: string; estado: string };
  equipo: EquipoEvaluacionTrabajo;
  etapas: EtapaEvaluacion[];
  variables: VariablesEvaluacion | null;
  ensayos: EnsayosEvaluacion | null;
  cabecera: CabeceraEvaluacion | null;
  fotos: FotosEvaluacion | null;
  informe: InformeEvaluacion | null;
}

// ── Cuerpos que se envían (los mismos que se guardan en la cola) ──
export interface GuardarVariablesEvaluacion {
  temperatura: number;
  humedad: number;
  procedencia: string;
}

export interface GuardarEnsayosEvaluacion {
  pesaje: { carga: number; indicacion: number | null }[];
  excentricidad: { carga: number; lecturas: (number | null)[] }[];
  forma?: string;
  finalizar?: boolean;
  motivoErrorCritico?: string;
}

export type GuardarCabeceraEvaluacion = CabeceraEvaluacion;

export interface ResultadoFinalizarEquipo {
  generado: boolean;
  numero: string | null;
}

export interface CapturaFotoEvaluacion {
  codigo: string;
  archivoUri: string;
  ubicacion?: Ubicacion | null;
  /** ISO 8601, UTC: la hora en que se tomó. */
  capturadoEn: string;
}

export interface ResultadoFotoEvaluacion {
  idEvidencia: number;
  estado: string;
  motivoRechazo: string | null;
}

const base = (idEvaluacion: number, idEquipo: number) =>
  `/api/movil/evaluaciones/${encodeURIComponent(String(idEvaluacion))}/equipos/${encodeURIComponent(String(idEquipo))}`;

export const claveRespaldoTrabajoEvaluacion = (idEvaluacion: number, idEquipo: number) => `evaluacion.trabajo.${idEvaluacion}.${idEquipo}`;

/** El servidor entrega el registro fotográfico como `{ tomas[], adicionales[] }`; la app lo maneja como `{ evidencias[], adicionales:número }`. */
interface FotosServidor {
  tomas?: { codigo: string; nombre: string; obligatoria: boolean; estado: string; idFoto: number | null; capturadaEn: string | null; comentario?: string | null }[];
  adicionales?: unknown[] | number;
}

function normalizarTrabajo(t: TrabajoEvaluacionEquipo): TrabajoEvaluacionEquipo {
  const f = t.fotos as unknown as FotosServidor | null;
  if (!f || !f.tomas) return t;
  return {
    ...t,
    fotos: {
      evidencias: f.tomas.map((x) => ({
        codigo: x.codigo,
        nombre: x.nombre,
        descripcion: '',
        obligatoria: x.obligatoria,
        estado: x.estado === 'completa' ? 'aprobada' : 'pendiente',
        idEvidencia: x.idFoto,
        capturadaEn: x.capturadaEn,
      })),
      adicionales: Array.isArray(f.adicionales) ? f.adicionales.length : (f.adicionales ?? 0),
    },
  };
}

export async function obtenerTrabajoEvaluacion(token: string, idEvaluacion: number, idEquipo: number): Promise<TrabajoEvaluacionEquipo> {
  if (entorno.usarMock) return mockEvaluacionEquipo.obtener(idEvaluacion, idEquipo);
  return normalizarTrabajo((await solicitar<TrabajoEvaluacionEquipo>(`${base(idEvaluacion, idEquipo)}/trabajo`, { token })).datos!);
}

/** Sin señal devuelve lo último descargado. */
export async function obtenerTrabajoEvaluacionConRespaldo(token: string, idUsuario: number, idEvaluacion: number, idEquipo: number): Promise<ConRespaldo<TrabajoEvaluacionEquipo>> {
  if (entorno.usarMock) return { datos: await mockEvaluacionEquipo.obtener(idEvaluacion, idEquipo), sinConexion: false, guardadoEn: new Date() };
  return conRespaldo(idUsuario, claveRespaldoTrabajoEvaluacion(idEvaluacion, idEquipo), () => obtenerTrabajoEvaluacion(token, idEvaluacion, idEquipo));
}

export async function guardarVariablesEvaluacion(token: string, idEvaluacion: number, idEquipo: number, v: GuardarVariablesEvaluacion, capturadoEn: string, diferido?: EnvioDiferido): Promise<void> {
  if (entorno.usarMock) return mockEvaluacionEquipo.guardarVariables(idEvaluacion, idEquipo, v);
  await solicitar<unknown>(`${base(idEvaluacion, idEquipo)}/variables-ambientales`, { token, metodo: 'PUT', cuerpo: { ...v, capturadoEn }, diferido });
}

export async function guardarEnsayosEvaluacion(token: string, idEvaluacion: number, idEquipo: number, g: GuardarEnsayosEvaluacion, diferido?: EnvioDiferido): Promise<void> {
  if (entorno.usarMock) return mockEvaluacionEquipo.guardarEnsayos(idEvaluacion, idEquipo, g);
  await solicitar<unknown>(`${base(idEvaluacion, idEquipo)}/ensayos`, { token, metodo: 'PUT', cuerpo: g, diferido });
}

export async function guardarCabeceraEvaluacion(token: string, idEvaluacion: number, idEquipo: number, c: GuardarCabeceraEvaluacion, capturadoEn: string, diferido?: EnvioDiferido): Promise<void> {
  if (entorno.usarMock) return mockEvaluacionEquipo.guardarCabecera(idEvaluacion, idEquipo, c);
  await solicitar<unknown>(`${base(idEvaluacion, idEquipo)}/cabecera`, { token, metodo: 'PUT', cuerpo: { ...c, capturadoEn }, diferido });
}

/** Sube una foto del registro fotográfico. */
export async function capturarFotoEvaluacion(token: string, idEvaluacion: number, idEquipo: number, c: CapturaFotoEvaluacion, diferido?: EnvioDiferido): Promise<ResultadoFotoEvaluacion> {
  if (entorno.usarMock) return mockEvaluacionEquipo.capturarFoto(idEvaluacion, idEquipo, c);
  const form = new FormData();
  form.append('capturadoEn', c.capturadoEn);
  if (c.ubicacion) {
    form.append('latitud', c.ubicacion.latitud.toFixed(7));
    form.append('longitud', c.ubicacion.longitud.toFixed(7));
    form.append('precisionMetros', c.ubicacion.precisionMetros.toFixed(1));
  }
  await agregarArchivo(form, 'archivo', c.archivoUri, `${c.codigo}.jpg`, 'image/jpeg');
  const r = await solicitar<ResultadoFotoEvaluacion>(`${base(idEvaluacion, idEquipo)}/evidencias/${encodeURIComponent(c.codigo)}`, { token, metodo: 'POST', cuerpo: form, timeoutMs: 90_000, diferido });
  return r.datos ?? { idEvidencia: 0, estado: 'aprobada', motivoRechazo: null };
}

/** Hard Stop del equipo: el servidor valida las 4 etapas y genera el Informe de Evaluación. Si falta algo responde con la lista de pendientes (ErrorApi). */
export async function finalizarEquipoEvaluacion(token: string, idEvaluacion: number, idEquipo: number, diferido?: EnvioDiferido): Promise<ResultadoFinalizarEquipo> {
  if (entorno.usarMock) return mockEvaluacionEquipo.finalizar(idEvaluacion, idEquipo);
  const r = await solicitar<ResultadoFinalizarEquipo>(`${base(idEvaluacion, idEquipo)}/finalizar-equipo`, { token, metodo: 'POST', cuerpo: {}, diferido });
  return r.datos ?? { generado: true, numero: null };
}
