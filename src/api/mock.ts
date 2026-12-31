import { ErrorApi } from './cliente';
import type { DatosIngreso, SesionIniciada } from './autenticacion';
import type { ItemCatalogo } from './catalogos';
import type { MisDatos } from './usuario';
import type { ResumenMenu } from './menu';
import type { AccionEvaluacion, Evaluacion, ResultadoCambioEvaluacion } from './evaluaciones';
import type {
  CapturaFotoEvaluacion,
  GuardarEspecificacionesEvaluacion,
  EtapaEvaluacion,
  GuardarCabeceraEvaluacion,
  GuardarEnsayosEvaluacion,
  GuardarVariablesEvaluacion,
  ResultadoFinalizarEquipo,
  ResultadoFotoEvaluacion,
  TrabajoEvaluacionEquipo,
} from './evaluacionEquipo';
import type {
  ChecklistSalida,
  CodigoManual,
  DetalleServicio,
  FiltroServicios,
  ItemChecklist,
  ResultadoChecklist,
  ServicioProgramado,
} from './servicios';

/**
 * Modo demo (EXPO_PUBLIC_USE_MOCK=true): la app funciona sin backend para revisar
 * pantallas en un APK. Reproduce las reglas reales del login:
 *   - usuario de prueba: tecnico.demo / Demo1234
 *   - usuario con cambio obligatorio: tecnico.nuevo / Temporal1
 *   - Jefe de Metrología: jefe.met · Jefe de Servicio Técnico: jefe.st · Jefe de Operaciones: jefe.ops (todos / Demo1234; menú de Jefatura único, HU-28)
 *   - con correo: se rechaza (solo usuario)
 */
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

const usuarios: Record<
  string,
  { contrasena: string; nombre: string; apellido: string; forzar: boolean; cargo: string; area: string; rol?: string }
> = {
  'tecnico.demo': { contrasena: 'Demo1234', nombre: 'Carlos', apellido: 'Quispe', forzar: false, cargo: 'tecnico_campo', area: 'servicio_tecnico' },
  'tecnico.nuevo': { contrasena: 'Temporal1', nombre: 'Lucía', apellido: 'Huamán', forzar: true, cargo: 'tecnico_campo', area: 'servicio_tecnico' },
  'jefe.ops': { contrasena: 'Demo1234', nombre: 'Manuel', apellido: 'Rojas', forzar: false, cargo: 'Jefe de Operaciones', area: 'operaciones', rol: 'supervisor' },
  'jefe.met': { contrasena: 'Demo1234', nombre: 'Ana', apellido: 'Torres', forzar: false, cargo: 'Jefe de Metrología', area: 'metrologia', rol: 'supervisor' },
  // Jefe de Servicio Técnico: en Servicio Técnico y Metrología manda el ROL (Supervisor / Administrador = Jefatura; Usuario / Visor = campo)
  'jefe.st': { contrasena: 'Demo1234', nombre: 'Carlos', apellido: 'Mendoza', forzar: false, cargo: 'jefe_servicio_tecnico', area: 'servicio_tecnico', rol: 'supervisor' },
  // Usuario de Metrología con rol Usuario: va al menú de campo (hace las OM)
  'metrologo.demo': { contrasena: 'Demo1234', nombre: 'Rosa', apellido: 'Vega', forzar: false, cargo: 'tecnico_metrologia', area: 'metrologia', rol: 'usuario' },
};

export const mockAutenticacion = {
  async iniciarSesion(datos: DatosIngreso): Promise<SesionIniciada> {
    await esperar(700);
    const usuario = datos.usuario.trim().toLowerCase();
    if (usuario.includes('@')) {
      throw new ErrorApi('Ingresa con tu usuario, no con tu correo. Si no lo tienes, pídeselo a tu jefe.', 401, 1);
    }
    const u = usuarios[usuario];
    if (!u || u.contrasena !== datos.contrasena) {
      throw new ErrorApi('Usuario o contraseña incorrectos.', 401, 1);
    }
    return {
      token: `mock-${usuario}-${Date.now()}`,
      expiraEn: new Date(Date.now() + 12 * 3600 * 1000),
      usuario: {
        idUsuario: usuario === 'tecnico.demo' ? 101 : usuario === 'jefe.met' ? 202 : usuario === 'jefe.ops' ? 203 : usuario === 'jefe.st' ? 204 : 102,
        usuario,
        nombre: u.nombre,
        apellido: u.apellido,
        cargo: u.cargo,
        area: u.area,
        rolSistema: u.rol ?? 'usuario',
        forzarCambioContrasena: u.forzar,
      },
    };
  },

  async cerrarSesion(): Promise<void> {
    await esperar(300);
  },

  async cambiarContrasena(actual: string, nueva: string): Promise<string> {
    await esperar(600);
    if (actual === nueva) throw new ErrorApi('La nueva contraseña debe ser distinta de la actual.', 400, 1);
    return 'Contraseña actualizada correctamente.';
  },
};

