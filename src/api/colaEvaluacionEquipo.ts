import { entorno } from '@/config/entorno';
import { INTENTOS_MAXIMOS, clasificarFallo } from '@/utilidades/demoras';
import { posicionReciente } from '@/utilidades/posicionActual';
import { sistemaArchivos } from './archivosLocales';
import { validarSesion } from './autenticacion';
import { ErrorApi } from './cliente';
import {
  capturarFotoEvaluacion,
  finalizarEquipoEvaluacion,
  guardarCabeceraEvaluacion,
  guardarEnsayosEvaluacion,
  guardarCopiaPdfEvaluacion,
  guardarEspecificacionesEvaluacion,
  guardarVariablesEvaluacion,
  type GuardarCabeceraEvaluacion,
  type GuardarEnsayosEvaluacion,
  type GuardarEspecificacionesEvaluacion,
  type GuardarVariablesEvaluacion,
} from './evaluacionEquipo';
import type { Ubicacion } from './ruta';

/**
 * M18 — Trabajo por equipo de una evaluación guardado en el teléfono cuando no hay señal: variables ambientales, ensayos y calibración, cabecera del informe,
 * fotos del registro fotográfico y el cierre provisional del equipo (genera el Informe de Evaluación). Misma idea que `colaTrabajo.ts` (HU-18).
 *
 *  - Un pendiente por «documento» (tipo + técnico + evaluación + equipo): guardar de nuevo REEMPLAZA al anterior. Las fotos se reemplazan por código; las
 *    «adicionales» se acumulan.
 *  - Orden de envío por equipo: variables → especificaciones (Cap. máx, d y e) → ensayos → cabecera → fotos → cierre. Las variables, ensayos, cabecera y fotos las envía el paso «evaluacionEquipos» del sincronizador
 *    (después de iniciar la evaluación); los cierres, en su propio paso, justo antes de finalizar la evaluación.
 *  - Una acción que el servidor rechaza por una regla de negocio se descarta y se avisa; el 5xx se reintenta hasta 10 veces; sin señal se corta y se conserva.
 *  - Se guarda en UN archivo por técnico en la carpeta de documentos (`cola-evaluacion-equipo-{idUsuario}.json`); las fotos se copian a `evaluacion-fotos-pendientes`.
 *    Sin el módulo de archivos (app instalada anterior) no se guarda nada y se mantiene el aviso «exige conexión».
 */

export type TipoEvaluacionEquipo = 'variables' | 'especificaciones' | 'ensayos' | 'cabecera' | 'foto' | 'cierre';
const ORDEN: Record<TipoEvaluacionEquipo, number> = { variables: 0, especificaciones: 1, ensayos: 2, cabecera: 3, foto: 4, cierre: 5 };
const NOMBRE: Record<TipoEvaluacionEquipo, string> = {
  variables: 'las variables ambientales',
  especificaciones: 'el ajuste de capacidad, d y e',
  ensayos: 'los ensayos',
  cabecera: 'la cabecera del informe',
  foto: 'una foto',
  cierre: 'el cierre del equipo',
};
const MAX_BYTES = 60 * 1024;
const CARPETA = 'evaluacion-fotos-pendientes';

export interface PendienteEvaluacionEquipo {
  idLocal: string;
  idUsuario: number;
  idEvaluacion: number;
  idEquipo: number;
  /** "EV-0001-2026", para los avisos. */
  numeroEvaluacion: string;
  /** "TW-0101 · Balanza", para los avisos. */
  equipo: string;
  tipo: TipoEvaluacionEquipo;
  cuerpo: GuardarVariablesEvaluacion | GuardarEspecificacionesEvaluacion | GuardarEnsayosEvaluacion | GuardarCabeceraEvaluacion | Record<string, never>;
  /** Solo en las fotos. */
  codigoFoto?: string;
  nombreFoto?: string;
  archivo?: string | null;
  /** ISO 8601, UTC: la hora en que el técnico guardó. */
  capturadoEn: string;
  ubicacion: Ubicacion | null;
  intentos: number;
}

export interface DatosEquipoEvaluacion {
  idUsuario: number;
  idEvaluacion: number;
  idEquipo: number;
  numeroEvaluacion: string;
  equipo: string;
}

export interface ResumenEvaluacionEquipo {
  enviadas: number;
  avisos: string[];
  listos: string[];
  pendientes: number;
  sinConexion: boolean;
}

const memoria = new Map<number, PendienteEvaluacionEquipo[]>();
let colaEscritura: Promise<void> = Promise.resolve();
let totalEnviadas = 0;
const escuchas = new Set<() => void>();

