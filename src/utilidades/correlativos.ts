import type { EstadoTicket, TicketCorrelativo, TicketJefatura } from '@/api/correlativos';
import { colores } from '@/tema/colores';

/**
 * HU-14 / HU-34 — Textos y reglas de pantalla de los correlativos de Metrología. Quien decide todo (secuencia CC-####-AAAA, estados, permisos) es el back; aquí solo se
 * arman los textos de las maquetas.
 */

export const MAX_OBSERVACION = 300;
/** El correlativo lo genera la empresa en otro sistema: el formato es libre (CC-0000-2026 es solo un ejemplo) y llega hasta 20 caracteres. */
export const MAX_CORRELATIVO = 20;
export const EJEMPLO_CORRELATIVO = 'Ej.: CC-0000-2026';

export interface Etiqueta {
  texto: string;
  fondo: string;
  color: string;
}

/**
 * La etiqueta del ticket. Técnico: PENDIENTE (rojizo) · ASIGNADO (azul) · USADO. Jefe: PENDIENTE (amarillo) · ASIGNADO (verde).
 * `despachado` = asignado y ya usado en el certificado.
 */
export function etiquetaTicket(estado: EstadoTicket | string, vista: 'tecnico' | 'jefe'): Etiqueta {
  if (estado === 'solicitado') {
    return vista === 'tecnico'
      ? { texto: 'PENDIENTE', fondo: colores.rojoEtiquetaFondo, color: colores.rojoEtiquetaTexto }
      : { texto: 'PENDIENTE', fondo: colores.amarilloFondo, color: colores.amarilloTexto };
  }
  if (estado === 'despachado') return { texto: 'USADO', fondo: colores.grisFondo, color: colores.grisTexto };
  return vista === 'tecnico'
    ? { texto: 'ASIGNADO', fondo: colores.azulFondo, color: colores.azulTexto }
    : { texto: 'ASIGNADO', fondo: colores.verdeEtiquetaFondo, color: colores.verdeEtiquetaTexto };
}

/** "11:02" de una fecha ISO sin zona ("2026-11-10T11:02:00"). */
export function horaDe(iso: string | null | undefined): string {
  const m = /T(\d{2}:\d{2})/.exec(iso ?? '');
  return m ? m[1] : '';
}

