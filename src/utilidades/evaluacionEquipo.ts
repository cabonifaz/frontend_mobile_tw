import type { PendienteEvaluacionEquipo } from '@/api/colaEvaluacionEquipo';
import type {
  CabeceraEvaluacion,
  EtapaEvaluacion,
  EstadoComponente,
  FotoEvaluacion,
  GuardarCabeceraEvaluacion,
  GuardarEnsayosEvaluacion,
  GuardarEspecificacionesEvaluacion,
  GuardarVariablesEvaluacion,
  TrabajoEvaluacionEquipo,
} from '@/api/evaluacionEquipo';
import { fechaLimaHoy } from './agenda';
import { erroresCriticos, type FilaPesaje, type GrupoExcentricidad } from './ensayos';
import { TIPOS_FORMATO, posicionesPorTipo, tipoFormatoDe, type TipoFormato } from './formatoEquipo';

/**
 * M18 — Reglas del trabajo por equipo de una evaluación que se resuelven en la app (funciones puras): lo guardado en el teléfono se superpone al último dato descargado
 * para que las pantallas lo muestren como si ya estuviera en el servidor (que vuelve a calcular y decidir todo al recibirlo).
 */


const num5 = (n: number) => String(parseFloat(Math.abs(n).toFixed(5)));
const conSigno = (n: number) => `${n > 0 ? '+' : n < 0 ? '-' : ''}${num5(n)}`;

/**
 * Observaciones automáticas de los ensayos: una línea por lectura fuera del EMP, con la MISMA redacción y orden que arma el servidor
 * (ObservacionesEnsayoEvaluacion.cs: primero el pesaje, luego la excentricidad por carga y posición). El técnico no escribe ningún motivo:
 * esto es lo que queda en el informe y lo que se ve aquí en vivo. El servidor las vuelve a armar con lo que reciba.
 */
export function observacionesDeEnsayos(clase: string | null, e: number | null, pesaje: FilaPesaje[], grupos: GrupoExcentricidad[], unidad = 'kg'): string[] {
  return erroresCriticos(clase, e, pesaje, grupos)
    .sort((a, b) => (a.tipo === b.tipo ? a.indice - b.indice || (a.posicion ?? 0) - (b.posicion ?? 0) : a.tipo === 'pesaje' ? -1 : 1))
    .map((c) => {
      const calculo = `(E ${conSigno(c.error)} ${unidad}, EMP ±${num5(c.emp)} ${unidad}) fuera del margen de error.`;
      return c.tipo === 'pesaje'
        ? `Pesaje: carga ${num5(c.carga)} ${unidad} con indicación ${num5(c.indicacion)} ${unidad} ${calculo}`
        : `Excentricidad: carga ${num5(c.carga)} ${unidad}, posición ${c.posicion} con indicación ${num5(c.indicacion)} ${unidad} ${calculo}`;
    });
}
export const MAX_TEXTO_LARGO = 1500;
export const MAX_CELDAS = 12;

/** Fotos del registro fotográfico cuando todavía no se descargó la lista del servidor. La foto del informe no existe en la evaluación. */
export const FOTOS_POR_DEFECTO: FotoEvaluacion[] = [
  { codigo: 'placa', nombre: 'Placa de identificación', descripcion: 'Especificaciones del equipo', obligatoria: true, estado: 'pendiente', idEvidencia: null, capturadaEn: null },
  { codigo: 'inicial', nombre: 'Estado inicial', descripcion: 'Cómo llegó el equipo', obligatoria: true, estado: 'pendiente', idEvidencia: null, capturadaEn: null },
  { codigo: 'desmontaje', nombre: 'Desmontaje', descripcion: 'Partes desmontadas', obligatoria: false, estado: 'pendiente', idEvidencia: null, capturadaEn: null },
  { codigo: 'abierto', nombre: 'Interior', descripcion: 'Interior del equipo', obligatoria: false, estado: 'pendiente', idEvidencia: null, capturadaEn: null },
  { codigo: 'prueba', nombre: 'Prueba', descripcion: 'Equipo con pesas patrón', obligatoria: false, estado: 'pendiente', idEvidencia: null, capturadaEn: null },
  { codigo: 'final', nombre: 'Estado final', descripcion: 'Cómo queda el equipo', obligatoria: false, estado: 'pendiente', idEvidencia: null, capturadaEn: null },
];

