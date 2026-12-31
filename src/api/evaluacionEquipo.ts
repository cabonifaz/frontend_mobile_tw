import { entorno } from '@/config/entorno';
import { agregarArchivo, sistemaArchivos } from './archivosLocales';
import { solicitar, type EnvioDiferido } from './cliente';
import { mockEvaluacionEquipo } from './mock';
import { abrirPdf } from './procedimientos';
import { conRespaldo, type ConRespaldo } from './respaldo';
import type { Ubicacion } from './ruta';

/**
 * M18 — Trabajo por equipo de una evaluación (Informe de Evaluación). Todo el contrato con el servidor de esta pantalla vive AQUÍ (tipos, rutas y mapeos): si el
 * back cambia un nombre de campo, se ajusta en este archivo.
 *   GET  api/movil/evaluaciones/{idEvaluacion}/equipos/{idEquipo}/trabajo              → etapas, variables, ensayos, cabecera, fotos e informe del equipo
 *   PUT  …/especificaciones                                                             → el técnico ajusta Cap. máx, d y e SOLO en esta evaluación (motivo obligatorio; avisa a Jefatura)
 *   PUT  …/variables-ambientales | …/ensayos | …/cabecera                               → guardan (el móvil nunca envía E ni EMP: los calcula el servidor)
 *   POST …/evidencias/{codigo} (multipart)                                                       → una foto del registro fotográfico (la del informe no existe en la evaluación)
 *   GET  …/informe-pdf                                                                  → el Informe de Evaluación del equipo en PDF (solo con el informe generado; se guarda una copia en el teléfono)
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
  /** Clase de exactitud (I, II, III, IIII). */
  clase?: string | null;
  /** Capacidad máxima, d y e en la unidad del equipo (sirven para sugerir cargas y limitar decimales). */
  capacidadMax: number | null;
  d: number | null;
  e: number | null;
  /** Los del equipo ANTES del ajuste del técnico en esta evaluación (null = nunca se ajustaron). Capacidad, d y e de arriba ya son los vigentes. */
  especificacionesOriginales?: EspecificacionesEvaluacion | null;
  /** Quién ajustó Cap. máx, d y e, cuándo y por qué (null = sin ajuste). */
  ajuste?: AjusteEspecificacionesEvaluacion | null;
}

export interface EspecificacionesEvaluacion {
  capacidadMax: number | null;
  d: number | null;
  e: number | null;
}

export interface AjusteEspecificacionesEvaluacion {
  motivo: string | null;
  por: string | null;
  /** Hora de Lima sin zona. */
  en: string | null;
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
  /** Ya no se pide: solo viene en informes anteriores al cambio. */
  motivoCritico: string | null;
  /** El técnico cambió Cap. máx, d o e después de guardar los ensayos: hay que volver a guardarlos para recalcular el error y el EMP. */
  porRecalcular?: boolean;
  /** Una línea por lectura fuera del EMP, armada por el servidor con las lecturas guardadas (el técnico no escribe motivo). */
  observaciones?: string[];
  resultadoGlobal?: 'dentro' | 'fuera' | null;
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
  /** Tipo de equipo del formato (laboratorio, sobremesa, unicelda, plataforma, camiones, determinadora, otros): lo que se envía; el servidor lo devuelve en `TrabajoEvaluacionEquipo.tipoEquipo`. */
  tipoEquipo?: string | null;
  /** Camiones: cuántas celdas de carga tiene (1 a 12). */
  cantidadCeldas?: number | null;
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
  /** Tipo de equipo guardado (null = aún no se eligió); `tipoEquipoSugerido` sale de la clasificación del equipo. Mismo catálogo que Detalle Serv. de una OS. */
  tipoEquipo?: string | null;
  tipoEquipoSugerido?: string | null;
  cantidadCeldas?: number | null;
}

// ── Cuerpos que se envían (los mismos que se guardan en la cola) ──
export interface GuardarVariablesEvaluacion {
  temperatura: number;
  humedad: number;
  procedencia: string;
}

