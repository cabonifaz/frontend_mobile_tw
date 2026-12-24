import { entorno } from '@/config/entorno';
import { ErrorApi, solicitar } from './cliente';
import { mockPresalida, mockServicios } from './mock';
import { adoptarVisita, conRespaldoDeVisita, conVisita, resolverVisita, visitaDe } from './visita';
import { conRespaldo, leerRespaldo } from './respaldo';

/**
 * Agenda de servicios programados (HU-03).
 * Backend: GET api/movil/servicios?filtro=&busqueda= → SP_ObtenerServiciosProgramadosMovil
 * Tablas: orden_servicio, os_personal, os_equipo, informe_tecnico, alerta_predictiva,
 *         expediente_digital, expediente_bloqueador, requerimiento, orden_metrologia,
 *         cliente, sede_cliente, usuario.
 */
export type FiltroServicios = 'todos' | 'hoy' | 'pendientes' | 'en_ejecucion';
export type EstadoGeneralServicio = 'LISTO' | 'PENDIENTE' | 'BLOQUEADO';
export type EstadoSsoma = 'habilitado' | 'pendiente' | 'bloqueado';

export interface ServicioProgramado {
  idOs: number;
  numeroOs: string;
  numeroRq: string | null;
  numeroOm: string | null;
  cliente: string | null;
  /** "yyyy-MM-dd" (hora de Lima). */
  fechaEjecucion: string | null;
  /** "HH:mm". */
  horaInicio: string | null;
  /** programada | en_ruta | en_ejecucion | pausada | reprogramada | bloqueada */
  estadoOs: string;
  sede: string | null;
  responsable: string | null;
  objetivosTotal: number;
  objetivosCompletados: number;
  clienteConfirmado: boolean;
  estadoSsoma: EstadoSsoma;
  alertasPredictivas: number;
  /**
   * Texto de la alerta predictiva más reciente ("Tráfico alto en ruta"). Opcional: el back hoy solo envía la cantidad;
   * cuando envíe el texto la tarjeta lo muestra sin cambios en la app.
   */
  alertaPredictiva?: string | null;
  /** Trabajo terminado (todos los informes generados) y falta la firma del cliente. */
  pendienteConformidad?: boolean;
  estadoGeneral: EstadoGeneralServicio;
  motivoBloqueo: string | null;
  // Lo que la intranet registra en Programación Operativa (opcionales: no vienen si el back aún no tiene el SP actualizado).
  /** "HH:mm" — fin del horario del servicio. */
  horaFin?: string | null;
  tipoServicio?: string | null;
  /** Equipo de trabajo: técnico principal + apoyo. */
  numeroTecnicos?: number;
  // Programación parcial: en una OS que se atiende por visitas llega una fila por visita; en el resto, null.
  idProgramacion?: number | null;
  codigoProgramacion?: string | null;
  nVisita?: number | null;
  totalVisitas?: number | null;
}

export async function obtenerServiciosProgramados(
  token: string,
  filtro: FiltroServicios,
  busqueda: string,
): Promise<ServicioProgramado[]> {
  if (entorno.usarMock) return mockServicios.programados(filtro, busqueda);
  const params = new URLSearchParams({ filtro });
  if (busqueda.trim()) params.set('busqueda', busqueda.trim());
  const r = await solicitar<ServicioProgramado[]>(`/api/movil/servicios?${params.toString()}`, { token });
  // Mientras el cliente no confirme, el servicio es PENDIENTE (solo BLOQUEADO manda sobre eso): lo mismo que calcula SP_ObtenerServiciosProgramadosMovil, aquí también
  // para que la tarjeta y el filtro Pendientes sean correctos aunque el servidor aún responda LISTO.
  return (r.datos ?? []).map((s) =>
    s.estadoGeneral === 'LISTO' && !s.clienteConfirmado ? { ...s, estadoGeneral: 'PENDIENTE' as const } : s,
  );
}