/** "26/10/2026 10:42" de una fecha ISO sin zona. */
export function fechaHoraDe(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(iso ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}` : '';
}

/** "hace 4 min" (menos de una hora) o la hora de la solicitud ("10:58"). */
export function textoAntiguedad(minutos: number, solicitadoEn: string | null | undefined): string {
  if (minutos < 1) return 'hace un momento';
  if (minutos < 60) return `hace ${Math.round(minutos)} min`;
  return horaDe(solicitadoEn) || `hace ${Math.floor(minutos / 60)} h`;
}

/** "III · 3,000 kg" (lo que no esté se omite). */
export function claseCapacidad(clase: string | null | undefined, capacidad: string | null | undefined): string {
  return [clase, capacidad].map((x) => x?.trim()).filter(Boolean).join(' · ') || '—';
}

/** "BAL-012 · 3,000 kg" (código y capacidad del equipo del ticket). */
export function equipoCapacidad(codigo: string | null | undefined, capacidad: string | null | undefined): string {
  return [codigo, capacidad].map((x) => x?.trim()).filter(Boolean).join(' · ') || '—';
}

/** La etiqueta de la orden en "Datos del equipo": OS · SERVICIO TÉCNICO u OM · METROLOGÍA. */
export function etiquetaOrden(tipoOrden: string | null | undefined): string {
  return tipoOrden === 'OM' ? 'OM · METROLOGÍA' : 'OS · SERVICIO TÉCNICO';
}

/** El subtítulo de la solicitud: "Balanza de plataforma · BAL-012 · OS-000845". */
export function subtituloSolicitud(equipo: string, codigo: string | null | undefined, numeroOs: string): string {
  return [equipo, codigo?.trim() || null, numeroOs].filter(Boolean).join(' · ');
}

export interface PasoTiempo {
  titulo: string;
  detalle: string;
  hecho: boolean;
}

/** Línea de tiempo del ticket: "Solicitud enviada · 10:31 · Juan Pérez" y "Correlativo asignado por Metrología · 10:42 · Supervisor / Esperando…". */
export function lineaTiempo(t: Pick<TicketCorrelativo, 'solicitadoEn' | 'solicitante' | 'asignadoEn' | 'asignadoPor' | 'estado'>): PasoTiempo[] {
  const asignado = t.estado !== 'solicitado';
  return [
    { titulo: 'Solicitud enviada', detalle: [horaDe(t.solicitadoEn), t.solicitante].filter(Boolean).join(' · '), hecho: true },
    {
      titulo: 'Correlativo asignado por Metrología',
      detalle: asignado ? [horaDe(t.asignadoEn), t.asignadoPor ?? 'Supervisor de Metrología'].filter(Boolean).join(' · ') : 'Esperando…',
      hecho: asignado,
    },
  ];
}

/** "CC-1720-2026 · asignado 10:52 por Ana Torres" (tarjeta del Jefe de Metrología ya asignada). */
export function textoAsignado(correlativo: string | null | undefined, asignadoEn: string | null | undefined, asignadoPor: string | null | undefined): string {
  return `${correlativo ?? ''} · asignado ${horaDe(asignadoEn)}${asignadoPor ? ` por ${asignadoPor}` : ''}`.trim();
}

/** Toast del jefe tras asignar: título y detalle. */
export function toastAsignado(tecnico: string | null | undefined): { titulo: string; detalle: string } {
  return { titulo: 'Correlativo asignado', detalle: `${tecnico?.trim() || 'El técnico'} ya puede usarlo en su certificado` };
}

/** El correlativo escrito por el jefe: mayúsculas y sin espacios en los bordes. */
export function normalizarCorrelativo(texto: string): string {
  return texto.trim().toUpperCase();
}

/** Formato libre: solo se limita el largo (vacío se rechaza aparte: el correlativo es obligatorio y se escribe a mano). */
export function correlativoValido(texto: string): boolean {
  return normalizarCorrelativo(texto).length <= MAX_CORRELATIVO;
}

/** Largo máximo del responsable escrito a mano (igual que el servidor). */
export const MAX_RESPONSABLE = 100;

/** El responsable del correlativo: una persona elegida de la lista (idUsuario) o un nombre escrito a mano (idUsuario null, texto libre). */
export interface ResponsableElegido {
  idUsuario: number | null;
  texto: string;
}

/** Lo que se envía al servidor: la persona elegida o el texto libre. */
export function cuerpoResponsable(r: ResponsableElegido): { idResponsable: number } | { responsable: string } {
  return r.idUsuario ? { idResponsable: r.idUsuario } : { responsable: r.texto.trim().slice(0, MAX_RESPONSABLE) };
}

export interface OpcionResponsable {
  idUsuario: number;
  nombre: string;
}

const sinTildes = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Responsables que coinciden con lo escrito (sin distinguir mayúsculas ni tildes; cada palabra escrita debe estar en el nombre). Máximo 5. */
export function filtrarResponsables(opciones: readonly OpcionResponsable[], texto: string, max = 5): OpcionResponsable[] {
  const palabras = sinTildes(texto).split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return [];
  return opciones.filter((o) => palabras.every((p) => sinTildes(o.nombre).includes(p))).slice(0, max);
}

/** Texto bajo "Usar correlativo" cuando todavía no hay uno asignado. */
export const AYUDA_USAR_BLOQUEADO = 'Se habilita cuando Metrología asigne el correlativo · el estado se actualiza en tiempo real';
export const AYUDA_USAR = 'Se coloca como N° de certificado en «Correlativo y certificado».';

/** "2 LIBRES" / "1 LIBRE" y "1 USADO" / "2 USADOS" (etiquetas de la reserva por técnico). */
export function textoLibres(n: number): string {
  return `${n} ${n === 1 ? 'LIBRE' : 'LIBRES'}`;
}
export function textoUsados(n: number): string {
  return `${n} ${n === 1 ? 'USADO' : 'USADOS'}`;
}

/** "CC-1721-2026 · CC-1722-2026" → "CC-1721 · CC-1722" (la maqueta muestra solo el número de la reserva). */
export function codigosCortos(codigos: string): string {
  return codigos.replace(/CC-(\d{4})-\d{4}/g, 'CC-$1');
}

/** Tickets del técnico: el primero asignado y sin usar (el que se muestra en "CORRELATIVO METROLÓGICO" con el botón "Usar correlativo"). */
export function ticketParaUsar(tickets: readonly TicketCorrelativo[]): TicketCorrelativo | null {
  return tickets.find((t) => t.puedeUsar && t.correlativo) ?? null;
}

/** Pendientes primero y luego los asignados de hoy (el back ya los ordena; esto lo asegura en la pantalla del jefe). */
export function separarTicketsJefatura(tickets: readonly TicketJefatura[]): { pendientes: TicketJefatura[]; asignados: TicketJefatura[] } {
  return { pendientes: tickets.filter((t) => t.estado === 'solicitado'), asignados: tickets.filter((t) => t.estado !== 'solicitado') };
}

/** Resultado de los ensayos para "RESULTADO": Conforme / No conforme, o "—" si no se finalizaron. */
export function textoResultado(resultado: string | null | undefined): string {
  return resultado?.trim() || '—';
}

export const MAX_TIPO_OTRO = 100;

/** La opción "Otro" del catálogo: el técnico escribe el tipo de certificado. */
export const esTipoOtro = (nombre: string | null | undefined): boolean => nombre?.trim().toLowerCase() === 'otro';