export function puedeGuardarEvaluacionSinConexion(): boolean {
  return !entorno.usarMock && sistemaArchivos() !== null;
}

function avisarCambio() {
  escuchas.forEach((f) => f());
}

/** Se llama cuando cambia la cola (se guarda, se envía o se descarta algo). */
export function suscribirColaEvaluacionEquipo(f: () => void): () => void {
  escuchas.add(f);
  return () => {
    escuchas.delete(f);
  };
}

/** Cuántos registros se enviaron desde que abrió la app: las pantallas lo suman a su clave de consulta para releer del servidor. */
export function enviadasEvaluacionEquipoDesdeApertura(): number {
  return totalEnviadas;
}

function archivoDe(idUsuario: number) {
  const fs = sistemaArchivos();
  return fs && Number.isInteger(idUsuario) && idUsuario > 0 ? new fs.File(fs.Paths.document, `cola-evaluacion-equipo-${idUsuario}.json`) : null;
}

function valido(x: unknown): x is PendienteEvaluacionEquipo {
  if (!x || typeof x !== 'object') return false;
  const p = x as PendienteEvaluacionEquipo;
  return typeof p.idLocal === 'string' && /^[A-Za-z0-9]+$/.test(p.idLocal) && p.tipo in ORDEN && Number.isInteger(p.idEvaluacion) && Number.isInteger(p.idEquipo)
    && typeof p.capturadoEn === 'string' && !!p.cuerpo && typeof p.cuerpo === 'object';
}

async function cargar(idUsuario: number): Promise<PendienteEvaluacionEquipo[]> {
  const enMemoria = memoria.get(idUsuario);
  if (enMemoria) return enMemoria;
  let lista: PendienteEvaluacionEquipo[] = [];
  try {
    const a = archivoDe(idUsuario);
    if (a?.exists) {
      const crudo: unknown = JSON.parse(await a.text());
      if (Array.isArray(crudo)) lista = crudo.filter(valido).filter((p) => p.idUsuario === idUsuario);
    }
  } catch {
    lista = [];
  }
  memoria.set(idUsuario, lista);
  return lista;
}

function persistir(idUsuario: number): Promise<void> {
  const texto = JSON.stringify(memoria.get(idUsuario) ?? []);
  colaEscritura = colaEscritura.then(async () => {
    try {
      const a = archivoDe(idUsuario);
      if (!a) return;
      a.create({ overwrite: true, intermediates: true });
      await a.write(texto);
    } catch {
      // sin espacio o sin permiso: queda en memoria mientras la app esté abierta
    }
  });
  return colaEscritura;
}

let contador = 0;
const nuevoId = () => `${Date.now().toString(36)}${(contador++).toString(36)}`;

function borrarArchivo(uri: string | null | undefined) {
  if (!uri) return;
  try {
    const f = sistemaArchivos();
    if (!f) return;
    const a = new f.File(uri);
    if (a.exists) a.delete();
  } catch {
    // ya no estaba
  }
}

async function copiarAlTelefono(origen: string, nombre: string): Promise<string> {
  const f = sistemaArchivos();
  if (!f) throw new Error('sin módulo de archivos');
  const carpeta = new f.Directory(f.Paths.document, CARPETA);
  carpeta.create({ idempotent: true, intermediates: true });
  const destino = new f.File(carpeta, nombre);
  if (destino.exists) destino.delete();
  await new f.File(origen).copy(destino);
  return destino.uri;
}

const esAdicional = (codigo?: string) => codigo === 'adicional';
const mismoDocumento = (a: PendienteEvaluacionEquipo, b: Pick<PendienteEvaluacionEquipo, 'tipo' | 'idEvaluacion' | 'idEquipo' | 'codigoFoto'>) =>
  a.tipo === b.tipo && a.idEvaluacion === b.idEvaluacion && a.idEquipo === b.idEquipo && (a.tipo !== 'foto' || a.codigoFoto === b.codigoFoto);

// ── Consultas ──

/** Cuántos registros hay por enviar (sin los cierres, que van en su propio paso). */
export async function pendientesEvaluacionEquipo(idUsuario: number): Promise<number> {
  return (await cargar(idUsuario)).filter((p) => p.tipo !== 'cierre').length;
}

export async function pendientesCierresEvaluacion(idUsuario: number): Promise<number> {
  return (await cargar(idUsuario)).filter((p) => p.tipo === 'cierre').length;
}

export async function pendientesDeEquipoEvaluacion(idUsuario: number, idEvaluacion: number, idEquipo: number): Promise<PendienteEvaluacionEquipo[]> {
  return (await cargar(idUsuario)).filter((p) => p.idEvaluacion === idEvaluacion && p.idEquipo === idEquipo);
}

