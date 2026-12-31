import { obtenerFirmasConRespaldo } from './firmas';
import { Platform } from 'react-native';
import { entorno } from '@/config/entorno';
import { leerEstadoConexion } from '@/conexion/estadoConexion';
import { obtenerCatalogo } from './catalogos';
import { ErrorApi } from './cliente';
import { obtenerSolicitudConRespaldo, obtenerTicketsConRespaldo } from './correlativos';
import { obtenerEnsayosConRespaldo } from './ensayos';
import { guardarCopiaPdfEvaluacion, limpiarPdfsEvaluacion, obtenerTrabajoEvaluacionConRespaldo } from './evaluacionEquipo';
import { obtenerEvaluaciones } from './evaluaciones';
import { obtenerEvidenciasConRespaldo } from './evidencias';
import { obtenerCabeceraInformeConRespaldo } from './informe';
import { obtenerJornadaConRespaldo } from './jornada';
import { obtenerResumenMenu } from './menu';
import { obtenerBiblioteca, sincronizarProcedimientos } from './procedimientos';
import { conRespaldo, leerRespaldo } from './respaldo';
import { obtenerConceptosGasto, obtenerOrdenesGasto, obtenerViaticos } from './viaticos';
import { obtenerDemorasConRespaldo, obtenerLlegadaConRespaldo, obtenerObjetivosConRespaldo, obtenerOpcionesEquipoNuevoConRespaldo } from './ruta';
import { obtenerChecklistSalidaConRespaldo, obtenerDetalleServicioConRespaldo, obtenerServiciosProgramadosConRespaldo, type ServicioProgramado } from './servicios';
import { obtenerTrabajoEquipoConRespaldo } from './trabajo';
import { fechaLimaHoy } from '@/utilidades/agenda';

/**
 * HU-18 — Descarga del día: al iniciar la jornada (primera vez que se abre la app con señal cada día, por usuario) la app baja y guarda en el teléfono lo que el técnico
 * necesita para trabajar sin señal: la agenda, el detalle y el checklist (formatos) de cada OS de hoy o en curso, la llegada, las demoras, los objetivos con sus equipos y, por cada
 * equipo, el trabajo, los ensayos, la cabecera del informe, las evidencias y el correlativo/certificado reservado; además los catálogos, la jornada, el resumen del menú y los
 * procedimientos. NO crea endpoints: solo vuelve a pedir lo que las pantallas ya piden y lo deja en el respaldo local (`conRespaldo`, claves por usuario, se borra al cerrar sesión).
 *  - Nunca lanza error. Sin conexión no hace nada (se vuelve a intentar al volver la señal o al abrir la app). Un dato que el servidor niega (p. ej. el equipo aún no iniciado) se omite.
 *  - Se descarga POR ADELANTADO (`previo`): la lista de equipos, el trabajo, la cabecera del informe y las evidencias se piden aunque el técnico aún no haya llegado ni iniciado el equipo
 *    (el servidor las entrega con los botones bloqueados y la app los habilita con lo que el técnico guarde sin señal: `api/estadoLocal.ts`). Así, al llegar a una planta sin señal ya está todo.
 *  - Entran las órdenes de hoy, las que ya están en curso y las de los próximos 7 días. Si la agenda cambia (se asigna, reprograma o cambia de estado una orden) se vuelve a descargar:
 *    se revisa al abrir la app, al volver la señal y cada 15 min con la app abierta (`firma` del marcador).
 *  - Topes: hasta 12 OS y 24 equipos, de 3 en 3 peticiones, para no gastar datos ni batería.
 *  - Guarda un marcador (`descargaDelDia`) con la fecha y la hora; el Menú muestra «datos del día descargados HH:mm». Si quedaron datos sin bajar se reintenta pasados 15 min.
 */