/**
 * HU-18 — Igual que `obtenerServiciosProgramados`, pero la agenda también se ve SIN conexión: cada respuesta se guarda en el teléfono (clave `servicios.todos`) y, sin señal,
 * se muestra lo último guardado. Con búsqueda sin señal se filtra esa misma lista en el teléfono (N° de OS, RQ, OM o cliente).
 */
export async function obtenerServiciosProgramadosConRespaldo(token: string, idUsuario: number, busqueda: string): Promise<ServicioProgramado[]> {
  if (entorno.usarMock) return obtenerServiciosProgramados(token, 'todos', busqueda);
  const texto = busqueda.trim();
  if (!texto) return (await conRespaldo(idUsuario, 'servicios.todos', () => obtenerServiciosProgramados(token, 'todos', ''))).datos;
  try {
    return await obtenerServiciosProgramados(token, 'todos', texto);
  } catch (e) {
    if (!(e instanceof ErrorApi) || e.estadoHttp !== 0) throw e;
    const guardada = await leerRespaldo<ServicioProgramado[]>(idUsuario, 'servicios.todos');
    if (!guardada) throw e;
    const q = texto.toLowerCase();
    return guardada.filter((s) => [s.numeroOs, s.numeroRq, s.numeroOm, s.cliente].some((v) => !!v && v.toLowerCase().includes(q)));
  }
}

// ── HU-04 — Detalle del servicio y checklist de pre-salida ──────────────────
/**
 * Backend (todas validan que la OS sea del técnico del token):
 *   GET  api/movil/servicios/{idOs}                          → SP_ObtenerDetalleServicioMovil
 *        (un servicio BLOQUEADO responde error con el motivo: el detalle no se entrega hasta que se levante)
 *   GET  api/movil/servicios/{idOs}/checklist                → SP_ObtenerChecklistSalidaMovil
 *   PUT  api/movil/servicios/{idOs}/checklist/{codigo}       → SP_MarcarChecklistSalidaMovil
 *   POST api/movil/servicios/{idOs}/solicitar-autorizacion   → SP_SolicitarAutorizacionSalidaMovil
 *   POST api/movil/servicios/{idOs}/iniciar-traslado         → SP_IniciarTrasladoMovil
 * El visto bueno lo da desde la intranet (api/operaciones/...) el encargado del área del servicio según la RQ:
 * Jefe de Servicio Técnico o Jefe de Metrología.
 */
export interface ServicioDetalle {
  idOs: number;
  /** Visita que se muestra (programación parcial); null = la OS completa. */
  idProgramacion?: number | null;
  numeroOs: string;
  numeroRq: string | null;
  numeroOm: string | null;
  cliente: string | null;
  idTipoServicio: number;
  tipoServicio: string | null;
  fechaEjecucion: string | null;
  horaInicio: string | null;
  /** "HH:mm" — fin del horario (lo registra la intranet al programar). */
  horaFin?: string | null;
  /** Horas entre inicio y fin (ej. 4 o 1.5). */
  duracionHoras?: number | null;
  estadoOs: string;
  sede: string | null;
  direccion: string | null;
  contactoNombre: string | null;
  contactoCargo: string | null;
  contactoTelefono: string | null;
  responsable: string | null;
  clienteConfirmado: boolean;
  estadoSsoma: EstadoSsoma;
  objetivosTotal: number;
  notasOperativas: string | null;
}

export interface AlertaServicio {
  idAlerta: number;
  tipo: string | null;
  descripcion: string;
  prioridad: string | null;
  equipo: string | null;
  fechaGeneracion: string | null;
}

export interface RiesgoServicio {
  idRiesgo: number;
  nombre: string | null;
  codigo: string | null;
  icono: string | null;
  observacion: string | null;
}

export interface RepuestoServicio {
  idItem: number;
  descripcion: string;
  asignado: boolean;
}

