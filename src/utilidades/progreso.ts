import type { Firmas, InformeFirma } from '@/api/firmas';
import type { Progreso, TipoProgreso } from '@/api/progreso';
import type { ObjetivoEquipo } from '@/api/ruta';

/** HU-21 — textos y filtros del Progreso Guardado (sin acceso al teléfono: se prueba solo). */
export type FiltroProgreso = 'todo' | TipoProgreso;

export const FILTROS_PROGRESO: { valor: FiltroProgreso; texto: string }[] = [
  { valor: 'todo', texto: 'Todo' },
  { valor: 'servicio', texto: 'Servicios' },
  { valor: 'gasto', texto: 'Gastos' },
  { valor: 'ingreso', texto: 'Ingresos' },
];

export const ETIQUETA_TIPO: Record<TipoProgreso, string> = {
  servicio: 'SERVICIO PROGRAMADO · TRABAJO EN EL EQUIPO',
  gasto: 'SOLICITUD DE GASTOS',
  ingreso: 'INGRESO DE EQUIPOS OS',
};

export function filtrarProgreso(lista: Progreso[], filtro: FiltroProgreso): Progreso[] {
  return filtro === 'todo' ? lista : lista.filter((p) => p.tipo === filtro);
}

/** Porcentaje entero 0–100 de «hechos de total». */
export function porcentaje(hechos: number, total: number): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((hechos / total) * 100)));
}

const dia = (d: Date) => new Date(d.getTime() - 5 * 3600_000).toISOString().slice(0, 10);

/** «hoy 11:19», «ayer 18:02» o «12/11 09:30» (hora de Lima, sin depender de la zona del celular). */
export function textoGuardado(iso: string, ahora: Date = new Date()): string {
  const f = new Date(iso);
  if (Number.isNaN(f.getTime())) return '—';
  const lima = new Date(f.getTime() - 5 * 3600_000).toISOString();
  const hora = lima.slice(11, 16);
  const d = dia(f);
  if (d === dia(ahora)) return `hoy ${hora}`;
  if (d === dia(new Date(ahora.getTime() - 86400_000))) return `ayer ${hora}`;
  return `${lima.slice(8, 10)}/${lima.slice(5, 7)} ${hora}`;
}

/**
 * Ids de los avances de una orden que ya no tienen nada pendiente: su equipo se completó o el objetivo ya no existe (cambió de equipo).
 * `listaCompleta` = false cuando `objetivos` es solo una visita de la OS: entonces un equipo ausente se conserva.
 */
export function progresoTerminado(avances: Progreso[], objetivos: Pick<ObjetivoEquipo, 'idOsEquipo' | 'estado'>[], listaCompleta = true): string[] {
  if (objetivos.length === 0) return [];
  return avances
    .filter((p) => {
      const o = objetivos.find((x) => x.idOsEquipo === Number(p.params.equipo));
      return o ? o.estado === 'completado' : listaCompleta;
    })
    .map((p) => p.id);
}

export interface OsPorFirmar {
  idOs: number;
  /** Visita de esos informes (programación parcial); null = la OS completa. */
  idProgramacion?: number | null;
  numeroOs: string;
  cliente: string | null;
  informes: InformeFirma[];
}

/** Los informes listos y sin firmar de una orden; null si no hay ninguno o el servicio ya se cerró. */
export function informesPorFirmar(f: Firmas): OsPorFirmar | null {
  const informes = f.informes.filter((i) => i.completo && i.firma !== 'firmado' && !!i.clave);
  if (f.cabecera.cerrado || informes.length === 0) return null;
  return { idOs: f.cabecera.idOs, numeroOs: f.cabecera.numeroOs, cliente: f.cabecera.cliente, informes };
}

export function textoContador(n: number): string {
  return `${n} EN CURSO`;
}