export interface MarcadorDescarga {
  /** "yyyy-MM-dd" (Lima) del día descargado. */
  fecha: string;
  /** "HH:mm" (hora del teléfono) en que terminó. */
  hora: string;
  ordenes: number;
  equipos: number;
  /** Peticiones que el servidor negó o fallaron (0 = todo bajó). */
  omitidos: number;
  /** Cuándo terminó (ms), para decidir el reintento. */
  terminoEn: number;
  /** Resumen de la agenda descargada (órdenes, fechas, horas y estados): si cambia, se vuelve a descargar. */
  firma?: string;
}

const CLAVE_MARCADOR = 'descargaDelDia';
export const TOPE_ORDENES = 12;
export const TOPE_EQUIPOS = 24;
const PARALELO = 4;
/** Las primeras órdenes de la agenda (las que se atienden antes) se bajan completas antes que las demás. */
const ORDENES_PRIORITARIAS = 2;
/** Si quedaron datos sin bajar, se reintenta pronto; si todo bajó, solo se revisa si la agenda cambió. */
const REINTENTO_OMITIDOS_MS = 5 * 60_000;
const REVISION_AGENDA_MS = 15 * 60_000;
/** La OS se descarga si es de hoy, de los próximos días o ya está en curso. */
const ESTADOS_EN_CURSO = ['en_ruta', 'en_ejecucion', 'pausada'];
/** Cuántos días hacia adelante se descargan las órdenes programadas. */
export const DIAS_ADELANTE = 7;

/** "yyyy-MM-dd" sumando días a una fecha "yyyy-MM-dd" (calendario, sin zona). */
export function sumarDias(fecha: string, dias: number): string {
  const t = Date.parse(`${fecha}T00:00:00Z`);
  return Number.isNaN(t) ? fecha : new Date(t + dias * 86_400_000).toISOString().slice(0, 10);
}

/** Resumen de las órdenes que se descargan: si cambia (nueva orden, otra fecha u hora, otro estado, otros objetivos) hay que volver a descargar. */
export function firmaDeAgenda(ordenes: readonly ServicioProgramado[]): string {
  return ordenes.map((o) => `${o.idOs}:${o.idProgramacion ?? ''}:${o.fechaEjecucion ?? ''}:${o.horaInicio ?? ''}:${o.estadoOs}:${o.objetivosTotal}`).join('|');
}

const escuchas = new Set<() => void>();
let enCurso: Promise<MarcadorDescarga | null> | null = null;

/** Se llama al terminar una descarga (el Menú vuelve a leer la hora). Devuelve la función para dejar de escuchar. */
export function suscribirDescarga(f: () => void): () => void {
  escuchas.add(f);
  return () => {
    escuchas.delete(f);
  };
}

/** Lo último que se descargó para este técnico (null si nunca). */
export function leerMarcadorDescarga(idUsuario: number): Promise<MarcadorDescarga | null> {
  return leerRespaldo<MarcadorDescarga>(idUsuario, CLAVE_MARCADOR);
}

/**
 * Órdenes que se bajan: las que ya están en curso (en ruta, en ejecución o pausadas), las de hoy y las de los próximos 7 días, por fecha y hora de inicio, hasta el tope.
 * Las anuladas, bloqueadas o ya terminadas no se bajan.
 */
export function ordenesDelDia(servicios: readonly ServicioProgramado[], hoy: string, tope: number = TOPE_ORDENES): ServicioProgramado[] {
  const limite = sumarDias(hoy, DIAS_ADELANTE);
  const trabajable = (s: ServicioProgramado) => ESTADOS_EN_CURSO.includes(s.estadoOs) || ['programada', 'reprogramada'].includes(s.estadoOs);
  return servicios
    .filter((s) => ESTADOS_EN_CURSO.includes(s.estadoOs) || (trabajable(s) && !!s.fechaEjecucion && s.fechaEjecucion >= hoy && s.fechaEjecucion <= limite))
    .sort((a, b) => Number(ESTADOS_EN_CURSO.includes(b.estadoOs)) - Number(ESTADOS_EN_CURSO.includes(a.estadoOs))
      || (a.fechaEjecucion ?? '9999-99-99').localeCompare(b.fechaEjecucion ?? '9999-99-99')
      || (a.horaInicio ?? '99:99').localeCompare(b.horaInicio ?? '99:99'))
    .slice(0, tope);
}