/** Una modificación con su valor anterior y el actual. */
export interface HistorialServicio {
  fecha: string | null;
  origen: 'equipo' | 'servicio' | string;
  titulo: string | null;
  referencia: string | null;
  valorAnterior: string | null;
  valorNuevo: string | null;
  detalle: string | null;
  usuario: string | null;
}

export interface DocumentoServicio {
  idDocumento: number;
  nombreArchivo: string;
  tipo: string | null;
  version: number;
  fechaCarga: string | null;
}

/** Programación vigente de la OS (la que se arma en la intranet → Programación Operativa). */
export interface ProgramacionServicio {
  /** "PRG-2026-0012". */
  codigo: string;
  estado: 'pendiente_confirmacion' | 'confirmada' | string;
  estadoLabel: string;
  observaciones: string | null;
}

export type SituacionSsoma = 'conforme' | 'por_vencer' | 'incompleto' | 'pendiente' | 'bloqueado';

/** Integrante del equipo de trabajo. El motivo SSOMA solo viene para el propio técnico (esUsuario). */
export interface MiembroEquipoTrabajo {
  nombre: string;
  cargo: string | null;
  rol: 'principal' | 'apoyo' | string;
  esUsuario: boolean;
  ssomaActual: SituacionSsoma | null;
  motivoSsoma: string | null;
}

export interface EquipoServicio {
  idEquipo: number;
  codigoTw: string | null;
  marca: string | null;
  modelo: string | null;
  numeroSerie: string | null;
}

export interface ConceptoServicio {
  idConcepto: number;
  codigo: string | null;
  descripcion: string;
  alcance: string | null;
}

/** Respuesta del cliente a la programación, registrada desde la intranet. */
export interface RespuestaClienteServicio {
  id: number;
  canal: string;
  canalLabel: string;
  resultado: 'acepto' | 'pidio_reprogramar' | 'cancelo' | string;
  resultadoLabel: string;
  comentario: string | null;
  fechaRegistro: string | null;
  registradoPor: string | null;
}

export interface DetalleServicio {
  servicio: ServicioDetalle;
  alertas: AlertaServicio[];
  riesgos: RiesgoServicio[];
  repuestos: RepuestoServicio[];
  historial: HistorialServicio[];
  documentos: DocumentoServicio[];
  // Datos de Programación Operativa (opcionales: no vienen si el back aún no tiene el SP actualizado).
  programacion?: ProgramacionServicio | null;
  equipoTrabajo?: MiembroEquipoTrabajo[];
  equipos?: EquipoServicio[];
  conceptos?: ConceptoServicio[];
  respuestas?: RespuestaClienteServicio[];
}

export type CodigoManual = 'expediente' | 'epp' | 'materiales' | 'herramientas' | 'pesas_patron';
/** `aprobado` = pendiente que el jefe del área autorizó con su visto bueno ("Autorizado por el Jefe …"). */
export type EstadoItemChecklist = 'conforme' | 'aprobado' | 'pendiente' | 'bloqueado' | 'no_aplica' | 'opcional';

export interface ItemChecklist {
  codigo: string;
  nombre: string;
  tipo: 'manual' | 'automatico' | 'autorizacion';
  obligatorio: boolean;
  estado: EstadoItemChecklist;
  detalle: string | null;
  editable: boolean;
}

export interface AutorizacionSalida {
  estado: 'pendiente' | 'aprobada' | 'rechazada';
  jefe: string | null;
  comentario: string | null;
  solicitadaEn: string | null;
  resueltaEn: string | null;
}

/** Quién autoriza la salida según el área de la RQ (codigo null = la RQ no indica área: ambos encargados). */
export interface AreaAutorizaSalida {
  codigo: 'servicio_tecnico' | 'metrologia' | null;
  area: string | null;
  cargo: string | null;
  encargado: string | null;
}