/** Ajuste de Cap. máx, d y e (kg). El motivo es obligatorio (3 a 200) cuando los valores difieren de los del equipo. */
export interface GuardarEspecificacionesEvaluacion {
  capMax: number;
  d: number;
  e: number;
  motivo?: string;
}

export const MAX_MOTIVO_ESPECIFICACIONES = 200;
export const MIN_MOTIVO_ESPECIFICACIONES = 3;

export interface GuardarEnsayosEvaluacion {
  pesaje: { carga: number; indicacion: number | null }[];
  excentricidad: { carga: number; lecturas: (number | null)[] }[];
  forma?: string;
  finalizar?: boolean;
  /** Obsoleto: el servidor ya no lo pide. Colas viejas del teléfono pueden traerlo; no se envía. */
  motivoErrorCritico?: string;
  /** Posiciones de excentricidad cuando las define el tipo de equipo (una por celda de carga). */
  posiciones?: number;
  tipoEquipo?: string;
  cantidadCeldas?: number;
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

/** El técnico ajusta Cap. máx, d y e SOLO para esta evaluación (no cambia la ficha del equipo); el servidor avisa a Jefatura de Servicio Técnico. */
export async function guardarEspecificacionesEvaluacion(token: string, idEvaluacion: number, idEquipo: number, g: GuardarEspecificacionesEvaluacion, capturadoEn: string, diferido?: EnvioDiferido): Promise<void> {
  if (entorno.usarMock) return mockEvaluacionEquipo.guardarEspecificaciones(idEvaluacion, idEquipo, g);
  await solicitar<unknown>(`${base(idEvaluacion, idEquipo)}/especificaciones`, { token, metodo: 'PUT', cuerpo: { ...g, capturadoEn }, diferido });
}

export async function guardarEnsayosEvaluacion(token: string, idEvaluacion: number, idEquipo: number, g: GuardarEnsayosEvaluacion, diferido?: EnvioDiferido): Promise<void> {
  if (entorno.usarMock) return mockEvaluacionEquipo.guardarEnsayos(idEvaluacion, idEquipo, g);
  const { motivoErrorCritico: _obsoleto, ...cuerpo } = g;
  void _obsoleto;
  await solicitar<unknown>(`${base(idEvaluacion, idEquipo)}/ensayos`, { token, metodo: 'PUT', cuerpo, diferido });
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

// ── PDF del Informe de Evaluación: copia local para verlo también sin señal ──
const CARPETA_PDF = 'informes-evaluacion';
const nombrePdf = (idEvaluacion: number, idEquipo: number) => `informe-evaluacion-${idEvaluacion}-${idEquipo}.pdf`;

function archivoPdf(idEvaluacion: number, idEquipo: number) {
  const f = sistemaArchivos();
  if (!f) return null;
  const dir = new f.Directory(f.Paths.document, CARPETA_PDF);
  return { f, dir, archivo: new f.File(dir, nombrePdf(idEvaluacion, idEquipo)) };
}

/** Ruta de la copia del PDF guardada en el teléfono, o null si no hay. */
export function rutaPdfEvaluacionLocal(idEvaluacion: number, idEquipo: number): string | null {
  try {
    const a = archivoPdf(idEvaluacion, idEquipo);
    return a && a.archivo.exists && a.archivo.size > 0 ? a.archivo.uri : null;
  } catch {
    return null;
  }
}

/** Pregunta al servidor por qué falló la descarga para decirlo con claridad (sin señal, informe no generado, error del servidor…). */
async function motivoFalloPdf(token: string, idEvaluacion: number, idEquipo: number): Promise<string> {
  try {
    const r = await fetch(`${entorno.apiUrl}${base(idEvaluacion, idEquipo)}/informe-pdf`, { headers: { Authorization: `Bearer ${token}` } });
    if (r.ok) return 'No se pudo guardar el informe en el teléfono. Inténtalo de nuevo.';
    let detalle = '';
    try {
      const j = (await r.json()) as { mensaje?: string };
      detalle = j.mensaje?.trim() ?? '';
    } catch {
      // la respuesta no era JSON
    }
    if (r.status === 404 && !detalle) return 'El servidor aún no tiene el informe en PDF (error 404): falta actualizar el servidor.';
    return `El servidor respondió ${r.status}${detalle ? `: ${detalle}` : '.'}`;
  } catch {
    return `Sin conexión con el servidor. Verifica tu señal e inténtalo de nuevo.`;
  }
}

/** Descarga el PDF del informe (el equipo debe tener el informe generado) y lo deja guardado en el teléfono. Devuelve su ruta. */
export async function descargarPdfEvaluacion(token: string, idEvaluacion: number, idEquipo: number): Promise<string> {
  if (entorno.usarMock) return mockEvaluacionEquipo.informePdf();
  const a = archivoPdf(idEvaluacion, idEquipo);
  if (!a) throw new Error('Esta versión de la app no puede guardar archivos. Instala la última.');
  a.dir.create({ idempotent: true, intermediates: true });
  try {
    await a.f.File.downloadFileAsync(`${entorno.apiUrl}${base(idEvaluacion, idEquipo)}/informe-pdf`, a.archivo, { headers: { Authorization: `Bearer ${token}` }, idempotent: true });
  } catch {
    throw new Error(await motivoFalloPdf(token, idEvaluacion, idEquipo));
  }
  if (!a.archivo.exists || a.archivo.size === 0) {
    try {
      a.archivo.delete();
    } catch {
      // nada que borrar
    }
    throw new Error('No se pudo descargar el informe en PDF. Inténtalo de nuevo.');
  }
  return a.archivo.uri;
}

/** La ruta del PDF para abrirlo: la copia del teléfono si ya está (un informe generado no cambia); si no, se descarga. Sin copia y sin señal avisa con claridad. */
export async function obtenerPdfEvaluacion(token: string, idEvaluacion: number, idEquipo: number): Promise<string> {
  const local = rutaPdfEvaluacionLocal(idEvaluacion, idEquipo);
  if (local) return local;
  try {
    return await descargarPdfEvaluacion(token, idEvaluacion, idEquipo);
  } catch (e) {
    throw new Error(e instanceof Error && e.message ? e.message : 'No se pudo abrir el informe: no hay copia en el teléfono y no se pudo descargar.');
  }
}

/** Guarda la copia del PDF sin molestar: si falla, el informe se descargará al abrirlo. */
export async function guardarCopiaPdfEvaluacion(token: string, idEvaluacion: number, idEquipo: number): Promise<void> {
  if (entorno.usarMock || rutaPdfEvaluacionLocal(idEvaluacion, idEquipo)) return;
  try {
    await descargarPdfEvaluacion(token, idEvaluacion, idEquipo);
  } catch {
    // se reintenta en la próxima descarga o al abrir el informe
  }
}

/** Borra las copias de las evaluaciones que ya no están en la lista del técnico (`vigentes` = "idEvaluacion-idEquipo"). */
export function limpiarPdfsEvaluacion(vigentes: ReadonlySet<string>): void {
  try {
    const f = sistemaArchivos();
    if (!f) return;
    const dir = new f.Directory(f.Paths.document, CARPETA_PDF);
    if (!dir.exists) return;
    for (const item of dir.list()) {
      const m = /^informe-evaluacion-(\d+)-(\d+)\.pdf$/.exec(item.name);
      if (m && !vigentes.has(`${m[1]}-${m[2]}`)) {
        try {
          item.delete();
        } catch {
          // se intentará la próxima vez
        }
      }
    }
  } catch {
    // la limpieza nunca debe romper la descarga
  }
}

/** Abre el PDF del Informe de Evaluación del equipo (copia del teléfono; si no hay, la descarga con señal). */
export async function abrirInformeEvaluacion(token: string, idEvaluacion: number, idEquipo: number): Promise<void> {
  await abrirPdf(await obtenerPdfEvaluacion(token, idEvaluacion, idEquipo));
}