/**
 * ¿Toca revisar la descarga? Sí si nunca se hizo hoy o si ya pasó el tiempo de espera (15 min) desde la última revisión: entonces se baja la agenda y, si cambió o quedaron datos sin
 * bajar, se descarga de nuevo (ver `firma`). Dentro de la espera no se pide nada.
 */
export function debeDescargar(marcador: MarcadorDescarga | null, hoy: string, ahora: number = Date.now()): boolean {
  if (!marcador || marcador.fecha !== hoy) return true;
  return ahora - marcador.terminoEn >= (marcador.omitidos > 0 ? REINTENTO_OMITIDOS_MS : REVISION_AGENDA_MS);
}

/**
 * Baja y guarda en el teléfono lo que el técnico necesitará de UN equipo para seguir sin señal: cabecera del informe, evidencias, ensayos y correlativo.
 * Se llama cuando el equipo se abre con señal (el servidor solo entrega esto con el equipo ya iniciado, por eso la descarga del día no siempre alcanza).
 * Nunca lanza error; un «no» del servidor (p. ej. ensayos sin variables guardadas) se ignora.
 */
export async function precargarEquipo(token: string, idUsuario: number, idOs: number, idOsEquipo: number): Promise<void> {
  if (entorno.usarMock || Platform.OS === 'web' || !token || !idUsuario || !leerEstadoConexion().enLinea) return;
  const pedidos = [
    () => obtenerCabeceraInformeConRespaldo(token, idUsuario, idOs, idOsEquipo, true),
    () => obtenerEvidenciasConRespaldo(token, idUsuario, idOs, idOsEquipo, true),
    () => obtenerEnsayosConRespaldo(token, idUsuario, idOs, idOsEquipo),
    () => obtenerSolicitudConRespaldo(token, idUsuario, idOs, idOsEquipo),
    // La lista de firmas: sin señal, con el cierre provisional guardado el cliente firma con ella
    () => obtenerFirmasConRespaldo(token, idUsuario, idOs),
  ];
  await Promise.all(pedidos.map((p) => p().catch(() => undefined)));
}

/**
 * Lo de UN equipo para trabajar sin señal, todo a la vez; los ensayos al final. Ni los ensayos ni el correlativo cuentan como omitidos: el servidor solo entrega los ensayos con las variables
 * guardadas y el correlativo con el equipo ya iniciado (si no, responde «Primero inicia el trabajo en este equipo»). Ambos se guardan cuando el equipo se abre con señal (`precargarEquipo`).
 */
async function bajarEquipo(token: string, idUsuario: number, idOs: number, idOsEquipo: number, intentar: <T>(pedir: () => Promise<T>, contarOmitido?: boolean) => Promise<T | null>): Promise<void> {
  await Promise.all([
    intentar(() => obtenerTrabajoEquipoConRespaldo(token, idUsuario, idOs, idOsEquipo, true)),
    intentar(() => obtenerCabeceraInformeConRespaldo(token, idUsuario, idOs, idOsEquipo, true)),
    intentar(() => obtenerEvidenciasConRespaldo(token, idUsuario, idOs, idOsEquipo, true)),
    intentar(() => obtenerSolicitudConRespaldo(token, idUsuario, idOs, idOsEquipo), false),
  ]);
  await intentar(() => obtenerEnsayosConRespaldo(token, idUsuario, idOs, idOsEquipo), false);
}

/**
 * Con señal, al abrir una orden: asegura que sus objetivos y TODOS sus equipos queden guardados (trabajo, cabecera, fotos, ensayos, correlativo) aunque la descarga del día
 * no haya llegado a ella. Nunca lanza error. Sin señal no hace nada.
 */
