import { fechaLimaHoy } from '@/utilidades/agenda';
import { TOPE_EQUIPOS, ordenesDelDia } from './descargaDelDia';
import { type Objetivos } from './ruta';
import { claveVisita } from './visita';
import { existeRespaldo, leerRespaldo } from './respaldo';
import { claveRespaldoTrabajoEvaluacion, rutaPdfEvaluacionLocal, type TrabajoEvaluacionEquipo } from './evaluacionEquipo';
import { type Evaluacion } from './evaluaciones';
import { type ServicioProgramado } from './servicios';

/**
 * Cuánto de lo que se necesita para trabajar sin señal ya está guardado en el teléfono (la barra de Configuraciones).
 * NO consulta al servidor: lee el respaldo local (`respaldo.ts`) y lo compara con lo que la descarga del día baja (`descargaDelDia.ts`):
 *   · generales ... agenda, catálogos, jornada, resumen del menú, correlativos, evaluaciones, viáticos y gastos, procedimientos;
 *   · por orden ... detalle, checklist, llegada, demoras, objetivos y datos del equipo nuevo (las órdenes de hoy, en curso y próximos días que baja la descarga, según la agenda guardada);
 *   · por equipo .. trabajo, cabecera del informe, fotos y correlativo (los equipos de los objetivos guardados, con el mismo tope que la descarga), más el trabajo de cada
 *     equipo de las evaluaciones programadas o en ejecución (M18, mismo tope aparte) y, si su informe ya está generado, el PDF guardado en el teléfono.
 * Los ensayos no cuentan: el servidor solo los entrega con las variables ambientales guardadas. El correlativo solo cuenta en los equipos ya iniciados (en ejecución, pausados o completados):
 * con el equipo sin iniciar el servidor responde «Primero inicia el trabajo en este equipo» y no hay nada que bajar. Un dato que el servidor niega tampoco se puede bajar, y quedará como faltante.
 * Los equipos de una orden solo se conocen cuando sus objetivos ya están guardados: mientras no, esos equipos no suman al total (los objetivos faltantes sí aparecen).
 */
export type GrupoRecurso = 'general' | 'orden' | 'equipo';

export interface RecursoDescarga {
  grupo: GrupoRecurso;
  etiqueta: string;
  listo: boolean;
}

export interface AvanceGrupo {
  listos: number;
  total: number;
}

export interface EstadoDescarga {
  /** 0 a 100 (entero) de los recursos que ya están en el teléfono. */
  porcentaje: number;
  listos: number;
  total: number;
  general: AvanceGrupo;
  ordenes: AvanceGrupo;
  equipos: AvanceGrupo;
  /** Órdenes y equipos que entran en la cuenta (según la agenda y los objetivos guardados). */
  cantidadOrdenes: number;
  cantidadEquipos: number;
  /** Lo que aún no está guardado, en palabras para el técnico (el primero es lo más importante). */
  faltantes: string[];
}

/** Porcentaje y desgloses a partir de la lista de recursos (función pura). */
export function resumirRecursos(recursos: readonly RecursoDescarga[], cantidadOrdenes: number, cantidadEquipos: number): EstadoDescarga {
  const avance = (g: GrupoRecurso): AvanceGrupo => {
    const lista = recursos.filter((r) => r.grupo === g);
    return { listos: lista.filter((r) => r.listo).length, total: lista.length };
  };
  const listos = recursos.filter((r) => r.listo).length;
  const total = recursos.length;
  return {
    porcentaje: total === 0 ? 0 : Math.floor((listos / total) * 100),
    listos,
    total,
    general: avance('general'),
    ordenes: avance('orden'),
    equipos: avance('equipo'),
    cantidadOrdenes,
    cantidadEquipos,
    faltantes: recursos.filter((r) => !r.listo).map((r) => r.etiqueta),
  };
}