/** Usuario de la sesión demo (mismos campos que GET api/autenticacion/me). */
export const mockUsuario = {
  async misDatos(): Promise<MisDatos> {
    await esperar(400);
    return {
      idUsuario: 101,
      nombre: 'Carlos',
      apellido: 'Quispe',
      correo: 'cquispe@totalweight.com',
      rolSistema: 'usuario',
      rolSistemaLabel: 'Usuario',
      area: 'servicio_tecnico',
      forzarCambioContrasena: false,
    };
  },
};

/** Catálogos de ejemplo, copiados de tabla_maestra (total_weight_stg). */
const catalogos: Record<string, ItemCatalogo[]> = {
  AREA_USUARIO: [
    { id: 1, nombre: 'Gerencia', codigo: 'gerencia' },
    { id: 2, nombre: 'Comercial', codigo: 'comercial' },
    { id: 3, nombre: 'Metrología', codigo: 'metrologia' },
    { id: 4, nombre: 'Operaciones', codigo: 'operaciones' },
    { id: 5, nombre: 'Servicio Técnico', codigo: 'servicio_tecnico' },
    { id: 6, nombre: 'Administración', codigo: 'administracion' },
    { id: 7, nombre: 'SSOMA', codigo: 'ssoma' },
    { id: 8, nombre: 'TI', codigo: 'ti' },
  ],
  CARGO_USUARIO: [
    { id: 6, nombre: 'Metrólogo', codigo: 'metrologo' },
    { id: 7, nombre: 'Metrólogo Jr.', codigo: 'metrologo_jr' },
    { id: 10, nombre: 'Jefe de Servicio Técnico', codigo: 'jefe_servicio_tecnico' },
    { id: 11, nombre: 'Técnico de Campo', codigo: 'tecnico_campo' },
    { id: 12, nombre: 'Técnico de Campo Jr.', codigo: 'tecnico_campo_jr' },
  ],
};

export const mockCatalogos = {
  async obtener(nombre: string): Promise<ItemCatalogo[]> {
    await esperar(300);
    const items = catalogos[nombre];
    if (!items) throw new ErrorApi(`Catálogo no encontrado: ${nombre}`, 404, 1);
    return items;
  },
};

/** Menú principal (mismos campos que GET api/movil/menu/resumen). */
export const mockMenu = {
  async resumen(): Promise<ResumenMenu> {
    await esperar(500);
    const hoy = new Date();
    const fecha = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
    return {
      serviciosAsignados: 4,
      serviciosHoy: 3,
      proximoServicio: {
        idOs: 1,
        numero: 'OS-000791',
        cliente: 'Alicorp S.A.A.',
        sede: 'Planta Cliente',
        distrito: 'Callao',
        tipoServicio: 'Calibración',
        fechaEjecucion: fecha,
        horaInicio: '08:30',
        estado: 'programada',
      },
      // Mismos números que mockViaticos (HU-25/26)
      viaticosSaldoPorRendir: 182.5,
      viaticosActivos: 1,
      gastosEnRevision: 25,
      gastosEnRevisionCantidad: 1,
    };
  },
};