export async function precargarOrden(token: string, idUsuario: number, idOs: number, idProgramacion: number | null = null): Promise<void> {
  if (entorno.usarMock || Platform.OS === 'web' || !token || !idUsuario || !leerEstadoConexion().enLinea) return;
  const intentar = async <T,>(pedir: () => Promise<T>): Promise<T | null> => {
    try {
      return await pedir();
    } catch {
      return null;
    }
  };
  const obj = await intentar(async () => (await obtenerObjetivosConRespaldo(token, idUsuario, idOs, true, idProgramacion)).datos);
  const equipos = (obj?.equipos ?? []).filter((e) => !e.bloqueado).slice(0, TOPE_EQUIPOS);
  await enLotes(equipos, PARALELO, (e) => bajarEquipo(token, idUsuario, idOs, e.idOsEquipo, intentar));
}

async function enLotes<T>(items: readonly T[], tamano: number, trabajo: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += tamano) await Promise.all(items.slice(i, i + tamano).map(trabajo));
}

/**
 * Descarga lo del día si hace falta. Devuelve el marcador nuevo, o null si no hizo nada (ya estaba al día, sin conexión, demo o web).
 * Solo corre una a la vez.
 */
export function descargarDelDia(token: string, idUsuario: number, forzar = false, alProgresar?: (p: ProgresoDescarga) => void): Promise<MarcadorDescarga | null> {
  if (entorno.usarMock || Platform.OS === 'web' || !token || !idUsuario) return Promise.resolve(null);
  if (!enCurso) {
    enCurso = ejecutar(token, idUsuario, forzar, alProgresar).finally(() => {
      enCurso = null;
    });
  }
  return enCurso;
}

/** Avance de la descarga para la barra de Configuraciones: `hecho` de `total` pasos (la agenda, los datos generales y cada orden). */
export interface ProgresoDescarga {
  hecho: number;
  total: number;
  texto: string;
}

/** Resultado del botón «Descargar para trabajar sin señal» (Configuraciones). */
export type ResultadoPreparacion =
  /** Todo bajó. */
  | { estado: 'completa'; marcador: MarcadorDescarga }
  /** Bajó casi todo: el servidor negó o falló alguna petición (`marcador.omitidos`). */
  | { estado: 'parcial'; marcador: MarcadorDescarga }
  /** No había conexión, se perdió a la mitad o la agenda no se pudo bajar. */
  | { estado: 'sin_senal' }
  /** Modo demo, web o sin sesión: no hay nada que bajar. */
  | { estado: 'no_disponible' };

/**
 * El técnico pide a mano la descarga para trabajar sin señal (contingencia): vuelve a bajar TODO lo del día sin esperar a que la agenda cambie.
 * Si ya hay una descarga en marcha espera a que termine y luego corre la suya (forzada). Nunca lanza error.
 */
export async function prepararSinSenal(token: string, idUsuario: number, alProgresar?: (p: ProgresoDescarga) => void): Promise<ResultadoPreparacion> {
  if (entorno.usarMock || Platform.OS === 'web' || !token || !idUsuario) return { estado: 'no_disponible' };
  if (!leerEstadoConexion().enLinea) return { estado: 'sin_senal' };
  if (enCurso) await enCurso.catch(() => null);
  const marcador = await descargarDelDia(token, idUsuario, true, alProgresar);
  if (!marcador) return { estado: 'sin_senal' };
  return { estado: marcador.omitidos > 0 ? 'parcial' : 'completa', marcador };
}