export async function pendientesDeEvaluacion(idUsuario: number, idEvaluacion: number): Promise<PendienteEvaluacionEquipo[]> {
  return (await cargar(idUsuario)).filter((p) => p.idEvaluacion === idEvaluacion);
}

// ── Encolar ──

async function encolar(
  d: DatosEquipoEvaluacion,
  tipo: TipoEvaluacionEquipo,
  cuerpo: PendienteEvaluacionEquipo['cuerpo'],
  capturadoEn: string,
  foto?: { codigo: string; nombre: string; archivoUri: string; ubicacion: Ubicacion | null },
): Promise<PendienteEvaluacionEquipo> {
  if (JSON.stringify(cuerpo).length > MAX_BYTES) throw new Error('Lo que intentas guardar es demasiado grande para el teléfono. Guárdalo con señal.');
  const lista = await cargar(d.idUsuario);
  const id = nuevoId();
  let archivo: string | null = null;
  if (foto) archivo = await copiarAlTelefono(foto.archivoUri, `${id}.jpg`);
  const nuevo: PendienteEvaluacionEquipo = {
    idLocal: id,
    idUsuario: d.idUsuario,
    idEvaluacion: d.idEvaluacion,
    idEquipo: d.idEquipo,
    numeroEvaluacion: d.numeroEvaluacion,
    equipo: d.equipo,
    tipo,
    cuerpo,
    codigoFoto: foto?.codigo,
    nombreFoto: foto?.nombre,
    archivo,
    capturadoEn,
    ubicacion: foto?.ubicacion ?? posicionReciente(30 * 60_000),
    intentos: 0,
  };
  const reemplazados = esAdicional(foto?.codigo) ? [] : lista.filter((p) => mismoDocumento(p, nuevo));
  reemplazados.forEach((p) => borrarArchivo(p.archivo));
  memoria.set(d.idUsuario, [...lista.filter((p) => !reemplazados.includes(p)), nuevo]);
  await persistir(d.idUsuario);
  avisarCambio();
  return nuevo;
}

async function quitar(p: PendienteEvaluacionEquipo) {
  const lista = await cargar(p.idUsuario);
  memoria.set(p.idUsuario, lista.filter((x) => x.idLocal !== p.idLocal));
  borrarArchivo(p.archivo);
  await persistir(p.idUsuario);
}

const sinSenal = (e: unknown) => e instanceof ErrorApi && e.estadoHttp === 0 && puedeGuardarEvaluacionSinConexion();

export type ResultadoGuardadoEvaluacion = { estado: 'enviado' } | { estado: 'en_telefono'; mensaje: string };
export const MENSAJE_EVALUACION_EN_TELEFONO = 'Guardado en el teléfono · por enviar. Se envía solo cuando vuelva la señal.';

/** Variables ambientales: se envían; sin señal quedan en el teléfono con la hora en que se tomaron. */
export async function guardarVariablesEvaluacionOEncolar(token: string, d: DatosEquipoEvaluacion, v: GuardarVariablesEvaluacion): Promise<ResultadoGuardadoEvaluacion> {
  const capturadoEn = new Date().toISOString();
  try {
    await guardarVariablesEvaluacion(token, d.idEvaluacion, d.idEquipo, v, capturadoEn);
    return { estado: 'enviado' };
  } catch (e) {
    if (!sinSenal(e)) throw e;
    await encolar(d, 'variables', v, capturadoEn);
    return { estado: 'en_telefono', mensaje: MENSAJE_EVALUACION_EN_TELEFONO };
  }
}

/** Ajuste de Cap. máx, d y e: se envía; sin señal queda en el teléfono (con la hora del cambio) y se envía antes que los ensayos. */
export async function guardarEspecificacionesEvaluacionOEncolar(token: string, d: DatosEquipoEvaluacion, g: GuardarEspecificacionesEvaluacion): Promise<ResultadoGuardadoEvaluacion> {
  const capturadoEn = new Date().toISOString();
  try {
    await guardarEspecificacionesEvaluacion(token, d.idEvaluacion, d.idEquipo, g, capturadoEn);
    return { estado: 'enviado' };
  } catch (e) {
    if (!sinSenal(e)) throw e;
    await encolar(d, 'especificaciones', g, capturadoEn);
    return { estado: 'en_telefono', mensaje: MENSAJE_EVALUACION_EN_TELEFONO };
  }
}

