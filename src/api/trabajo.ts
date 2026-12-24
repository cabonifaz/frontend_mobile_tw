import { ErrorApi, solicitar, type EnvioDiferido } from './cliente';
import { equipoEnEjecucionLocal } from './estadoLocal';
import { entorno } from '@/config/entorno';
import { conRespaldo, leerRespaldo, type ConRespaldo } from './respaldo';
import type { Objetivos } from './ruta';

/**
 * HU-08 y HU-09 — Trabajo en el equipo y variables ambientales.
 *   GET api/movil/servicios/{idOs}/equipos/{idOsEquipo}/trabajo               → SP_ObtenerTrabajoEquipoMovil
 *   PUT api/movil/servicios/{idOs}/equipos/{idOsEquipo}/variables-ambientales → SP_GuardarVariablesAmbientalesMovil (devuelve el trabajo actualizado)
 * El back decide todo (Hard Stop, estado del equipo, tipo de orden OS/OM según la RQ, bloqueo de Ensayos): la app solo muestra.
 */

/**
 * no_conforme = Ensayos finalizados con error crítico y NADIE notificado: bloquea el cierre (HU-16).
 * notificado  = Ensayos con lecturas fuera de EMP y el encargado ya fue avisado: cuenta como resuelto y deja generar el informe.
 */
export type EstadoEtapa = 'conforme' | 'en_curso' | 'pendiente' | 'bloqueado' | 'no_conforme' | 'notificado';
export type CodigoEtapa = 'variables' | 'fotos' | 'ensayos' | 'cabecera' | 'correlativo';

export interface EtapaTrabajo {
  orden: number;
  codigo: CodigoEtapa | string;
  nombre: string;
  estado: EstadoEtapa | string;
  detalle: string | null;
  /** La etapa ya tiene pantalla en la app. */
  disponible: boolean;
  /** HU-18: tiene datos guardados en el teléfono que aún no se enviaron (solo lo pone la app; el servidor no lo envía). */
  enTelefono?: boolean;
}

export interface CabeceraTrabajo {
  idOs: number;
  numeroOs: string;
  cliente: string | null;
  /** OS (servicio técnico) u OM (metrología), según el área de la RQ. */
  tipoOrden: 'OS' | 'OM' | string;
  numeroRq: string | null;
  servicioSigla: string | null;
  servicio: string | null;
  idOsEquipo: number;
  nombre: string;
  numeroSerie: string | null;
  codigoCliente: string | null;
  codigoTw: string | null;
  marca: string | null;
  modelo: string | null;
  ubicacion: string | null;
  estado: string;
  tiempoEstimadoMin: number | null;
  tiempoRealMin: number;
  iniciadoEn: string | null;
  /** El equipo está en ejecución y el servicio en curso: solo así se guardan datos de las etapas. */
  puedeRegistrar: boolean;
  etapasConformes: number;
  etapasTotal: number;
  puedeFinalizar: boolean;
}

export interface VariablesAmbientales {
  temperatura: number;
  humedad: number;
  procedencia: string;
  /** Fecha y hora que puso el servidor (Lima). */
  registradoEn: string | null;
}

export interface TrabajoEquipo {
  cabecera: CabeceraTrabajo;
  variables: VariablesAmbientales | null;
  etapas: EtapaTrabajo[];
}

export interface NuevasVariables {
  temperatura: number;
  humedad: number;
  /** Vacía = "N.I" (no indicado). */
  procedencia: string;
}

const ruta = (idOs: number, idOsEquipo: number) =>
  `/api/movil/servicios/${encodeURIComponent(String(idOs))}/equipos/${encodeURIComponent(String(idOsEquipo))}`;

export async function obtenerTrabajoEquipo(token: string, idOs: number, idOsEquipo: number, previo = false): Promise<TrabajoEquipo> {
  if (entorno.usarMock) return mockTrabajo.obtener(idOs, idOsEquipo);
  return (await solicitar<TrabajoEquipo>(`${ruta(idOs, idOsEquipo)}/trabajo${previo ? '?previo=true' : ''}`, { token })).datos!;
}