export interface ChecklistSalida {
  idOs: number;
  numeroOs: string;
  cliente: string | null;
  fechaEjecucion: string | null;
  horaInicio: string | null;
  tecnico: string | null;
  estadoOs: string;
  items: ItemChecklist[];
  faltantes: string[];
  puedeIniciar: boolean;
  /** Todo cumplido o con el visto bueno vigente: "Todo conforme · Ya puedes iniciar el traslado a planta". Opcional: un back anterior no lo envía. */
  todoConforme?: boolean;
  saleConVistoBueno: boolean;
  puedeSolicitarAutorizacion: boolean;
  trasladoIniciado: boolean;
  autorizacion: AutorizacionSalida | null;
  areaAutoriza: AreaAutorizaSalida | null;
  /**
   * La salida se valida solo desde el día programado. `false` = aún no es el día: el detalle se ve, pero "Validar salida"
   * queda deshabilitado y `salidaMensaje` dice cuándo se habilita. Opcional: un back anterior no lo envía (se trata como habilitado).
   */
  salidaHabilitada?: boolean;
  salidaMensaje?: string | null;
}

/** Resultado de una acción: mensaje del back y el checklist ya actualizado. */
export interface ResultadoChecklist {
  mensaje: string;
  checklist: ChecklistSalida | null;
}

const rutaServicio = (idOs: number) => `/api/movil/servicios/${encodeURIComponent(String(idOs))}`;

export async function obtenerDetalleServicio(token: string, idOs: number, idProgramacion?: number | null): Promise<DetalleServicio> {
  if (entorno.usarMock) return mockPresalida.detalle(idOs);
  const r = await solicitar<DetalleServicio>(conVisita(rutaServicio(idOs), await resolverVisita(idOs, idProgramacion)), { token });
  if (idProgramacion === undefined) await adoptarVisita(idOs, r.datos?.servicio.idProgramacion);
  return r.datos!;
}

export async function obtenerChecklistSalida(token: string, idOs: number, idProgramacion?: number | null): Promise<ChecklistSalida> {
  if (entorno.usarMock) return mockPresalida.checklist(idOs);
  const r = await solicitar<ChecklistSalida>(conVisita(`${rutaServicio(idOs)}/checklist`, await resolverVisita(idOs, idProgramacion)), { token });
  return r.datos!;
}

/** HU-18: el detalle del servicio (cliente, contactos, equipos, documentos…) también se ve sin conexión con lo último guardado. */
export async function obtenerDetalleServicioConRespaldo(token: string, idUsuario: number, idOs: number, idProgramacion?: number | null): Promise<DetalleServicio> {
  if (entorno.usarMock) return obtenerDetalleServicio(token, idOs);
  try {
    return (await conRespaldoDeVisita(idUsuario, 'servicio.detalle', idOs, idProgramacion, (v) => obtenerDetalleServicio(token, idOs, v), (d) => d.servicio.idProgramacion)).datos;
  } catch (e) {
    // Sin señal y sin el detalle descargado: se arma con la fila de la agenda, que sí está en el teléfono (sin contactos, equipos ni documentos)
    if (e instanceof ErrorApi && e.estadoHttp === 0) {
      const visita = await resolverVisita(idOs, idProgramacion);
      const armado = await detalleDesdeAgenda(idUsuario, idOs, visita);
      if (armado) return armado;
    }
    throw e;
  }
}

/** El detalle del servicio armado solo con la fila de la agenda guardada en el teléfono. null si la orden no está en la agenda. */
async function detalleDesdeAgenda(idUsuario: number, idOs: number, idProgramacion: number | null): Promise<DetalleServicio | null> {
  const agenda = await leerRespaldo<ServicioProgramado[]>(idUsuario, 'servicios.todos').catch(() => null);
  const filas = (agenda ?? []).filter((x) => x.idOs === idOs);
  const a = filas.find((x) => (x.idProgramacion ?? null) === idProgramacion) ?? filas[0];
  if (!a) return null;
  return {
    servicio: {
      idOs,
      idProgramacion: a.idProgramacion ?? null,
      numeroOs: a.numeroOs,
      numeroRq: a.numeroRq,
      numeroOm: a.numeroOm,
      cliente: a.cliente,
      idTipoServicio: 0,
      tipoServicio: a.tipoServicio ?? null,
      fechaEjecucion: a.fechaEjecucion,
      horaInicio: a.horaInicio,
      horaFin: a.horaFin ?? null,
      estadoOs: a.estadoOs,
      sede: a.sede,
      direccion: null,
      contactoNombre: null,
      contactoCargo: null,
      contactoTelefono: null,
      responsable: a.responsable,
      clienteConfirmado: a.clienteConfirmado,
      estadoSsoma: a.estadoSsoma,
      objetivosTotal: a.objetivosTotal,
      notasOperativas: null,
    },
    alertas: [],
    riesgos: [],
    repuestos: [],
    historial: [],
    documentos: [],
  };
}