export const ESTADOS_COMPONENTE: { valor: EstadoComponente; texto: string }[] = [
  { valor: 'B', texto: 'B' },
  { valor: 'R', texto: 'R' },
  { valor: 'M', texto: 'M' },
  { valor: 'NA', texto: 'N/A' },
];

const FOTO_CUBIERTA = new Set(['aprobada', 'forzada', 'omitida']);

export interface EtapaVista extends EtapaEvaluacion {
  /** Lo que ve el técnico viene de lo guardado en el teléfono (todavía por enviar). */
  enTelefono: boolean;
}

export interface TrabajoEvaluacionVista extends Omit<TrabajoEvaluacionEquipo, 'etapas'> {
  etapas: EtapaVista[];
  /** El técnico cerró el equipo sin señal: el Informe de Evaluación se genera al volver la señal. */
  cierreProvisional: boolean;
  /** Códigos de las fotos que esperan la señal. */
  fotosEnCola: string[];
  /** El ajuste de Cap. máx, d y e se guardó sin señal y todavía no se envió (las tarjetas ya muestran los valores nuevos). */
  especificacionesPorEnviar: boolean;
}

/** ¿Dos valores en kg son iguales (hasta 4 decimales, como el servidor)? */
const mismoValor = (a: number | null | undefined, b: number | null | undefined): boolean => a != null && b != null && Math.abs(a - b) < 0.00005;

/** Texto corto de lo que cambió entre los valores del equipo y los ajustados, p. ej. «Cap. máx 0.62 → 0.6 kg · e 0.01 → 0.005 kg». */
export function resumenAjusteEspecificaciones(
  original: { capacidadMax: number | null; d: number | null; e: number | null },
  nuevo: { capacidadMax: number | null; d: number | null; e: number | null },
): string {
  const f = (n: number | null) => (n == null ? 'sin dato' : String(Number(n.toFixed(4))));
  return [
    mismoValor(original.capacidadMax, nuevo.capacidadMax) ? null : `Cap. máx ${f(original.capacidadMax)} → ${f(nuevo.capacidadMax)} kg`,
    mismoValor(original.d, nuevo.d) ? null : `d ${f(original.d)} → ${f(nuevo.d)} kg`,
    mismoValor(original.e, nuevo.e) ? null : `e ${f(original.e)} → ${f(nuevo.e)} kg`,
  ]
    .filter(Boolean)
    .join(' · ');
}

export const pendienteDeTipo = (lista: readonly PendienteEvaluacionEquipo[], tipo: PendienteEvaluacionEquipo['tipo']): PendienteEvaluacionEquipo | null =>
  lista.find((p) => p.tipo === tipo) ?? null;

/** Cuántas celdas de carga tiene por defecto un camión cuando el técnico aún no lo indica (igual que en una OS). */
export const CELDAS_CAMION_POR_DEFECTO = 4;

/** El tipo de equipo con que se trabaja: el guardado o, si aún no se eligió, el que sugiere la clasificación del equipo (misma regla que Detalle Serv. de una OS). */
export function tipoEquipoEfectivo(t: Pick<TrabajoEvaluacionEquipo, 'tipoEquipo' | 'tipoEquipoSugerido'>): TipoFormato {
  const valido = (x: string | null | undefined): x is TipoFormato => TIPOS_FORMATO.some((o) => o.valor === x);
  if (valido(t.tipoEquipo)) return t.tipoEquipo;
  return valido(t.tipoEquipoSugerido) ? t.tipoEquipoSugerido : tipoFormatoDe(null, null);
}

