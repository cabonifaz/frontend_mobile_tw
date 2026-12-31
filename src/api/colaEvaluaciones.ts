import { entorno } from '@/config/entorno';
import { borrar, guardar, leer } from '@/sesion/almacenamiento';
import { INTENTOS_MAXIMOS, clasificarFallo } from '@/utilidades/demoras';
import { validarAccionEvaluacion, type EstadoVistaEvaluacion } from '@/utilidades/evaluaciones';
import { validarSesion } from './autenticacion';
import { ErrorApi } from './cliente';
import { actualizarRespaldoEvaluacion, cambiarEstadoEvaluacion, type AccionEvaluacion, type ResultadoCambioEvaluacion } from './evaluaciones';

/**
 * Acciones de las evaluaciones (M18) guardadas en el teléfono para enviarlas cuando vuelva la señal.
 *
 * «Iniciar evaluación» y «Finalizar evaluación» no se pierden sin señal: si no hay conexión la app las guarda con la hora en que el técnico tocó el botón
 * (`capturadoEn`) y las envía solas, EN ORDEN, al recuperar la señal (al abrir la app, al volver a ella y cada 30 s: `api/sincronizador.ts`). El servidor las
 * reconoce si se repiten, así que no se duplican. Mientras tanto la tarjeta muestra la evaluación ya en el estado nuevo con la marca «POR ENVIAR».
 *
 *  - Cada acción es una clave (`tw.cola.evaluacion.<id>`) más un índice: el almacenamiento seguro limita el tamaño de cada valor.
 *  - Sobreviven al cierre de sesión y solo se envían con el token del mismo técnico.
 *  - Una acción que el servidor rechaza (la evaluación se anuló, se reprogramó a otro técnico…) se descarta y se avisa; si se rechaza una, también se descartan las
 *    siguientes de la misma evaluación (dependían de ella). Las que fallan por la señal se conservan.
 */

const CLAVE_INDICE = 'tw.cola.evaluaciones';
const claveDe = (id: string) => `tw.cola.evaluacion.${id}`;

export interface AccionEvaluacionPendiente {
  idLocal: string;
  idUsuario: number;
  idEvaluacion: number;
  /** "EV-0001-2026", para los avisos. */
  numeroEvaluacion: string;
  accion: AccionEvaluacion;
  /** Solo al finalizar; opcional. */
  observacion: string | null;
  /** ISO 8601, UTC: la hora en que el técnico tocó el botón. */
  capturadoEn: string;
  intentos: number;
}

let memoria: Map<string, AccionEvaluacionPendiente> | null = null;
let contador = 0;
const escuchas = new Set<() => void>();

function avisarCambio() {
  escuchas.forEach((f) => f());
}

/** Se llama cuando cambia la cola de evaluaciones. Devuelve la función para dejar de escuchar. */
export function suscribirColaEvaluaciones(f: () => void): () => void {
  escuchas.add(f);
  return () => {
    escuchas.delete(f);
  };
}

async function cargar(): Promise<Map<string, AccionEvaluacionPendiente>> {
  if (memoria) return memoria;
  const mapa = new Map<string, AccionEvaluacionPendiente>();
  try {
    const crudo = await leer(CLAVE_INDICE);
    const ids = crudo ? (JSON.parse(crudo) as unknown) : [];
    for (const id of Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string' && /^[A-Za-z0-9]+$/.test(x)) : []) {
      try {
        const item = await leer(claveDe(id));
        if (item) mapa.set(id, JSON.parse(item) as AccionEvaluacionPendiente);
      } catch {
        // un valor dañado no debe impedir el resto
      }
    }
  } catch {
    // sin índice legible: cola vacía
  }
  memoria = mapa;
  return mapa;
}

async function persistirIndice(m: Map<string, AccionEvaluacionPendiente>) {
  await guardar(CLAVE_INDICE, JSON.stringify([...m.keys()]));
}

function nuevoId(): string {
  contador += 1;
  return `${Date.now().toString(36)}${contador.toString(36)}`;
}