/** Igual que `obtenerTrabajoEquipo`, pero sin conexión muestra lo último guardado en el teléfono (guardar las variables sí exige conexión). */
export async function obtenerTrabajoEquipoConRespaldo(token: string, idUsuario: number, idOs: number, idOsEquipo: number, previo = false): Promise<ConRespaldo<TrabajoEquipo>> {
  if (entorno.usarMock) return { datos: await mockTrabajo.obtener(idOs, idOsEquipo), sinConexion: false, guardadoEn: new Date() };
  let r: ConRespaldo<TrabajoEquipo>;
  try {
    r = await conRespaldo(idUsuario, `trabajo.${idOs}.${idOsEquipo}`, () => obtenerTrabajoEquipo(token, idOs, idOsEquipo, previo));
  } catch (e) {
    // Sin señal y sin el trabajo descargado: se arma con la lista de objetivos que sí está en el teléfono (las etapas salen sin avance; lo guardado sin enviar se les suma)
    if (e instanceof ErrorApi && e.estadoHttp === 0) {
      const armado = await trabajoDesdeObjetivos(idUsuario, idOs, idOsEquipo);
      if (armado) return { datos: armado, sinConexion: true, guardadoEn: new Date() };
    }
    throw e;
  }
  // Sin señal, lo descargado antes de iniciar el equipo se muestra con el inicio guardado en el teléfono (se puede registrar)
  if (r.sinConexion && !r.datos.cabecera.puedeRegistrar && (await equipoEnEjecucionLocal(idUsuario, idOs, idOsEquipo))) {
    return { ...r, datos: { ...r.datos, cabecera: { ...r.datos.cabecera, estado: 'en_ejecucion', puedeRegistrar: true } } };
  }
  return r;
}

export async function guardarVariablesAmbientales(
  token: string,
  idOs: number,
  idOsEquipo: number,
  v: NuevasVariables,
  /** HU-18: la hora (ISO 8601, UTC) en que se tomaron; al reenviar lo guardado en el teléfono es la de entonces (el servidor solo la respeta dentro de 24 h). */
  capturadoEn: string = new Date().toISOString(),
  /** HU-18: lo guardado en el teléfono que se reenvía (la API deja constancia de cuándo se tomó, cuánto tardó y cuántos intentos). */
  diferido?: EnvioDiferido,
): Promise<{ mensaje: string; trabajo: TrabajoEquipo | null }> {
  if (entorno.usarMock) return mockTrabajo.guardar(idOs, idOsEquipo, v);
  const r = await solicitar<TrabajoEquipo>(`${ruta(idOs, idOsEquipo)}/variables-ambientales`, {
    token,
    metodo: 'PUT',
    cuerpo: {
      temperatura: v.temperatura,
      humedad: v.humedad,
      procedencia: v.procedencia.trim() || undefined,
      capturadoEn,
    },
    diferido,
  });
  return { mensaje: r.mensaje, trabajo: r.datos ?? null };
}

// ── Modo demo (EXPO_PUBLIC_USE_MOCK=true): los datos viven en memoria mientras la app está abierta ──
const demo = { variables: null as VariablesAmbientales | null };
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ahoraLima = () => new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 19);
const nf = (n: number) => String(n).replace('.', ',');

function trabajoDemo(idOs: number, idOsEquipo: number): TrabajoEquipo {
  const v = demo.variables;
  return {
    cabecera: {
      idOs, numeroOs: 'OS-000845', cliente: 'Molinos del Sur S.A.C.', tipoOrden: 'OS', numeroRq: 'RQ-0312-2026', servicioSigla: 'MC', servicio: 'Mantenimiento y ajuste',
      idOsEquipo, nombre: 'Balanza de plataforma', numeroSerie: '3141592', codigoCliente: 'BAL-012', codigoTw: 'COD-0000845', marca: 'Mettler Toledo', modelo: 'PBA430',
      ubicacion: 'Almacén de despacho', estado: 'en_ejecucion', tiempoEstimadoMin: 90, tiempoRealMin: 45, iniciadoEn: ahoraLima(), puedeRegistrar: true,
      etapasConformes: v ? 1 : 0, etapasTotal: 5, puedeFinalizar: false,
    },
    variables: v,
    etapas: [
      { orden: 1, codigo: 'variables', nombre: 'Variables ambientales', estado: v ? 'conforme' : 'pendiente', disponible: true,
        detalle: v ? `T° ${nf(v.temperatura)} °C · h ${nf(v.humedad)} % · Procedencia ${v.procedencia}` : 'Temperatura, humedad y procedencia' },
      { orden: 2, codigo: 'fotos', nombre: 'Registro fotográfico', estado: 'pendiente', disponible: true, detalle: 'Fotos del equipo y del informe a mano' },
      { orden: 3, codigo: 'ensayos', nombre: 'Ensayos y Calibración', estado: v ? 'pendiente' : 'bloqueado', disponible: true,
        detalle: v ? 'Verificación de pesaje tras el ajuste' : 'Se habilita al guardar las variables ambientales' },
      { orden: 4, codigo: 'cabecera', nombre: 'Cabecera del informe', estado: 'pendiente', disponible: true, detalle: 'Datos · Detalle Serv. · Observación y pruebas' },
      { orden: 5, codigo: 'correlativo', nombre: 'Correlativo y certificado', estado: 'pendiente', disponible: true, detalle: 'Correlativo de Metrología → N° de certificado' },
    ],
  };
}

