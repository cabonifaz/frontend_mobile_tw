import { entorno } from '@/config/entorno';
import { INTENTOS_MAXIMOS, clasificarFallo } from '@/utilidades/demoras';
import { sistemaArchivos } from './archivosLocales';
import { validarSesion } from './autenticacion';
import { ErrorApi } from './cliente';
import { puedeGuardarTrabajoSinConexion, type ResultadoGuardado } from './colaTrabajo';
import { constanciaFormatoFisico, firmarConstancia, firmarResponsable, firmarResponsableFisico, obtenerFirmas, type NuevaFirmaResponsable, type Trazos } from './firmas';
import { esClaveProvisional, idEquipoDeClaveProvisional } from '@/utilidades/clavesProvisionales';

/**
 * Contingencia sin señal — firmas de los informes y de la constancia guardadas en el teléfono.
 *
 * Sin señal el técnico sigue: el responsable (o el cliente) firma en el teléfono, se fotografía el formato físico o se marca «cliente ausente», y todo queda guardado
 * con la hora en que se hizo. Se envía solo al volver la conexión (el monitor de campo llama a `sincronizarFirmas`; no hay botón).
 *
 *  - Un pendiente por «documento»: tipo + OS + responsable (clave). Volver a firmar lo REEMPLAZA.
 *  - Orden de envío por OS: firmas de responsables → formato físico de responsables → firma de la constancia → formato físico de la constancia.
 *  - El servidor vuelve a validar todo (firmas iguales entre responsables, informes completos, plazo): si rechaza por una regla de negocio se descarta y se avisa.
 *    Los fallos del servidor (5xx) se reintentan hasta 10 veces.
 *  - Las fotos del formato físico se copian a la carpeta de documentos de la app (la caché la puede borrar el sistema).
 *  - Un archivo por técnico; sobrevive al cierre de sesión y solo se envía con el token del MISMO técnico. Si la app instalada no trae el módulo de archivos
 *    no se guarda nada y se mantiene el aviso «exige conexión».
 *  - Generar la constancia (cerrar el servicio) NO está aquí: sigue exigiendo conexión.
 */

export type TipoFirmaPendiente = 'responsable' | 'responsable_fisico' | 'constancia' | 'constancia_fisico';
const ORDEN: Record<TipoFirmaPendiente, number> = { responsable: 0, responsable_fisico: 1, constancia: 2, constancia_fisico: 3 };
const NOMBRE: Record<TipoFirmaPendiente, string> = {
  responsable: 'la firma del responsable',
  responsable_fisico: 'el formato físico del responsable',
  constancia: 'la firma de conformidad del cliente',
  constancia_fisico: 'el formato físico de la constancia',
};
const MAX_BYTES = 120 * 1024;
const CARPETA = 'firmas-pendientes';

export type CuerpoFirmaPendiente = { firma: NuevaFirmaResponsable } | { trazos: Trazos; nombre: string } | { fotoUri: string; nombre: string };

export interface FirmaPendiente {
  idLocal: string;
  idUsuario: number;
  idOs: number;
  numeroOs: string;
  tipo: TipoFirmaPendiente;
  /** Clave del responsable (informes); null en la constancia. */
  clave: string | null;
  cuerpo: CuerpoFirmaPendiente;
  /** ISO 8601, UTC: la hora en que se firmó o se tomó la foto. */
  capturadoEn: string;
  intentos: number;
}

export interface ResumenFirmas {
  enviadas: number;
  avisos: string[];
  pendientes: number;
  sinConexion: boolean;
}

export interface DatosOsFirma {
  idUsuario: number;
  idOs: number;
  numeroOs: string;
}

// ── Almacén: un archivo JSON por técnico ────────────────────────────────────────────────────────────

const memoria = new Map<number, FirmaPendiente[]>();
let colaEscritura: Promise<void> = Promise.resolve();
const escuchas = new Set<() => void>();

const avisarCambio = () => escuchas.forEach((f) => f());

/** Se llama cuando cambia la cola de firmas. Devuelve la función para dejar de escuchar. */
export function suscribirColaFirmas(f: () => void): () => void {
  escuchas.add(f);
  return () => {
    escuchas.delete(f);
  };
}