/** Camiones: cuántas celdas de carga se piden (la cantidad guardada o 4); cualquier otro tipo no usa la cantidad. */
export const cantidadCeldasEfectiva = (tipo: TipoFormato, cantidad: number | null | undefined): number | null =>
  tipo === 'camiones' ? Math.min(Math.max(Math.trunc(cantidad ?? CELDAS_CAMION_POR_DEFECTO) || CELDAS_CAMION_POR_DEFECTO, 1), 12) : null;

/** Posiciones de excentricidad que define el tipo (una por celda de carga: unicelda 1, plataforma 4, camiones N); null = las define la forma del plato. */
export const posicionesDelTipo = (tipo: TipoFormato, cantidad: number | null | undefined): number | null =>
  posicionesPorTipo(tipo, cantidadCeldasEfectiva(tipo, cantidad) ?? 4);

/**
 * Celdas de la cabecera según el tipo (igual que el servidor): laboratorio, sobremesa y determinadora no tienen; unicelda 1 y plataforma 4 fijas; camiones las que
 * tenga; «otros» libre (se agregan y quitan).
 */
export function celdasDelTipo(tipo: TipoFormato, cantidad: number | null | undefined): { modo: 'ninguna' | 'fija' | 'libre'; n: number } {
  switch (tipo) {
    case 'laboratorio':
    case 'sobremesa':
    case 'determinadora':
      return { modo: 'ninguna', n: 0 };
    case 'unicelda':
      return { modo: 'fija', n: 1 };
    case 'plataforma':
      return { modo: 'fija', n: 4 };
    case 'camiones':
      return { modo: 'fija', n: cantidadCeldasEfectiva('camiones', cantidad) ?? CELDAS_CAMION_POR_DEFECTO };
    default:
      return { modo: 'libre', n: MAX_CELDAS };
  }
}

/** Una cabecera nueva: fecha de hoy, todos los componentes en «N/A» y sin celdas. */
export function cabeceraVacia(hoy: string = fechaLimaHoy()): CabeceraEvaluacion {
  return {
    condiciones: { cie: null, fechaEvaluacion: hoy, fuente: null, enciende: null, pesa: null, detalleCondicion: null },
    estadoComponentes: { indicador: {}, plataforma: {} },
    celdas: [],
    tiempoEjecucionMin: null,
    detalleResultado: null,
    resumenResultado: null,
    recomendaciones: null,
  };
}

/** Lo que falta para que la cabecera cuente como conforme (la misma regla del servidor): fecha de evaluación y condiciones iniciales. Detalle, resumen y recomendaciones son opcionales y sin mínimo. Vacío = completa. */
export function pendientesCabecera(c: GuardarCabeceraEvaluacion | null | undefined): string[] {
  if (!c) return ['la cabecera del informe'];
  const faltan: string[] = [];
  const k = c.condiciones;
  if (!k.fechaEvaluacion) faltan.push('la fecha de evaluación');
  if (k.fuente === null || k.enciende === null || k.pesa === null) faltan.push('las condiciones iniciales (fuente, enciende, pesa)');
  return faltan;
}

/** ¿Las fotos obligatorias están cubiertas (ya validadas en el servidor o esperando la señal)? */
export function fotosObligatoriasCubiertas(fotos: readonly FotoEvaluacion[], fotosEnCola: readonly string[]): boolean {
  return fotos.filter((f) => f.obligatoria).every((f) => FOTO_CUBIERTA.has(f.estado) || fotosEnCola.includes(f.codigo));
}