async function ejecutar(token: string, idUsuario: number, forzar: boolean, alProgresar?: (p: ProgresoDescarga) => void): Promise<MarcadorDescarga | null> {
  const hoy = fechaLimaHoy();
  let hecho = 0;
  let total = 2;
  const avanzar = (texto: string, pasos = 1) => {
    hecho += pasos;
    alProgresar?.({ hecho: Math.min(hecho, total), total, texto });
  };
  alProgresar?.({ hecho: 0, total, texto: 'Revisando tu agenda…' });
  try {
    if (!leerEstadoConexion().enLinea) return null; // sin señal no hay nada que bajar: se reintenta al volver
    const anterior = await leerMarcadorDescarga(idUsuario);
    if (!forzar && !debeDescargar(anterior, hoy)) return null;

    let sinSenal = false;
    let omitidos = 0;
    /** Pide un dato y lo deja guardado; un «no» del servidor se cuenta como omitido, y una caída de la red corta la descarga. */
    const intentar = async <T>(pedir: () => Promise<T>, contarOmitido = true): Promise<T | null> => {
      if (sinSenal) return null;
      try {
        return await pedir();
      } catch (e) {
        if (e instanceof ErrorApi && e.estadoHttp === 0) sinSenal = true;
        else if (contarOmitido) omitidos += 1;
        return null;
      }
    };

    // 1 · La agenda: si ni ella baja, no hay nada que hacer (sin conexión o sin sesión)
    const agenda = await intentar(() => obtenerServiciosProgramadosConRespaldo(token, idUsuario, ''));
    if (!agenda || sinSenal || !leerEstadoConexion().enLinea) return null;

    // La agenda no cambió desde la última descarga completa de hoy: no se vuelve a bajar nada (solo se anota la revisión para esperar otros 15 min)
    const ordenes = ordenesDelDia(agenda, hoy);
    const firma = firmaDeAgenda(ordenes);
    total = 2 + ordenes.length;
    avanzar('Agenda descargada');
    if (!forzar && anterior && anterior.fecha === hoy && anterior.omitidos === 0 && anterior.firma === firma) {
      await conRespaldo(idUsuario, CLAVE_MARCADOR, async () => ({ ...anterior, terminoEn: Date.now() }));
      return null;
    }

    // 2 · Datos generales del técnico (todo a la vez: es lo más rápido y no depende entre sí)
    const [, , , , , evaluaciones] = await Promise.all([
      intentar(() => obtenerCatalogo(token, 'CARGO_USUARIO')),
      intentar(() => obtenerCatalogo(token, 'AREA_USUARIO')),
      intentar(() => obtenerJornadaConRespaldo(token, idUsuario)),
      intentar(() => conRespaldo(idUsuario, 'menu.resumen', () => obtenerResumenMenu(token))),
      intentar(() => obtenerTicketsConRespaldo(token, idUsuario, 'todos')),
      // Evaluaciones de Servicio Técnico (M18): se ven en la agenda e inician / finalizan sin señal (colaEvaluaciones)
      intentar(() => obtenerEvaluaciones(token, idUsuario)),
      // Viáticos y gastos: se ven y se rinden sin señal (los gastos nuevos quedan en colaGastos)
      intentar(() => obtenerViaticos(token, idUsuario)),
      intentar(() => obtenerConceptosGasto(token, idUsuario)),
      intentar(() => obtenerOrdenesGasto(token, idUsuario)),
      intentar(async () => {
        const b = await obtenerBiblioteca(token, idUsuario);
        if (!b.sinConexion) await sincronizarProcedimientos(token, b.datos);
      }),
    ]);
    avanzar('Datos generales, procedimientos, viáticos y evaluaciones');

    // 2b · Trabajo de cada equipo de las evaluaciones programadas o en ejecución (M18): etapas, variables, ensayos, cabecera y fotos, para trabajar el Informe de Evaluación sin señal
    const equiposEvaluacion = (evaluaciones ?? []).flatMap((ev) => ev.equipos.map((q) => ({ idEvaluacion: ev.idEvaluacion, idEquipo: q.idEquipo }))).slice(0, TOPE_EQUIPOS);
    if (equiposEvaluacion.length > 0) {
      total += 1;
      await enLotes(equiposEvaluacion, PARALELO, async (q) => {
        await intentar(async () => {
          const r = await obtenerTrabajoEvaluacionConRespaldo(token, idUsuario, q.idEvaluacion, q.idEquipo);
          // Con el informe ya generado se deja el PDF en el teléfono para verlo sin señal
          if (!r.sinConexion && r.datos.informe?.generado) await guardarCopiaPdfEvaluacion(token, q.idEvaluacion, q.idEquipo);
        });
      });
      // Los PDF de evaluaciones que ya no están en la lista se borran
      limpiarPdfsEvaluacion(new Set(equiposEvaluacion.map((q) => `${q.idEvaluacion}-${q.idEquipo}`)));
      avanzar('Equipos de las evaluaciones');
    }

    // 3 y 4 · Orden por orden (las PRIMERAS, que son las que el técnico atenderá antes, quedan completas primero): su detalle, checklist, llegada, demoras y objetivos,
    // y enseguida el trabajo, ensayos, cabecera del informe, evidencias y correlativo de cada uno de sus equipos.
    // Con programación parcial la agenda trae una fila por visita: cada una se pide con su idProgramacion (sin tocar la visita que el técnico tiene abierta)
    const equipos: { idOs: number; idOsEquipo: number }[] = [];
    const bajarOrden = async (o: ServicioProgramado) => {
      const visita = o.idProgramacion ?? null;
      const [, , , , , obj] = await Promise.all([
        intentar(() => obtenerDetalleServicioConRespaldo(token, idUsuario, o.idOs, visita)),
        intentar(() => obtenerChecklistSalidaConRespaldo(token, idUsuario, o.idOs, visita)),
        intentar(() => obtenerLlegadaConRespaldo(token, idUsuario, o.idOs, visita)),
        intentar(() => obtenerDemorasConRespaldo(token, idUsuario, o.idOs, visita)),
        intentar(() => obtenerOpcionesEquipoNuevoConRespaldo(token, idUsuario, o.idOs)),
        intentar(async () => (await obtenerObjetivosConRespaldo(token, idUsuario, o.idOs, true, visita)).datos),
      ]);
      const propios: { idOs: number; idOsEquipo: number }[] = [];
      for (const eq of obj?.equipos ?? []) {
        if (equipos.length < TOPE_EQUIPOS && !eq.bloqueado && !equipos.some((x) => x.idOsEquipo === eq.idOsEquipo)) {
          const nuevo = { idOs: o.idOs, idOsEquipo: eq.idOsEquipo };
          equipos.push(nuevo);
          propios.push(nuevo);
        }
      }
      await enLotes(propios, PARALELO, (e) => bajarEquipo(token, idUsuario, e.idOs, e.idOsEquipo, intentar));
      avanzar(`Orden ${o.numeroOs} lista`);
    };
    const prioritarias = ordenes.slice(0, ORDENES_PRIORITARIAS);
    await enLotes(prioritarias, PARALELO, bajarOrden);
    await enLotes(ordenes.slice(ORDENES_PRIORITARIAS), PARALELO, bajarOrden);

    // Se perdió la señal a la mitad: no se marca el día como descargado, se vuelve a intentar
    // (con lo guardado de antes, una consulta sin señal no lanza error: por eso también se mira el estado global de la conexión)
    if (sinSenal || !leerEstadoConexion().enLinea) return null;

    const ahora = new Date();
    const marcador: MarcadorDescarga = {
      fecha: hoy,
      hora: ahora.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false }),
      ordenes: ordenes.length,
      equipos: equipos.length,
      omitidos,
      terminoEn: ahora.getTime(),
      firma,
    };
    await conRespaldo(idUsuario, CLAVE_MARCADOR, async () => marcador);
    escuchas.forEach((f) => f());
    return marcador;
  } catch {
    return null; // nunca lanza: es un trabajo de fondo
  }
}