/** HU-18: el checklist de pre-salida (los formatos del servicio) también se ve sin conexión con lo último guardado; marcarlo sí exige conexión. */
export async function obtenerChecklistSalidaConRespaldo(token: string, idUsuario: number, idOs: number, idProgramacion?: number | null): Promise<ChecklistSalida> {
  if (entorno.usarMock) return obtenerChecklistSalida(token, idOs);
  try {
    return (await conRespaldoDeVisita(idUsuario, 'servicio.checklist', idOs, idProgramacion, (v) => obtenerChecklistSalida(token, idOs, v), () => null)).datos;
  } catch (e) {
    // Sin señal y sin el checklist descargado: se muestra vacío (la salida se valida con señal o con lo ya guardado)
    if (e instanceof ErrorApi && e.estadoHttp === 0) {
      const agenda = await leerRespaldo<ServicioProgramado[]>(idUsuario, 'servicios.todos').catch(() => null);
      const a = (agenda ?? []).find((x) => x.idOs === idOs);
      if (a) {
        return {
          idOs,
          numeroOs: a.numeroOs,
          cliente: a.cliente,
          fechaEjecucion: a.fechaEjecucion,
          horaInicio: a.horaInicio,
          tecnico: null,
          estadoOs: a.estadoOs,
          items: [],
          faltantes: [],
          puedeIniciar: false,
          saleConVistoBueno: false,
          puedeSolicitarAutorizacion: false,
          trasladoIniciado: a.estadoOs !== 'programada' && a.estadoOs !== 'reprogramada',
          autorizacion: null,
          areaAutoriza: null,
        };
      }
    }
    throw e;
  }
}

export async function marcarItemChecklist(
  token: string,
  idOs: number,
  codigo: CodigoManual,
  confirmado: boolean,
): Promise<ResultadoChecklist> {
  if (entorno.usarMock) return mockPresalida.marcar(idOs, codigo, confirmado);
  const r = await solicitar<ChecklistSalida>(conVisita(`${rutaServicio(idOs)}/checklist/${codigo}`, await visitaDe(idOs)), {
    token,
    metodo: 'PUT',
    cuerpo: { confirmado },
  });
  return { mensaje: r.mensaje, checklist: r.datos ?? null };
}

export async function solicitarAutorizacionSalida(token: string, idOs: number, motivo: string): Promise<ResultadoChecklist> {
  if (entorno.usarMock) return mockPresalida.solicitar(idOs);
  const r = await solicitar<ChecklistSalida>(conVisita(`${rutaServicio(idOs)}/solicitar-autorizacion`, await visitaDe(idOs)), {
    token,
    metodo: 'POST',
    cuerpo: { motivo: motivo.trim() || null },
  });
  return { mensaje: r.mensaje, checklist: r.datos ?? null };
}

export async function iniciarTraslado(token: string, idOs: number): Promise<ResultadoChecklist> {
  if (entorno.usarMock) return mockPresalida.iniciar(idOs);
  const r = await solicitar<ChecklistSalida>(conVisita(`${rutaServicio(idOs)}/iniciar-traslado`, await visitaDe(idOs)), { token, metodo: 'POST' });
  return { mensaje: r.mensaje, checklist: r.datos ?? null };
}