export async function guardarEnsayosEvaluacionOEncolar(token: string, d: DatosEquipoEvaluacion, g: GuardarEnsayosEvaluacion): Promise<ResultadoGuardadoEvaluacion> {
  try {
    await guardarEnsayosEvaluacion(token, d.idEvaluacion, d.idEquipo, g);
    return { estado: 'enviado' };
  } catch (e) {
    if (!sinSenal(e)) throw e;
    await encolar(d, 'ensayos', g, new Date().toISOString());
    return { estado: 'en_telefono', mensaje: MENSAJE_EVALUACION_EN_TELEFONO };
  }
}

export async function guardarCabeceraEvaluacionOEncolar(token: string, d: DatosEquipoEvaluacion, c: GuardarCabeceraEvaluacion): Promise<ResultadoGuardadoEvaluacion> {
  const capturadoEn = new Date().toISOString();
  try {
    await guardarCabeceraEvaluacion(token, d.idEvaluacion, d.idEquipo, c, capturadoEn);
    return { estado: 'enviado' };
  } catch (e) {
    if (!sinSenal(e)) throw e;
    await encolar(d, 'cabecera', c, capturadoEn);
    return { estado: 'en_telefono', mensaje: MENSAJE_EVALUACION_EN_TELEFONO };
  }
}

export type ResultadoFotoGuardada = { estado: 'enviada'; rechazada: boolean; motivo: string | null } | { estado: 'en_telefono'; mensaje: string };

/** Una foto del registro fotográfico: se sube; sin señal se copia al teléfono y se envía sola. */
export async function guardarFotoEvaluacionOEncolar(
  token: string,
  d: DatosEquipoEvaluacion,
  f: { codigo: string; nombre: string; archivoUri: string; ubicacion: Ubicacion | null },
): Promise<ResultadoFotoGuardada> {
  const capturadoEn = new Date().toISOString();
  try {
    const r = await capturarFotoEvaluacion(token, d.idEvaluacion, d.idEquipo, { codigo: f.codigo, archivoUri: f.archivoUri, ubicacion: f.ubicacion, capturadoEn });
    return { estado: 'enviada', rechazada: r.estado === 'rechazada', motivo: r.motivoRechazo };
  } catch (e) {
    if (!sinSenal(e)) throw e;
    await encolar(d, 'foto', {}, capturadoEn, f);
    return { estado: 'en_telefono', mensaje: 'Foto guardada en el teléfono · por enviar. Se sube sola cuando vuelva la señal.' };
  }
}

/** Cierre provisional del equipo (finalizar sin señal): se envía solo, después de lo demás, al volver la señal. */
export async function cerrarEquipoEvaluacionProvisional(d: DatosEquipoEvaluacion): Promise<ResultadoGuardadoEvaluacion> {
  if (!puedeGuardarEvaluacionSinConexion()) throw new ErrorApi('Sin conexión: esta versión de la app no puede guardar el cierre en el teléfono.', 0);
  await encolar(d, 'cierre', {}, new Date().toISOString());
  return {
    estado: 'en_telefono',
    mensaje: 'Cierre provisional guardado en el teléfono. Cuando vea señal se genera el Informe de Evaluación y te avisaremos.',
  };
}

// ── Envío ──

async function hayConexion(token: string): Promise<boolean> {
  try {
    await validarSesion(token);
    return true;
  } catch (e) {
    return !(e instanceof ErrorApi && e.estadoHttp === 0);
  }
}

let enCursoTrabajo: Promise<ResumenEvaluacionEquipo> | null = null;
let enCursoCierres: Promise<ResumenEvaluacionEquipo> | null = null;

/** Envía variables, ensayos, cabecera y fotos guardados. No se pisa a sí misma. */
export function sincronizarEvaluacionEquipo(token: string, idUsuario: number): Promise<ResumenEvaluacionEquipo> {
  if (!enCursoTrabajo) {
    enCursoTrabajo = ejecutar(token, idUsuario, false).finally(() => {
      enCursoTrabajo = null;
    });
  }
  return enCursoTrabajo;
}

/** Envía los cierres provisionales (generan el Informe de Evaluación). */
export function sincronizarCierresEvaluacion(token: string, idUsuario: number): Promise<ResumenEvaluacionEquipo> {
  if (!enCursoCierres) {
    enCursoCierres = ejecutar(token, idUsuario, true).finally(() => {
      enCursoCierres = null;
    });
  }
  return enCursoCierres;
}