/** Guarda una acción para enviarla después. */
export async function encolarAccionEvaluacion(entrada: Omit<AccionEvaluacionPendiente, 'idLocal' | 'intentos'>): Promise<AccionEvaluacionPendiente> {
  const m = await cargar();
  const p: AccionEvaluacionPendiente = { ...entrada, idLocal: nuevoId(), intentos: 0 };
  m.set(p.idLocal, p);
  await guardar(claveDe(p.idLocal), JSON.stringify(p));
  await persistirIndice(m);
  avisarCambio();
  return p;
}

/** Acciones pendientes del técnico (de una evaluación, o de todas), de la más antigua a la más reciente. */
export async function evaluacionesPendientes(idUsuario: number, idEvaluacion?: number): Promise<AccionEvaluacionPendiente[]> {
  return [...(await cargar()).values()]
    .filter((p) => p.idUsuario === idUsuario && (idEvaluacion === undefined || p.idEvaluacion === idEvaluacion))
    .sort((a, b) => a.capturadoEn.localeCompare(b.capturadoEn));
}

async function quitar(idLocal: string) {
  const m = await cargar();
  m.delete(idLocal);
  await borrar(claveDe(idLocal));
  await persistirIndice(m);
}

async function hayConexion(token: string): Promise<boolean> {
  try {
    await validarSesion(token);
    return true;
  } catch (e) {
    return !(e instanceof ErrorApi && e.estadoHttp === 0);
  }
}

export interface ResumenAccionesEvaluaciones {
  enviadas: number;
  /** Mensajes para el técnico: acciones que el servidor rechazó. */
  avisos: string[];
  pendientes: number;
  sinConexion: boolean;
}

const verbo: Record<AccionEvaluacion, string> = { iniciar: 'iniciar', finalizar: 'finalizar' };

const enCurso = new Map<string, Promise<ResumenAccionesEvaluaciones>>();

/**
 * Envía las acciones pendientes del técnico en el orden en que las hizo. No se pisa a sí misma. `solo` limita el envío a una acción: el sincronizador manda primero los «iniciar»
 * (el trabajo de los equipos necesita la evaluación en ejecución) y después, tras los cierres de los equipos, los «finalizar» (el servidor exige el informe de cada equipo).
 */
export function sincronizarEvaluaciones(token: string, idUsuario: number, solo?: AccionEvaluacion): Promise<ResumenAccionesEvaluaciones> {
  const clave = solo ?? 'todas';
  let promesa = enCurso.get(clave);
  if (!promesa) {
    promesa = ejecutar(token, idUsuario, solo).finally(() => {
      enCurso.delete(clave);
    });
    enCurso.set(clave, promesa);
  }
  return promesa;
}

/** Cuántas acciones de ese tipo hay por enviar (el sincronizador las cuenta por separado). */
export async function accionesEvaluacionPendientes(idUsuario: number, accion: AccionEvaluacion): Promise<number> {
  return (await evaluacionesPendientes(idUsuario)).filter((p) => p.accion === accion).length;
}