/** Mide lo que hay guardado para este técnico. Nunca lanza error: ante un fallo de lectura cuenta lo que no pudo leer como faltante. */
export async function medirDescarga(idUsuario: number, hoy: string = fechaLimaHoy()): Promise<EstadoDescarga> {
  const recursos: RecursoDescarga[] = [];
  const hay = async (nombre: string, usuario: number = idUsuario) => {
    try {
      return await existeRespaldo(usuario, nombre);
    } catch {
      return false;
    }
  };
  const agregar = async (grupo: GrupoRecurso, etiqueta: string, ...claves: { nombre: string; usuario?: number }[]) => {
    let listo = true;
    for (const c of claves) if (!(await hay(c.nombre, c.usuario))) listo = false;
    recursos.push({ grupo, etiqueta, listo });
  };

  // Generales
  await agregar('general', 'Agenda de servicios', { nombre: 'servicios.todos' });
  await agregar('general', 'Catálogos', { nombre: 'catalogo.CARGO_USUARIO', usuario: 0 }, { nombre: 'catalogo.AREA_USUARIO', usuario: 0 });
  await agregar('general', 'Jornada', { nombre: 'jornada' });
  await agregar('general', 'Resumen del menú', { nombre: 'menu.resumen' });
  await agregar('general', 'Correlativos', { nombre: 'correlativo.tickets.todos.0' });
  await agregar('general', 'Evaluaciones de Servicio Técnico', { nombre: 'evaluaciones' });
  await agregar('general', 'Viáticos', { nombre: 'viaticos.lista' });
  await agregar('general', 'Conceptos de gasto', { nombre: 'viaticos.conceptos' });
  await agregar('general', 'Órdenes para rendir gastos', { nombre: 'viaticos.ordenes' });
  await agregar('general', 'Procedimientos del Asistente', { nombre: 'procedimientos.biblioteca' });

  // Órdenes de la agenda guardada (las mismas que baja la descarga del día)
  let agenda: ServicioProgramado[] = [];
  try {
    agenda = (await leerRespaldo<ServicioProgramado[]>(idUsuario, 'servicios.todos')) ?? [];
  } catch {
    agenda = [];
  }
  const ordenes = ordenesDelDia(agenda, hoy);
  let equiposContados = 0;
  const vistos = new Set<number>();
  for (const o of ordenes) {
    const visita = o.idProgramacion ?? null;
    const de = (base: string) => ({ nombre: claveVisita(base, o.idOs, visita) });
    await agregar('orden', `${o.numeroOs} · detalle del servicio`, de('servicio.detalle'));
    await agregar('orden', `${o.numeroOs} · checklist de salida`, de('servicio.checklist'));
    await agregar('orden', `${o.numeroOs} · llegada`, de('llegada'));
    await agregar('orden', `${o.numeroOs} · demoras`, de('demoras'));
    await agregar('orden', `${o.numeroOs} · objetivos y equipos`, de('objetivos'));
    await agregar('orden', `${o.numeroOs} · datos de equipo nuevo`, { nombre: `equipo-nuevo.opciones.${o.idOs}` });

    // Equipos de esa orden: se conocen por sus objetivos guardados
    let objetivos: Objetivos | null = null;
    try {
      objetivos = await leerRespaldo<Objetivos>(idUsuario, claveVisita('objetivos', o.idOs, visita));
    } catch {
      objetivos = null;
    }
    for (const eq of objetivos?.equipos ?? []) {
      if (equiposContados >= TOPE_EQUIPOS) break;
      if (eq.bloqueado || vistos.has(eq.idOsEquipo)) continue;
      vistos.add(eq.idOsEquipo);
      equiposContados += 1;
      const quien = `${o.numeroOs} · ${eq.codigoTw ?? eq.nombre}`;
      await agregar('equipo', `${quien} · trabajo`, { nombre: `trabajo.${o.idOs}.${eq.idOsEquipo}` });
      await agregar('equipo', `${quien} · cabecera del informe`, { nombre: `informe.${o.idOs}.${eq.idOsEquipo}` });
      await agregar('equipo', `${quien} · fotos`, { nombre: `evidencias.${o.idOs}.${eq.idOsEquipo}` });
      if (['en_ejecucion', 'pausado', 'completado'].includes(eq.estado)) {
        await agregar('equipo', `${quien} · correlativo`, { nombre: `correlativo.solicitud.${o.idOs}.${eq.idOsEquipo}` });
      }
    }
  }

  // Equipos de las evaluaciones guardadas (programadas o en ejecución): su trabajo se descarga como el de las órdenes (mismo tope)
  let evaluaciones: Evaluacion[] = [];
  try {
    evaluaciones = (await leerRespaldo<Evaluacion[]>(idUsuario, 'evaluaciones')) ?? [];
  } catch {
    evaluaciones = [];
  }
  let equiposEvaluacion = 0;
  for (const ev of evaluaciones) {
    for (const q of ev.equipos) {
      if (equiposEvaluacion >= TOPE_EQUIPOS) break;
      equiposEvaluacion += 1;
      const quien = `${ev.numeroEvaluacion} · ${q.codigoTw ?? q.nombre ?? 'equipo'}`;
      const clave = claveRespaldoTrabajoEvaluacion(ev.idEvaluacion, q.idEquipo);
      await agregar('equipo', `${quien} · trabajo de la evaluación`, { nombre: clave });
      // Con el informe ya generado, su PDF también debe estar en el teléfono
      let informeGenerado = false;
      try {
        informeGenerado = !!(await leerRespaldo<TrabajoEvaluacionEquipo>(idUsuario, clave))?.informe?.generado;
      } catch {
        informeGenerado = false;
      }
      if (informeGenerado) recursos.push({ grupo: 'equipo', etiqueta: `${quien} · informe en PDF`, listo: !!rutaPdfEvaluacionLocal(ev.idEvaluacion, q.idEquipo) });
    }
  }
  return resumirRecursos(recursos, ordenes.length, equiposContados + equiposEvaluacion);
}