/** El trabajo del equipo con lo guardado en el teléfono superpuesto: etapas «en el teléfono», variables, ensayos y cabecera a la vista y Ensayos sin bloqueo. */
export function trabajoEvaluacionConPendientes(t: TrabajoEvaluacionEquipo, todos: readonly PendienteEvaluacionEquipo[]): TrabajoEvaluacionVista {
  // Cada equipo se evalúa por separado: solo cuentan los pendientes de ESTE equipo en ESTA evaluación
  const pendientes = todos.filter((p) => p.idEvaluacion === t.evaluacion.idEvaluacion && p.idEquipo === t.equipo.idEquipo);
  const pv = pendienteDeTipo(pendientes, 'variables');
  const pe = pendienteDeTipo(pendientes, 'ensayos');
  const pc = pendienteDeTipo(pendientes, 'cabecera');
  const ps = pendienteDeTipo(pendientes, 'especificaciones');
  const fotosEnCola = pendientes.filter((p) => p.tipo === 'foto' && p.codigoFoto).map((p) => p.codigoFoto as string);
  const cierreProvisional = pendientes.some((p) => p.tipo === 'cierre');

  const variables = pv ? (pv.cuerpo as GuardarVariablesEvaluacion) : t.variables;
  const ensayosGuardados = pe ? (pe.cuerpo as GuardarEnsayosEvaluacion) : null;
  const cabecera = pc ? (pc.cuerpo as CabeceraEvaluacion) : t.cabecera;
  // El tipo de equipo lo pueden haber guardado Ensayos o la Cabecera: vale el más reciente que lo traiga
  const conTipo = [pe, pc]
    .filter((p): p is PendienteEvaluacionEquipo => !!p && !!(p.cuerpo as { tipoEquipo?: string | null }).tipoEquipo)
    .sort((a, b) => b.capturadoEn.localeCompare(a.capturadoEn))[0];
  const tipoLocal = conTipo?.cuerpo as { tipoEquipo?: string | null; cantidadCeldas?: number | null } | undefined;
  const fotos = t.fotos ?? { evidencias: FOTOS_POR_DEFECTO, adicionales: 0 };

  // Cap. máx, d y e: lo ajustado sin señal se ve ya en las tarjetas (con el valor original al lado) y reabre los ensayos que se hubieran guardado antes
  const espec = ps ? (ps.cuerpo as GuardarEspecificacionesEvaluacion) : null;
  const originales = t.equipo.especificacionesOriginales ?? { capacidadMax: t.equipo.capacidadMax, d: t.equipo.d, e: t.equipo.e };
  const vuelveAlOriginal = !!espec && mismoValor(espec.capMax, originales.capacidadMax) && mismoValor(espec.d, originales.d) && mismoValor(espec.e, originales.e);
  const equipo: TrabajoEvaluacionEquipo['equipo'] = !espec
    ? t.equipo
    : vuelveAlOriginal
      ? { ...t.equipo, capacidadMax: originales.capacidadMax, d: originales.d, e: originales.e, especificacionesOriginales: null, ajuste: null }
      : {
          ...t.equipo,
          capacidadMax: espec.capMax,
          d: espec.d,
          e: espec.e,
          especificacionesOriginales: originales,
          ajuste: { motivo: espec.motivo?.trim() || null, por: null, en: ps?.capturadoEn ?? null },
        };
  const ensayosReabiertos = !!ps && (!!t.ensayos || !!pe) && (!pe || ps.capturadoEn > pe.capturadoEn);
  const variablesListas = !!pv || t.etapas.find((e) => e.codigo === 'variables')?.estado === 'conforme';

  const etapas: EtapaVista[] = t.etapas.map((e): EtapaVista => {
    switch (e.codigo) {
      case 'variables':
        return pv ? { ...e, estado: 'conforme', enTelefono: true, detalle: null } : { ...e, enTelefono: false };
      case 'ensayos': {
        if (ensayosReabiertos && e.estado !== 'bloqueado') {
          return { ...e, enTelefono: false, estado: 'pendiente', detalle: 'Cambiaste la capacidad, d o e: vuelve a guardar y finalizar los ensayos para recalcular el error y el EMP.' };
        }
        if (ensayosGuardados) {
          return { ...e, enTelefono: true, estado: ensayosGuardados.finalizar ? 'conforme' : 'pendiente', detalle: ensayosGuardados.finalizar ? null : 'Ensayo guardado sin finalizar' };
        }
        // Las variables ya están en el teléfono: Ensayos se habilita aunque el servidor aún no las tenga
        return e.estado === 'bloqueado' && variablesListas ? { ...e, estado: 'pendiente', detalle: null, enTelefono: false } : { ...e, enTelefono: false };
      }
      case 'cabecera':
        return pc ? { ...e, enTelefono: true, estado: pendientesCabecera(cabecera).length === 0 ? 'conforme' : 'pendiente', detalle: null } : { ...e, enTelefono: false };
      case 'fotos':
        return fotosEnCola.length > 0
          ? { ...e, enTelefono: true, estado: fotosObligatoriasCubiertas(fotos.evidencias, fotosEnCola) ? 'conforme' : 'pendiente' }
          : { ...e, enTelefono: false };
    }
  });

  return {
    ...t,
    equipo,
    variables,
    ensayos: ensayosGuardados
      ? {
          pesaje: ensayosGuardados.pesaje.map((f) => ({ carga: f.carga, indicacion: f.indicacion })),
          excentricidad: ensayosGuardados.excentricidad,
          formaPlato: ensayosGuardados.forma ?? t.ensayos?.formaPlato ?? null,
          critico: t.ensayos?.critico ?? false,
          motivoCritico: t.ensayos?.motivoCritico ?? null,
          porRecalcular: ensayosReabiertos,
          observaciones: observacionesDeEnsayos(
            equipo.clase ?? null,
            equipo.e,
            ensayosGuardados.pesaje.map((f) => ({ carga: String(f.carga), indicacion: f.indicacion === null ? '' : String(f.indicacion) })),
            ensayosGuardados.excentricidad.map((g) => ({ carga: String(g.carga), lecturas: g.lecturas.map((l) => (l === null ? '' : String(l))) })),
          ),
        }
      : t.ensayos
        ? { ...t.ensayos, porRecalcular: ensayosReabiertos || (t.ensayos.porRecalcular ?? false) }
        : t.ensayos,
    cabecera,
    tipoEquipo: tipoLocal?.tipoEquipo ?? t.tipoEquipo ?? null,
    cantidadCeldas: tipoLocal ? (tipoLocal.cantidadCeldas ?? null) : (t.cantidadCeldas ?? null),
    fotos,
    etapas,
    cierreProvisional,
    fotosEnCola,
    especificacionesPorEnviar: !!espec,
  };
}