async function ejecutar(token: string, idUsuario: number, solo?: AccionEvaluacion): Promise<ResumenAccionesEvaluaciones> {
  const resumen: ResumenAccionesEvaluaciones = { enviadas: 0, avisos: [], pendientes: 0, sinConexion: false };
  const lista = (await evaluacionesPendientes(idUsuario)).filter((p) => !solo || p.accion === solo);
  if (entorno.usarMock) return { ...resumen, pendientes: lista.length };

  const descartadas = new Set<number>(); // evaluaciones con una acción rechazada en esta pasada

  for (const p of lista) {
    if (descartadas.has(p.idEvaluacion)) {
      await quitar(p.idLocal);
      continue;
    }
    try {
      const r = await cambiarEstadoEvaluacion(token, p.idEvaluacion, p.accion, { observacion: p.observacion, capturadoEn: p.capturadoEn, diferido: { capturadoEn: p.capturadoEn, intentos: p.intentos } });
      await quitar(p.idLocal);
      await actualizarRespaldoEvaluacion(idUsuario, p.idEvaluacion, r.estado);
      resumen.enviadas++;
    } catch (e) {
      const destino = e instanceof ErrorApi ? clasificarFallo(e.estadoHttp, e.idTipoMensaje) : 'reintentar';
      if (destino === 'sesion') break;
      if (destino === 'rechazada') {
        await quitar(p.idLocal);
        descartadas.add(p.idEvaluacion);
        resumen.avisos.push(`No se pudo ${verbo[p.accion]} la evaluación ${p.numeroEvaluacion}: ${e instanceof Error ? e.message : 'el servidor lo rechazó.'}`);
        continue;
      }
      if (destino === 'sin_conexion' && !(await hayConexion(token))) {
        resumen.sinConexion = true;
        break;
      }
      const m = await cargar();
      const actualizada = { ...p, intentos: p.intentos + 1 };
      if (actualizada.intentos >= INTENTOS_MAXIMOS) {
        await quitar(p.idLocal);
        descartadas.add(p.idEvaluacion);
        resumen.avisos.push(`No se pudo ${verbo[p.accion]} la evaluación ${p.numeroEvaluacion} tras varios intentos. Vuelve a hacerlo desde Servicios Programados.`);
      } else {
        m.set(p.idLocal, actualizada);
        await guardar(claveDe(p.idLocal), JSON.stringify(actualizada));
      }
    }
  }

  resumen.pendientes = (await evaluacionesPendientes(idUsuario)).length;
  avisarCambio();
  return resumen;
}

export type ResultadoAccionEvaluacion =
  | { estado: 'enviada'; resultado: ResultadoCambioEvaluacion }
  /** Guardada en el teléfono. `conConexion` = hay señal pero el envío falló: se reintenta sola. */
  | { estado: 'en_cola'; pendiente: AccionEvaluacionPendiente; conConexion: boolean };

/**
 * Inicia o finaliza una evaluación. Si no hay conexión (o se agota el tiempo) guarda la acción en el teléfono con la hora en que se tocó el botón: si el servidor sí
 * la había recibido, el reintento se reconoce y no se duplica. Cualquier otro error (regla de negocio, sesión…) se propaga: el técnico lo ve.
 * `estadoVista` = el estado que el técnico tiene en pantalla (con las acciones pendientes ya aplicadas): sirve para no guardar sin conexión una acción que no corresponde.
 */
export async function accionEvaluacionOEncolar(
  token: string,
  datos: { idUsuario: number; idEvaluacion: number; numeroEvaluacion: string },
  estadoVista: EstadoVistaEvaluacion,
  accion: AccionEvaluacion,
  observacion?: string,
): Promise<ResultadoAccionEvaluacion> {
  // El orden importa: si hay acciones anteriores sin enviar de esta evaluación, primero se intenta enviarlas
  if ((await evaluacionesPendientes(datos.idUsuario, datos.idEvaluacion)).length > 0) {
    await sincronizarEvaluaciones(token, datos.idUsuario).catch(() => undefined);
  }
  const hayAnteriores = (await evaluacionesPendientes(datos.idUsuario, datos.idEvaluacion)).length > 0;
  const capturadoEn = new Date().toISOString();
  const nota = accion === 'finalizar' ? observacion?.trim() || null : null;

  const guardarEnCola = async (): Promise<ResultadoAccionEvaluacion> => {
    const error = validarAccionEvaluacion(estadoVista, accion);
    if (error) throw new ErrorApi(error, 400, 1);
    const pendiente = await encolarAccionEvaluacion({ ...datos, accion, observacion: nota, capturadoEn });
    return { estado: 'en_cola', pendiente, conConexion: await hayConexion(token) };
  };

  if (hayAnteriores) return guardarEnCola(); // no se adelanta a las anteriores

  try {
    const resultado = await cambiarEstadoEvaluacion(token, datos.idEvaluacion, accion, { capturadoEn, observacion: nota });
    await actualizarRespaldoEvaluacion(datos.idUsuario, datos.idEvaluacion, resultado.estado);
    return { estado: 'enviada', resultado };
  } catch (e) {
    if (!(e instanceof ErrorApi) || e.estadoHttp !== 0) throw e;
    return guardarEnCola();
  }
}