const mockTrabajo = {
  async obtener(idOs: number, idOsEquipo: number): Promise<TrabajoEquipo> {
    await esperar(250);
    return trabajoDemo(idOs, idOsEquipo);
  },
  async guardar(idOs: number, idOsEquipo: number, v: NuevasVariables) {
    await esperar(300);
    demo.variables = { temperatura: v.temperatura, humedad: v.humedad, procedencia: v.procedencia.trim() || 'N.I', registradoEn: ahoraLima() };
    return { mensaje: 'Variables ambientales guardadas. Ya puedes continuar con Ensayos y Calibración.', trabajo: trabajoDemo(idOs, idOsEquipo) };
  },
};

/** El trabajo del equipo armado solo con lo que el teléfono tiene de la OS (lista de objetivos): las 5 etapas sin avance. null si el equipo no está en esa lista. */
export async function trabajoDesdeObjetivos(idUsuario: number, idOs: number, idOsEquipo: number): Promise<TrabajoEquipo | null> {
  const objetivos = await leerRespaldo<Objetivos>(idUsuario, `objetivos.${idOs}`).catch(() => null);
  const e = objetivos?.equipos.find((q) => q.idOsEquipo === idOsEquipo);
  if (!objetivos || !e) return null;
  const enEjecucion = e.estado === 'en_ejecucion' || (await equipoEnEjecucionLocal(idUsuario, idOs, idOsEquipo));
  const etapa = (orden: number, codigo: CodigoEtapa, nombre: string, estado: EstadoEtapa, detalle: string): EtapaTrabajo => ({ orden, codigo, nombre, estado, detalle, disponible: true });
  return {
    cabecera: {
      idOs,
      numeroOs: objetivos.resumen.numeroOs,
      cliente: objetivos.resumen.cliente,
      tipoOrden: 'OS',
      numeroRq: null,
      servicioSigla: e.tipoCorto,
      servicio: e.tipoIntervencion,
      idOsEquipo,
      nombre: e.nombre,
      numeroSerie: e.numeroSerie,
      codigoCliente: e.codigoCliente,
      codigoTw: e.codigoTw,
      marca: e.marca,
      modelo: e.modelo,
      ubicacion: e.ubicacion,
      estado: enEjecucion ? 'en_ejecucion' : e.estado,
      tiempoEstimadoMin: e.tiempoEstimadoMin,
      tiempoRealMin: e.tiempoRealMin,
      iniciadoEn: e.iniciadoEn,
      puedeRegistrar: enEjecucion,
      etapasConformes: 0,
      etapasTotal: 5,
      puedeFinalizar: false,
    },
    variables: null,
    etapas: [
      etapa(1, 'variables', 'Variables ambientales', 'pendiente', 'Temperatura, humedad y procedencia'),
      etapa(2, 'fotos', 'Registro fotográfico', 'pendiente', 'Fotos del equipo y del informe a mano'),
      etapa(3, 'ensayos', 'Ensayos y Calibración', 'bloqueado', 'Se habilita al guardar las variables ambientales'),
      etapa(4, 'cabecera', 'Cabecera del informe', 'pendiente', 'Datos · Detalle Serv. · Observación y pruebas'),
      etapa(5, 'correlativo', 'Correlativo y certificado', 'bloqueado', 'Se habilita al finalizar los ensayos'),
    ],
  };
}