function archivoDe(idUsuario: number) {
  const fs = sistemaArchivos();
  return fs && Number.isInteger(idUsuario) && idUsuario > 0 ? new fs.File(fs.Paths.document, `cola-firmas-${idUsuario}.json`) : null;
}

function valido(x: unknown): x is FirmaPendiente {
  if (!x || typeof x !== 'object') return false;
  const p = x as FirmaPendiente;
  return typeof p.idLocal === 'string' && /^[A-Za-z0-9]+$/.test(p.idLocal) && p.tipo in ORDEN && Number.isInteger(p.idOs) && typeof p.capturadoEn === 'string' && !!p.cuerpo && typeof p.cuerpo === 'object';
}

async function cargar(idUsuario: number): Promise<FirmaPendiente[]> {
  const enMemoria = memoria.get(idUsuario);
  if (enMemoria) return enMemoria;
  let lista: FirmaPendiente[] = [];
  try {
    const a = archivoDe(idUsuario);
    if (a?.exists) {
      const crudo: unknown = JSON.parse(await a.text());
      if (Array.isArray(crudo)) lista = crudo.filter(valido).filter((p) => p.idUsuario === idUsuario);
    }
  } catch {
    lista = []; // archivo dañado: se empieza de cero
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
const mismo = (a: Pick<FirmaPendiente, 'tipo' | 'idOs' | 'clave'>, b: Pick<FirmaPendiente, 'tipo' | 'idOs' | 'clave'>) => a.tipo === b.tipo && a.idOs === b.idOs && a.clave === b.clave;

function borrarArchivo(uri: string | undefined) {
  if (!uri) return;
  try {
    const f = sistemaArchivos();
    if (!f) return;
    const archivo = new f.File(uri);
    if (archivo.exists) archivo.delete();
  } catch {
    // ya no estaba
  }
}

const fotoDe = (p: FirmaPendiente): string | undefined => ('fotoUri' in p.cuerpo ? p.cuerpo.fotoUri : undefined);

/** Copia la foto de la caché de la cámara a la carpeta de documentos de la app. */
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

// ── Consultas ───────────────────────────────────────────────────────────────────────────────────────

/** Todo lo firmado sin enviar del técnico, en el orden en que se enviará. */
export async function listarFirmasPendientes(idUsuario: number): Promise<FirmaPendiente[]> {
  return [...(await cargar(idUsuario))].sort((a, b) => a.idOs - b.idOs || ORDEN[a.tipo] - ORDEN[b.tipo] || a.capturadoEn.localeCompare(b.capturadoEn));
}

export async function firmasPendientes(idUsuario: number): Promise<number> {
  return (await cargar(idUsuario)).length;
}

/** Lo firmado sin enviar de una OS. */
export async function firmasPendientesDeOs(idUsuario: number, idOs: number): Promise<FirmaPendiente[]> {
  return (await cargar(idUsuario)).filter((p) => p.idOs === idOs);
}

/** ¿La firma de conformidad del cliente (o su formato físico) ya está guardada en el teléfono? */
export async function constanciaFirmadaEnTelefono(idUsuario: number, idOs: number): Promise<boolean> {
  return (await firmasPendientesDeOs(idUsuario, idOs)).some((p) => p.tipo === 'constancia' || p.tipo === 'constancia_fisico');
}

/** Claves de los responsables que ya firmaron en el teléfono (sin enviar). */
export async function clavesFirmadasEnTelefono(idUsuario: number, idOs: number): Promise<Set<string>> {
  return new Set((await firmasPendientesDeOs(idUsuario, idOs)).filter((p) => p.clave && (p.tipo === 'responsable' || p.tipo === 'responsable_fisico')).map((p) => p.clave as string));
}

// ── Encolar ─────────────────────────────────────────────────────────────────────────────────────────

async function encolar(d: DatosOsFirma, tipo: TipoFirmaPendiente, clave: string | null, cuerpo: CuerpoFirmaPendiente, capturadoEn: string): Promise<FirmaPendiente> {
  if (JSON.stringify(cuerpo).length > MAX_BYTES) throw new Error('Lo que intentas guardar es demasiado grande para el teléfono. Guárdalo con señal.');
  const lista = await cargar(d.idUsuario);
  const previo = lista.find((p) => mismo(p, { tipo, idOs: d.idOs, clave }));
  let cuerpoFinal = cuerpo;
  if ('fotoUri' in cuerpo) {
    const id = previo?.idLocal ?? nuevoId();
    cuerpoFinal = { ...cuerpo, fotoUri: await copiarAlTelefono(cuerpo.fotoUri, `${id}.jpg`) };
  }
  const pendiente: FirmaPendiente = {
    idLocal: previo?.idLocal ?? nuevoId(),
    idUsuario: d.idUsuario,
    idOs: d.idOs,
    numeroOs: d.numeroOs,
    tipo,
    clave,
    cuerpo: cuerpoFinal,
    capturadoEn,
    intentos: 0,
  };
  if (previo && fotoDe(previo) && fotoDe(previo) !== fotoDe(pendiente)) borrarArchivo(fotoDe(previo));
  memoria.set(d.idUsuario, [...lista.filter((p) => !mismo(p, pendiente)), pendiente]);
  await persistir(d.idUsuario);
  avisarCambio();
  return pendiente;
}

async function quitar(p: FirmaPendiente) {
  const lista = await cargar(p.idUsuario);
  memoria.set(p.idUsuario, lista.filter((x) => x.idLocal !== p.idLocal));
  await persistir(p.idUsuario);
  borrarArchivo(fotoDe(p));
}

/** Solo un fallo de señal (o tiempo agotado) manda la firma al teléfono; cualquier otro error se muestra como siempre. */
const sinSenal = (e: unknown) => e instanceof ErrorApi && e.estadoHttp === 0 && puedeGuardarTrabajoSinConexion();

const MENSAJE_EN_TELEFONO = 'Firma guardada en el teléfono · por enviar. Se envía sola cuando vuelva la señal.';

/** Firma (o «cliente ausente») de un responsable: se envía; sin señal queda en el teléfono. */
export async function firmarResponsableOEncolar(token: string, d: DatosOsFirma, clave: string, f: NuevaFirmaResponsable): Promise<ResultadoGuardado<null>> {
  const capturadoEn = new Date().toISOString();
  try {
    const r = await firmarResponsable(token, d.idOs, clave, f);
    return { estado: 'enviado', mensaje: r.mensaje, datos: null };
  } catch (e) {
    if (!sinSenal(e)) throw e;
    await encolar(d, 'responsable', clave, { firma: f }, capturadoEn);
    return { estado: 'en_telefono', mensaje: MENSAJE_EN_TELEFONO, datos: null };
  }
}

/** Formato físico de un responsable (foto del papel y quién firmó). */
export async function firmarResponsableFisicoOEncolar(token: string, d: DatosOsFirma, clave: string, x: { fotoUri: string; nombre: string }): Promise<ResultadoGuardado<null>> {
  const capturadoEn = new Date().toISOString();
  try {
    const r = await firmarResponsableFisico(token, d.idOs, clave, x);
    return { estado: 'enviado', mensaje: r.mensaje, datos: null };
  } catch (e) {
    if (!sinSenal(e)) throw e;
    await encolar(d, 'responsable_fisico', clave, x, capturadoEn);
    return { estado: 'en_telefono', mensaje: MENSAJE_EN_TELEFONO, datos: null };
  }
}

/** Firma de conformidad del cliente en la constancia. */
export async function firmarConstanciaOEncolar(token: string, d: DatosOsFirma, x: { trazos: Trazos; nombre: string }): Promise<ResultadoGuardado<null>> {
  const capturadoEn = new Date().toISOString();
  try {
    const r = await firmarConstancia(token, d.idOs, x);
    return { estado: 'enviado', mensaje: r.mensaje, datos: null };
  } catch (e) {
    if (!sinSenal(e)) throw e;
    await encolar(d, 'constancia', null, x, capturadoEn);
    return { estado: 'en_telefono', mensaje: MENSAJE_EN_TELEFONO, datos: null };
  }
}

/** Formato físico de la constancia (foto del papel firmado por el cliente). */
export async function constanciaFisicoOEncolar(token: string, d: DatosOsFirma, x: { fotoUri: string; nombre: string }): Promise<ResultadoGuardado<null>> {
  const capturadoEn = new Date().toISOString();
  try {
    const r = await constanciaFormatoFisico(token, d.idOs, x);
    return { estado: 'enviado', mensaje: r.mensaje, datos: null };
  } catch (e) {
    if (!sinSenal(e)) throw e;
    await encolar(d, 'constancia_fisico', null, x, capturadoEn);
    return { estado: 'en_telefono', mensaje: MENSAJE_EN_TELEFONO, datos: null };
  }
}

// ── Envío ───────────────────────────────────────────────────────────────────────────────────────────

async function hayConexion(token: string): Promise<boolean> {
  try {
    await validarSesion(token);
    return true;
  } catch (e) {
    return !(e instanceof ErrorApi && e.estadoHttp === 0);
  }
}

let enCurso: Promise<ResumenFirmas> | null = null;

/** Envía las firmas guardadas del técnico. No se pisa a sí misma. */
export function sincronizarFirmas(token: string, idUsuario: number): Promise<ResumenFirmas> {
  if (!enCurso) {
    enCurso = ejecutar(token, idUsuario).finally(() => {
      enCurso = null;
    });
  }
  return enCurso;
}

/** La firma de un informe provisional espera a que el servidor genere el informe (cuando llegue el cierre provisional): no es un fallo, no gasta intentos. */
class EsperaInforme extends Error {}

/** Clave real del informe: la provisional (`prov-<equipo>`) se cambia por la que el servidor le dio al generarlo. */
async function claveReal(token: string, p: FirmaPendiente): Promise<string> {
  const clave = p.clave ?? '';
  if (!esClaveProvisional(clave)) return clave;
  const idEquipo = idEquipoDeClaveProvisional(clave);
  const firmas = await obtenerFirmas(token, p.idOs);
  const real = firmas.informes.find((i) => i.idOsEquipo === idEquipo && i.completo && i.clave)?.clave;
  if (!real) throw new EsperaInforme('El informe del equipo aún no se genera en la intranet.');
  return real;
}

async function enviar(token: string, p: FirmaPendiente): Promise<void> {
  switch (p.tipo) {
    case 'responsable':
      await firmarResponsable(token, p.idOs, await claveReal(token, p), (p.cuerpo as { firma: NuevaFirmaResponsable }).firma);
      return;
    case 'responsable_fisico':
      await firmarResponsableFisico(token, p.idOs, await claveReal(token, p), p.cuerpo as { fotoUri: string; nombre: string });
      return;
    case 'constancia':
      await firmarConstancia(token, p.idOs, p.cuerpo as { trazos: Trazos; nombre: string });
      return;
    case 'constancia_fisico':
      await constanciaFormatoFisico(token, p.idOs, p.cuerpo as { fotoUri: string; nombre: string });
      return;
  }
}

async function ejecutar(token: string, idUsuario: number): Promise<ResumenFirmas> {
  const resumen: ResumenFirmas = { enviadas: 0, avisos: [], pendientes: 0, sinConexion: false };
  const lista = await listarFirmasPendientes(idUsuario);
  if (entorno.usarMock) return { ...resumen, pendientes: lista.length };
  for (const p of lista) {
    const que = `${NOMBRE[p.tipo]} ${p.numeroOs ? `de ${p.numeroOs}` : 'de la orden'}`;
    try {
      await enviar(token, p);
      await quitar(p);
      resumen.enviadas++;
    } catch (e) {
      if (e instanceof EsperaInforme) continue;
      const destino = e instanceof ErrorApi ? clasificarFallo(e.estadoHttp, e.idTipoMensaje) : 'reintentar';
      if (destino === 'sesion') break;
      if (destino === 'rechazada') {
        await quitar(p);
        resumen.avisos.push(`No se registró ${que}: ${e instanceof Error ? e.message : 'el servidor lo rechazó.'}`);
        continue;
      }
      if (destino === 'sin_conexion' && !(await hayConexion(token))) {
        resumen.sinConexion = true;
        break;
      }
      const actual = (await cargar(idUsuario)).find((x) => x.idLocal === p.idLocal);
      if (!actual) continue;
      if (actual.intentos + 1 >= INTENTOS_MAXIMOS) {
        await quitar(actual);
        resumen.avisos.push(`No se pudo enviar ${que} tras varios intentos. Vuelve a firmar.`);
      } else {
        memoria.set(idUsuario, (await cargar(idUsuario)).map((x) => (x.idLocal === actual.idLocal ? { ...x, intentos: x.intentos + 1 } : x)));
        await persistir(idUsuario);
      }
    }
  }
  resumen.pendientes = (await cargar(idUsuario)).length;
  avisarCambio();
  return resumen;
}