async function enviar(token: string, p: PendienteEvaluacionEquipo): Promise<void> {
  const diferido = { capturadoEn: p.capturadoEn, intentos: p.intentos };
  switch (p.tipo) {
    case 'variables':
      return guardarVariablesEvaluacion(token, p.idEvaluacion, p.idEquipo, p.cuerpo as GuardarVariablesEvaluacion, p.capturadoEn, diferido);
    case 'especificaciones':
      return guardarEspecificacionesEvaluacion(token, p.idEvaluacion, p.idEquipo, p.cuerpo as GuardarEspecificacionesEvaluacion, p.capturadoEn, diferido);
    case 'ensayos':
      return guardarEnsayosEvaluacion(token, p.idEvaluacion, p.idEquipo, p.cuerpo as GuardarEnsayosEvaluacion, diferido);
    case 'cabecera':
      return guardarCabeceraEvaluacion(token, p.idEvaluacion, p.idEquipo, p.cuerpo as GuardarCabeceraEvaluacion, p.capturadoEn, diferido);
    case 'foto': {
      const r = await capturarFotoEvaluacion(token, p.idEvaluacion, p.idEquipo, { codigo: p.codigoFoto ?? 'adicional', archivoUri: p.archivo ?? '', ubicacion: p.ubicacion, capturadoEn: p.capturadoEn }, diferido);
      if (r.estado === 'rechazada') throw new ErrorApi(`${r.motivoRechazo ?? 'no se pudo validar'}. Repítela desde el Registro fotográfico.`, 400, 1);
      return;
    }
    case 'cierre':
      await finalizarEquipoEvaluacion(token, p.idEvaluacion, p.idEquipo, diferido);
      void guardarCopiaPdfEvaluacion(token, p.idEvaluacion, p.idEquipo); // copia del informe para verlo sin señal
  }
}

function archivoExiste(uri: string | null | undefined): boolean {
  if (!uri) return false;
  try {
    const f = sistemaArchivos();
    return !!f && new f.File(uri).exists;
  } catch {
    return false;
  }
}

async function ejecutar(token: string, idUsuario: number, cierres: boolean): Promise<ResumenEvaluacionEquipo> {
  const resumen: ResumenEvaluacionEquipo = { enviadas: 0, avisos: [], listos: [], pendientes: 0, sinConexion: false };
  const lista = [...(await cargar(idUsuario))]
    .filter((p) => (p.tipo === 'cierre') === cierres)
    .sort((a, b) => a.idEvaluacion - b.idEvaluacion || a.idEquipo - b.idEquipo || ORDEN[a.tipo] - ORDEN[b.tipo] || a.capturadoEn.localeCompare(b.capturadoEn));
  if (entorno.usarMock) return { ...resumen, pendientes: lista.length };

  for (const p of lista) {
    const que = `${NOMBRE[p.tipo]}${p.nombreFoto ? ` (${p.nombreFoto})` : ''} de ${p.equipo} (${p.numeroEvaluacion})`;
    if (p.tipo === 'foto' && !archivoExiste(p.archivo)) {
      await quitar(p);
      resumen.avisos.push(`No se encontró en el teléfono la foto de ${p.equipo} (${p.numeroEvaluacion}). Vuelve a tomarla.`);
      continue;
    }
    try {
      await enviar(token, p);
      await quitar(p);
      resumen.enviadas++;
      totalEnviadas++;
      if (p.tipo === 'cierre') resumen.listos.push(`El Informe de Evaluación de ${p.equipo} (${p.numeroEvaluacion}) ya se generó.`);
    } catch (e) {
      const destino = e instanceof ErrorApi ? clasificarFallo(e.estadoHttp, e.idTipoMensaje) : 'reintentar';
      if (destino === 'sesion') break;
      if (destino === 'rechazada') {
        await quitar(p);
        resumen.avisos.push(`No se pudo enviar ${que}: ${e instanceof Error ? e.message : 'el servidor lo rechazó.'}`);
        continue;
      }
      if (destino === 'sin_conexion' && !(await hayConexion(token))) {
        resumen.sinConexion = true;
        break;
      }
      const actualizada = { ...p, intentos: p.intentos + 1 };
      if (actualizada.intentos >= INTENTOS_MAXIMOS) {
        await quitar(p);
        resumen.avisos.push(`No se pudo enviar ${que} tras varios intentos. Vuelve a hacerlo desde la evaluación.`);
      } else {
        memoria.set(idUsuario, (await cargar(idUsuario)).map((x) => (x.idLocal === p.idLocal ? actualizada : x)));
        await persistir(idUsuario);
      }
    }
  }

  resumen.pendientes = cierres ? await pendientesCierresEvaluacion(idUsuario) : await pendientesEvaluacionEquipo(idUsuario);
  avisarCambio();
  return resumen;
}