/** Etapas ya conformes (de las 4). */
export const etapasConformes = (etapas: readonly EtapaEvaluacion[]): number => etapas.filter((e) => e.estado === 'conforme').length;

/** ¿Con lo que hay (descargado + teléfono) el equipo puede cerrarse? */
export const equipoListoParaCerrar = (t: TrabajoEvaluacionVista): boolean => t.etapas.length > 0 && t.etapas.every((e) => e.estado === 'conforme');

export function rutaDeEtapaEvaluacion(codigo: string): '/evaluacion-variables' | '/evaluacion-fotos' | '/evaluacion-ensayos' | '/evaluacion-cabecera' | null {
  switch (codigo) {
    case 'variables':
      return '/evaluacion-variables';
    case 'fotos':
      return '/evaluacion-fotos';
    case 'ensayos':
      return '/evaluacion-ensayos';
    case 'cabecera':
      return '/evaluacion-cabecera';
    default:
      return null;
  }
}

export function textoEstadoEtapaEvaluacion(e: EtapaVista): string {
  if (e.enTelefono) return e.estado === 'conforme' ? 'En el teléfono · por enviar' : 'Guardado en el teléfono';
  return e.estado === 'conforme' ? 'Conforme' : e.estado === 'bloqueado' ? 'Bloqueada' : 'Pendiente';
}

/** Cuántos equipos de la evaluación tienen ya su Informe de Evaluación (o su cierre provisional guardado en el teléfono). */
export function equiposConInforme(
  equipos: readonly { idEquipo: number; informeGenerado?: boolean }[],
  pendientes: readonly Pick<PendienteEvaluacionEquipo, 'idEquipo' | 'tipo'>[],
): number {
  return equipos.filter((q) => q.informeGenerado === true || pendientes.some((p) => p.idEquipo === q.idEquipo && p.tipo === 'cierre')).length;
}