/** Agenda demo (mismos campos que GET api/movil/servicios). */
function fechaRelativa(dias: number): string {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const serviciosDemo = (): ServicioProgramado[] => [
  {
    idOs: 791, numeroOs: 'OS-000791', numeroRq: 'RQ-000245', numeroOm: null, cliente: 'Alicorp S.A.A.',
    fechaEjecucion: fechaRelativa(0), horaInicio: '08:30', estadoOs: 'programada', sede: 'Planta Cliente',
    responsable: 'Jhonny Iparraguirre', objetivosTotal: 8, objetivosCompletados: 0, clienteConfirmado: true,
    estadoSsoma: 'habilitado', alertasPredictivas: 1, alertaPredictiva: 'Tráfico alto en ruta',
    estadoGeneral: 'LISTO', motivoBloqueo: null,
    horaFin: '12:30', tipoServicio: 'Calibración', numeroTecnicos: 2,
  },
  {
    idOs: 799, numeroOs: 'OS-000799', numeroRq: 'RQ-000250', numeroOm: 'OM-000332', cliente: 'Aceros Arequipa',
    fechaEjecucion: fechaRelativa(0), horaInicio: '11:00', estadoOs: 'programada', sede: 'Planta Cliente',
    responsable: 'Carlos Medina', objetivosTotal: 5, objetivosCompletados: 0, clienteConfirmado: false,
    estadoSsoma: 'pendiente', alertasPredictivas: 0, estadoGeneral: 'LISTO', motivoBloqueo: null,
    horaFin: '14:00', tipoServicio: 'Mantenimiento Preventivo', numeroTecnicos: 1,
  },
  {
    idOs: 812, numeroOs: 'OS-000812', numeroRq: 'RQ-000251', numeroOm: null, cliente: 'Machu Picchu Foods',
    fechaEjecucion: fechaRelativa(0), horaInicio: '15:00', estadoOs: 'programada', sede: 'Planta Principal',
    responsable: 'Carlos Quispe', objetivosTotal: 3, objetivosCompletados: 0, clienteConfirmado: true,
    estadoSsoma: 'pendiente', alertasPredictivas: 0, estadoGeneral: 'BLOQUEADO', motivoBloqueo: 'Falta el visto bueno del Jefe de Servicio Técnico.',
    horaFin: '17:00', tipoServicio: 'Calibración', numeroTecnicos: 2,
  },
  {
    idOs: 820, numeroOs: 'OS-000820', numeroRq: 'RQ-000260', numeroOm: null, cliente: 'Las Bambas',
    fechaEjecucion: fechaRelativa(1), horaInicio: '09:00', estadoOs: 'programada', sede: 'Planta Norte',
    responsable: 'Carlos Quispe', objetivosTotal: 4, objetivosCompletados: 0, clienteConfirmado: false,
    estadoSsoma: 'habilitado', alertasPredictivas: 0, estadoGeneral: 'PENDIENTE', motivoBloqueo: null,
    horaFin: '12:00', tipoServicio: 'Verificación', numeroTecnicos: 1,
  },
];

export const mockServicios = {
  async programados(filtro: FiltroServicios, busqueda: string): Promise<ServicioProgramado[]> {
    await esperar(500);
    const hoy = fechaRelativa(0);
    const texto = busqueda.trim().toLowerCase();
    return serviciosDemo().filter((s) => {
      const pasaFiltro =
        filtro === 'todos' ||
        (filtro === 'hoy' && s.fechaEjecucion === hoy) ||
        (filtro === 'pendientes' && s.estadoGeneral === 'PENDIENTE') ||
        (filtro === 'en_ejecucion' && ['en_ruta', 'en_ejecucion', 'pausada'].includes(s.estadoOs));
      const pasaBusqueda =
        !texto ||
        [s.numeroOs, s.numeroRq, s.numeroOm, s.cliente].some((v) => (v ?? '').toLowerCase().includes(texto));
      return pasaFiltro && pasaBusqueda;
    });
  },
};

/**
 * HU-04 (modo demo): detalle y checklist de pre-salida. Reproduce las reglas del back
 * (ReglasChecklistSalida) en memoria; el visto bueno del jefe se simula 2 s después de pedirlo.
 */
const presalidaDemo = new Map<
  number,
  { manuales: Record<CodigoManual, boolean>; autorizacion: 'pendiente' | 'aprobada' | null; estadoOs: string }
>();

function estadoDemo(idOs: number) {
  let e = presalidaDemo.get(idOs);
  if (!e) {
    e = {
      manuales: { expediente: false, epp: false, materiales: false, herramientas: false, pesas_patron: false },
      autorizacion: null,
      estadoOs: 'programada',
    };
    presalidaDemo.set(idOs, e);
  }
  return e;
}

/** Área que autoriza según la RQ (demo: las OS pares son de Metrología; el resto, de Servicio Técnico). */
function areaDemo(idOs: number) {
  return idOs % 2 === 0
    ? { codigo: 'metrologia' as const, area: 'Metrología', cargo: 'Jefe de Metrología', encargado: 'Mónica Paredes' }
    : { codigo: 'servicio_tecnico' as const, area: 'Servicio Técnico', cargo: 'Jefe de Servicio Técnico', encargado: 'Jorge Salas' };
}

/** Misma regla del back: la salida se valida desde el día programado (antes se ve el detalle, pero no se valida). */
function salidaDemo(idOs: number): { habilitada: boolean; mensaje: string | null } {
  const s = serviciosDemo().find((x) => x.idOs === idOs) ?? serviciosDemo()[0];
  const e = estadoDemo(idOs);
  const fecha = s.fechaEjecucion;
  if (e.estadoOs !== 'programada' || !fecha || fecha <= fechaRelativa(0)) return { habilitada: true, mensaje: null };
  const [a, m, d] = fecha.split('-');
  return { habilitada: false, mensaje: `Aún no es el día del servicio. Podrás validar la salida el ${d}/${m}/${a}.` };
}

function horaDemo(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function checklistDemo(idOs: number): ChecklistSalida {
  const s = serviciosDemo().find((x) => x.idOs === idOs) ?? serviciosDemo()[0];
  const e = estadoDemo(idOs);
  const area = areaDemo(idOs);
  const salida = salidaDemo(idOs);
  const editable = e.estadoOs === 'programada' && salida.habilitada;
  const manual = (codigo: CodigoManual, nombre: string): ItemChecklist => ({
    codigo, nombre, tipo: 'manual', obligatorio: true, estado: e.manuales[codigo] ? 'conforme' : 'pendiente', detalle: null, editable,
  });
  const items: ItemChecklist[] = [
    manual('expediente', 'Expediente revisado'),
    { codigo: 'cliente_confirmo', nombre: 'Cliente confirmó visita', tipo: 'automatico', obligatorio: true,
      estado: s.clienteConfirmado ? 'conforme' : 'pendiente', detalle: null, editable: false },
    { codigo: 'ssoma', nombre: 'SSOMA completo', tipo: 'automatico', obligatorio: true,
      estado: s.estadoSsoma === 'habilitado' ? 'conforme' : 'pendiente', detalle: null, editable: false },
    { codigo: 'oc', nombre: 'OC cargada', tipo: 'automatico', obligatorio: false, estado: 'conforme', detalle: null, editable: false },
    manual('epp', 'EPP revisado'),
    manual('materiales', 'Materiales e insumos'),
    manual('herramientas', 'Herramientas listas'),
    manual('pesas_patron', 'Pesas patrón asignadas'),
    { codigo: 'repuestos', nombre: 'Repuestos asignados', tipo: 'automatico', obligatorio: true,
      estado: 'pendiente', detalle: '1 de 2 repuestos sin asignar.', editable: false },
    { codigo: 'alerta', nombre: 'Alerta predictiva', tipo: 'automatico', obligatorio: true,
      estado: s.alertasPredictivas > 0 ? 'bloqueado' : 'conforme', detalle: null, editable: false },
    { codigo: 'visto_bueno', nombre: `Visto bueno ${area.cargo}`, tipo: 'autorizacion', obligatorio: false,
      estado: e.autorizacion === 'aprobada' ? 'conforme' : e.autorizacion === 'pendiente' ? 'pendiente' : 'opcional',
      detalle: e.autorizacion === 'aprobada' ? `${area.encargado} · ${horaDemo()} · Condición: revisar repuestos en planta` : e.autorizacion === 'pendiente'
        ? `Solicitud enviada al ${area.cargo} (${area.encargado}): esperando respuesta.`
        : `Lo marca el ${area.cargo} desde la intranet. Solo hace falta si quedan pendientes.`,
      editable: false },
  ];
  const faltantes = items.filter((i) => i.obligatorio && (i.estado === 'pendiente' || i.estado === 'bloqueado')).map((i) => i.nombre);
  const puedeIniciar = editable && e.autorizacion === 'aprobada'; // la aprobación de Jefatura es siempre obligatoria
  // Con el visto bueno vigente, lo obligatorio que seguía pendiente/bloqueado pasa a APROBADO ("Autorizado por el Jefe …").
  if (e.autorizacion === 'aprobada') {
    for (const i of items) {
      if (i.obligatorio && (i.estado === 'pendiente' || i.estado === 'bloqueado')) {
        i.estado = 'aprobado';
        i.detalle = `Autorizado por ${area.cargo}`;
      }
    }
  }
  return {
    idOs, numeroOs: s.numeroOs, cliente: s.cliente, fechaEjecucion: s.fechaEjecucion, horaInicio: s.horaInicio,
    tecnico: s.responsable, estadoOs: e.estadoOs, items, faltantes, puedeIniciar,
    todoConforme: puedeIniciar,
    saleConVistoBueno: puedeIniciar,
    puedeSolicitarAutorizacion: editable && e.autorizacion === null,
    trasladoIniciado: e.estadoOs === 'en_ruta',
    autorizacion: e.autorizacion ? { estado: e.autorizacion, jefe: e.autorizacion === 'aprobada' ? area.encargado : null,
      comentario: null, solicitadaEn: new Date().toISOString(), resueltaEn: null } : null,
    areaAutoriza: area,
    salidaHabilitada: salida.habilitada,
    salidaMensaje: salida.mensaje,
  };
}

export const mockPresalida = {
  async detalle(idOs: number): Promise<DetalleServicio> {
    await esperar(400);
    const s = serviciosDemo().find((x) => x.idOs === idOs) ?? serviciosDemo()[0];
    // Igual que el back (HU-03): el detalle de un servicio BLOQUEADO no se entrega hasta que se levante el motivo.
    if (s.estadoGeneral === 'BLOQUEADO') {
      throw new ErrorApi(
        `Servicio bloqueado: ${s.motivoBloqueo ?? 'Servicio bloqueado'}. El detalle se habilita cuando se levante el motivo.`,
        400,
        1,
      );
    }
    return {
      servicio: {
        idOs: s.idOs, numeroOs: s.numeroOs, numeroRq: s.numeroRq, numeroOm: s.numeroOm, cliente: s.cliente,
        idTipoServicio: 1, tipoServicio: s.tipoServicio ?? null, fechaEjecucion: s.fechaEjecucion,
        horaInicio: s.horaInicio, horaFin: s.horaFin ?? null, duracionHoras: 4, estadoOs: estadoDemo(idOs).estadoOs, sede: s.sede, direccion: 'Av. Argentina 4793, Callao',
        contactoNombre: 'Carlos Mendoza', contactoCargo: 'Jefe de Mantenimiento', contactoTelefono: '+51 987 654 321',
        responsable: s.responsable, clienteConfirmado: s.clienteConfirmado, estadoSsoma: s.estadoSsoma,
        objetivosTotal: s.objetivosTotal, notasOperativas: null,
      },
      alertas: s.alertasPredictivas > 0
        ? [{ idAlerta: 1, tipo: 'Desgaste proyectado por uso acumulado', prioridad: 'Alta', equipo: 'EQ-1001 · Mettler Toledo IND780',
             descripcion: 'Alta probabilidad de desgaste del rodamiento principal según histórico de fallas del modelo y condiciones de operación.',
             fechaGeneracion: new Date().toISOString() }]
        : [],
      riesgos: [
        { idRiesgo: 1, nombre: 'Carga suspendida', codigo: 'CARGA_SUSPENDIDA', icono: 'alerta', observacion: null },
        { idRiesgo: 2, nombre: 'Superficies calientes', codigo: 'SUPERFICIE_CALIENTE', icono: 'fuego', observacion: null },
      ],
      repuestos: [
        { idItem: 1, descripcion: 'Kit de sellos IND780 (REP-00882)', asignado: true },
        { idItem: 2, descripcion: 'Celda de carga PDX 30t', asignado: false },
      ],
      historial: [
        { fecha: '2026-10-22T10:15:00', origen: 'servicio', titulo: 'Respuesta del cliente', referencia: null,
          valorAnterior: 'pendiente_confirmacion', valorNuevo: 'confirmada', detalle: 'Aceptó la programación', usuario: 'Mónica Paredes' },
        { fecha: '2026-03-03T15:30:00', origen: 'equipo', titulo: 'Celda de carga', referencia: 'EQ-1001 · Mettler Toledo IND780',
          valorAnterior: 'PDX 30t (serie A1)', valorNuevo: 'PDX 30t (serie B7)', detalle: 'Cambio de celda', usuario: 'Admin TW' },
        { fecha: '2025-10-15T10:00:00', origen: 'equipo', titulo: 'Calibración', referencia: 'EQ-1001 · Mettler Toledo IND780',
          valorAnterior: 'Vence 15/10/2025', valorNuevo: 'Vence 15/10/2026', detalle: 'Calibración anual', usuario: 'Admin TW' },
      ],
      documentos: [
        { idDocumento: 1, nombreArchivo: 'Mettler Toledo IND780 - Manual Técnico v2.4.pdf', tipo: 'Manual', version: 1, fechaCarga: null },
      ],
      // Lo que se registró en la intranet (Programación Operativa)
      programacion: {
        codigo: 'PRG-2026-0012', estado: s.clienteConfirmado ? 'confirmada' : 'pendiente_confirmacion',
        estadoLabel: s.clienteConfirmado ? 'Programado' : 'Pendiente confirmación cliente',
        observaciones: 'Ingresar por la puerta 3 y coordinar con seguridad industrial.',
      },
      equipoTrabajo: [
        { nombre: s.responsable ?? 'Técnico', cargo: 'Técnico de Campo', rol: 'principal', esUsuario: true,
          ssomaActual: s.estadoSsoma === 'habilitado' ? 'conforme' : 'por_vencer',
          motivoSsoma: s.estadoSsoma === 'habilitado' ? null : 'El SCTR vence el 30/11/2026; coordina su renovación con SSOMA.' },
        ...(s.numeroTecnicos && s.numeroTecnicos > 1
          ? [{ nombre: 'Luis Rojas', cargo: 'Técnico de Campo', rol: 'apoyo', esUsuario: false, ssomaActual: 'conforme' as const, motivoSsoma: null }]
          : []),
      ],
      equipos: [
        { idEquipo: 1001, codigoTw: 'EQ-1001', marca: 'Mettler Toledo', modelo: 'IND780', numeroSerie: 'B7-2210' },
        { idEquipo: 1002, codigoTw: 'EQ-1002', marca: 'Mettler Toledo', modelo: 'PBK989', numeroSerie: 'C4-8815' },
      ],
      conceptos: [
        { idConcepto: 1, codigo: 'CAL-001', descripcion: 'Calibración de balanza de plataforma', alcance: '0 – 30 t' },
        { idConcepto: 2, codigo: 'MAN-002', descripcion: 'Mantenimiento preventivo de celdas de carga', alcance: null },
      ],
      respuestas: s.clienteConfirmado
        ? [{ id: 1, canal: 'correo', canalLabel: 'Correo', resultado: 'acepto', resultadoLabel: 'Aceptó la programación',
             comentario: 'Confirma la visita y el horario.', fechaRegistro: '2026-10-22T10:15:00', registradoPor: 'Mónica Paredes' }]
        : [],
    };
  },
  async checklist(idOs: number): Promise<ChecklistSalida> {
    await esperar(300);
    return checklistDemo(idOs);
  },
  async marcar(idOs: number, codigo: CodigoManual, confirmado: boolean): Promise<ResultadoChecklist> {
    await esperar(250);
    const salida = salidaDemo(idOs);
    if (!salida.habilitada) throw new ErrorApi(salida.mensaje ?? 'Aún no es el día del servicio.', 400, 1);
    estadoDemo(idOs).manuales[codigo] = confirmado;
    return { mensaje: confirmado ? 'Confirmado.' : 'Desmarcado.', checklist: checklistDemo(idOs) };
  },
  async solicitar(idOs: number): Promise<ResultadoChecklist> {
    await esperar(400);
    const salida = salidaDemo(idOs);
    if (!salida.habilitada) throw new ErrorApi(salida.mensaje ?? 'Aún no es el día del servicio.', 400, 1);
    const e = estadoDemo(idOs);
    e.autorizacion = 'pendiente';
    setTimeout(() => { e.autorizacion = 'aprobada'; }, 2000);
    const c = checklistDemo(idOs);
    return { mensaje: `Solicitud enviada a ${c.areaAutoriza?.encargado} (${c.areaAutoriza?.cargo}).`, checklist: c };
  },
  async iniciar(idOs: number): Promise<ResultadoChecklist> {
    await esperar(400);
    const c = checklistDemo(idOs);
    if (!c.puedeIniciar) throw new ErrorApi(c.salidaMensaje ?? `No puedes iniciar el traslado. Faltan: ${c.faltantes.join(', ')}.`, 400, 1);
    estadoDemo(idOs).estadoOs = 'en_ruta';
    return { mensaje: 'Traslado iniciado. ¡Buen viaje!', checklist: checklistDemo(idOs) };
  },
};

/** M18 (modo demo): evaluaciones del técnico en memoria; Iniciar y Finalizar cambian su estado (finalizada sale de la lista). */
const evaluacionesDemo: Evaluacion[] = [
  {
    idEvaluacion: 9001, numeroEvaluacion: 'EV-0001-2026', numeroRq: 'RQ-000250', cliente: 'Alicorp S.A.A.', sede: 'Planta Callao', direccion: 'Av. Argentina 4793, Callao',
    recojoEquipos: false, fechaEvaluacion: fechaRelativa(0), estado: 'programada', rol: 'responsable', responsable: 'Carlos Quispe', apoyo: 'Luis Ramos',
    observaciones: 'Revisar el estado de las celdas y el indicador antes de cotizar.', iniciadaEn: null,
    equipos: [
      { idEquipo: 1, codigoTw: 'TW-0101', codigoCliente: 'BAL-14', nombre: 'Balanza de plataforma', marca: 'Mettler Toledo', modelo: 'IND231', numSerie: 'B123456' },
      { idEquipo: 2, codigoTw: 'TW-0102', codigoCliente: null, nombre: 'Balanza de mesa', marca: 'Ohaus', modelo: 'Ranger 3000', numSerie: null },
    ],
  },
  {
    idEvaluacion: 9002, numeroEvaluacion: 'EV-0002-2026', numeroRq: 'RQ-000251', cliente: 'Backus y Johnston', sede: 'Planta Ate', direccion: null,
    recojoEquipos: true, fechaEvaluacion: fechaRelativa(3), estado: 'programada', rol: 'apoyo', responsable: 'Jhonny Iparraguirre', apoyo: 'Carlos Quispe',
    observaciones: null, iniciadaEn: null,
    equipos: [{ idEquipo: 3, codigoTw: 'TW-0230', codigoCliente: 'CAM-02', nombre: 'Balanza de camiones', marca: 'Cardinal', modelo: null, numSerie: 'C778' }],
  },
];

export const mockEvaluaciones = {
  async listar(): Promise<Evaluacion[]> {
    await esperar(400);
    return evaluacionesDemo.map((e) => ({ ...e }));
  },
  async cambiar(idEvaluacion: number, accion: AccionEvaluacion): Promise<ResultadoCambioEvaluacion> {
    await esperar(300);
    const i = evaluacionesDemo.findIndex((e) => e.idEvaluacion === idEvaluacion);
    if (i < 0) throw new ErrorApi('La evaluación ya no está asignada a tu usuario.', 400, 1);
    if (accion === 'iniciar') {
      evaluacionesDemo[i] = { ...evaluacionesDemo[i], estado: 'en_ejecucion', iniciadaEn: new Date().toISOString().slice(0, 19) };
      return { idEvaluacion, estado: 'en_ejecucion' };
    }
    if (evaluacionesDemo[i].estado !== 'en_ejecucion') throw new ErrorApi('Primero inicia la evaluación.', 400, 1);
    evaluacionesDemo.splice(i, 1);
    return { idEvaluacion, estado: 'finalizada' };
  },
};

/** M18 (modo demo): trabajo por equipo de una evaluación, en memoria. */
interface EstadoEquipoEval {
  variables: GuardarVariablesEvaluacion | null;
  especificaciones: GuardarEspecificacionesEvaluacion | null;
  ensayos: GuardarEnsayosEvaluacion | null;
  cabecera: GuardarCabeceraEvaluacion | null;
  fotos: Set<string>;
  informeNumero: string | null;
}
const equiposEvalDemo = new Map<string, EstadoEquipoEval>();
const CODIGOS_FOTO_DEMO: [string, string, string, boolean][] = [
  ['placa', 'Placa de identificación', 'Especificaciones del equipo', true],
  ['inicial', 'Estado inicial', 'Cómo llegó el equipo', true],
  ['desmontaje', 'Desmontaje', 'Partes desmontadas', false],
  ['abierto', 'Interior', 'Interior del equipo', false],
  ['prueba', 'Prueba', 'Equipo con pesas patrón', false],
  ['final', 'Final', 'Estado final', false],
];
function estadoEquipoEvaluacion(idEvaluacion: number, idEquipo: number): EstadoEquipoEval {
  const k = `${idEvaluacion}.${idEquipo}`;
  let s = equiposEvalDemo.get(k);
  if (!s) {
    s = { variables: null, especificaciones: null, ensayos: null, cabecera: null, fotos: new Set(), informeNumero: null };
    equiposEvalDemo.set(k, s);
  }
  return s;
}
function etapasDemo(s: EstadoEquipoEval): EtapaEvaluacion[] {
  const fotosOk = CODIGOS_FOTO_DEMO.filter((c) => c[3]).every((c) => s.fotos.has(c[0]));
  return [
    { codigo: 'variables', nombre: 'Variables ambientales', estado: s.variables ? 'conforme' : 'pendiente', detalle: null },
    { codigo: 'fotos', nombre: 'Registro fotográfico', estado: fotosOk ? 'conforme' : 'pendiente', detalle: fotosOk ? null : 'Faltan las fotos obligatorias (*).' },
    s.variables
      ? { codigo: 'ensayos', nombre: 'Ensayos y Calibración', estado: s.ensayos?.finalizar ? 'conforme' : 'pendiente', detalle: null }
      : { codigo: 'ensayos', nombre: 'Ensayos y Calibración', estado: 'bloqueado', detalle: 'Guarda primero las variables ambientales.' },
    { codigo: 'cabecera', nombre: 'Cabecera del informe', estado: s.cabecera?.condiciones.fechaEvaluacion && s.cabecera.condiciones.fuente !== null && s.cabecera.condiciones.enciende !== null && s.cabecera.condiciones.pesa !== null ? 'conforme' : 'pendiente', detalle: null },
  ];
}

export const mockEvaluacionEquipo = {
  async obtener(idEvaluacion: number, idEquipo: number): Promise<TrabajoEvaluacionEquipo> {
    await esperar(300);
    const ev = evaluacionesDemo.find((e) => e.idEvaluacion === idEvaluacion);
    const eq = ev?.equipos.find((q) => q.idEquipo === idEquipo);
    if (!ev || !eq) throw new ErrorApi('El equipo ya no está en esta evaluación.', 400, 1);
    const s = estadoEquipoEvaluacion(idEvaluacion, idEquipo);
    return {
      evaluacion: { idEvaluacion, numeroEvaluacion: ev.numeroEvaluacion, estado: ev.estado },
      equipo: {
        ...eq,
        clase: 'III',
        capacidadMax: s.especificaciones?.capMax ?? 150,
        d: s.especificaciones?.d ?? 0.05,
        e: s.especificaciones?.e ?? 0.05,
        especificacionesOriginales: s.especificaciones ? { capacidadMax: 150, d: 0.05, e: 0.05 } : null,
        ajuste: s.especificaciones ? { motivo: s.especificaciones.motivo ?? null, por: 'Tú (demo)', en: new Date().toISOString().slice(0, 19) } : null,
      },
      etapas: etapasDemo(s),
      variables: s.variables,
      ensayos: s.ensayos
        ? {
            pesaje: s.ensayos.pesaje.map((f) => ({ ...f, error: f.indicacion === null ? null : f.indicacion - f.carga, emp: 0.1, resultado: 'conforme' as const })),
            excentricidad: s.ensayos.excentricidad,
            formaPlato: s.ensayos.forma ?? 'rectangular',
            critico: false,
            motivoCritico: null,
          }
        : null,
      cabecera: s.cabecera,
      tipoEquipo: s.cabecera?.tipoEquipo ?? s.ensayos?.tipoEquipo ?? null,
      tipoEquipoSugerido: 'plataforma',
      cantidadCeldas: s.cabecera?.cantidadCeldas ?? s.ensayos?.cantidadCeldas ?? null,
      fotos: {
        evidencias: CODIGOS_FOTO_DEMO.map(([codigo, nombre, descripcion, obligatoria]) => ({
          codigo, nombre, descripcion, obligatoria, estado: s.fotos.has(codigo) ? 'aprobada' : 'pendiente', idEvidencia: s.fotos.has(codigo) ? 1 : null, capturadaEn: null,
        })),
        adicionales: 0,
      },
      informe: { generado: s.informeNumero !== null, numero: s.informeNumero, generadoEn: s.informeNumero ? new Date().toISOString().slice(0, 19) : null },
    };
  },
  async guardarVariables(idEvaluacion: number, idEquipo: number, v: GuardarVariablesEvaluacion): Promise<void> {
    await esperar(250);
    estadoEquipoEvaluacion(idEvaluacion, idEquipo).variables = v;
  },
  async guardarEspecificaciones(idEvaluacion: number, idEquipo: number, g: GuardarEspecificacionesEvaluacion): Promise<void> {
    await esperar(250);
    const s = estadoEquipoEvaluacion(idEvaluacion, idEquipo);
    const igual = g.capMax === 150 && g.d === 0.05 && g.e === 0.05;
    if (!igual && (g.motivo ?? '').trim().length < 3) throw new ErrorApi('Indica el motivo del cambio (mínimo 3 caracteres).', 400, 1);
    s.especificaciones = igual ? null : g;
    if (s.ensayos) s.ensayos = { ...s.ensayos, finalizar: false }; // los ensayos se reabren: hay que volver a guardarlos
  },
  async guardarEnsayos(idEvaluacion: number, idEquipo: number, g: GuardarEnsayosEvaluacion): Promise<void> {
    await esperar(250);
    const s = estadoEquipoEvaluacion(idEvaluacion, idEquipo);
    if (!s.variables) throw new ErrorApi('Primero guarda las variables ambientales.', 400, 1);
    s.ensayos = g;
  },
  async guardarCabecera(idEvaluacion: number, idEquipo: number, c: GuardarCabeceraEvaluacion): Promise<void> {
    await esperar(250);
    estadoEquipoEvaluacion(idEvaluacion, idEquipo).cabecera = c;
  },
  async capturarFoto(idEvaluacion: number, idEquipo: number, c: CapturaFotoEvaluacion): Promise<ResultadoFotoEvaluacion> {
    await esperar(500);
    estadoEquipoEvaluacion(idEvaluacion, idEquipo).fotos.add(c.codigo);
    return { idEvidencia: 1, estado: 'aprobada', motivoRechazo: null };
  },
  async informePdf(): Promise<string> {
    throw new ErrorApi('El informe en PDF se genera en el servidor: no está disponible en el modo demo.', 400, 1);
  },
  async finalizar(idEvaluacion: number, idEquipo: number): Promise<ResultadoFinalizarEquipo> {
    await esperar(500);
    const s = estadoEquipoEvaluacion(idEvaluacion, idEquipo);
    const faltan = etapasDemo(s).filter((e) => e.estado !== 'conforme');
    if (faltan.length > 0) throw new ErrorApi(`No es posible finalizar el equipo. Pendientes: ${faltan.map((e) => e.nombre).join(', ')}.`, 400, 1);
    s.informeNumero = `IE-${String(idEquipo).padStart(4, '0')}-2026`;
    return { generado: true, numero: s.informeNumero };
  },
};
