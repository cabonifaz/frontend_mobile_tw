import type { FormaPlato } from '@/utilidades/ensayos';
import { leerLectura } from '@/utilidades/ensayos';

/**
 * Detalle Serv. del informe de mantenimiento (OS): qué se pide cambia según el tipo de equipo.
 * Este tipo de formato es distinto de la clasificación del equipo (catálogo CLASIFICACION_EQUIPO): la clasificación solo sirve para preseleccionarlo.
 */
export type TipoFormato = 'laboratorio' | 'sobremesa' | 'unicelda' | 'plataforma' | 'camiones' | 'determinadora' | 'otros';

export const TIPOS_FORMATO: { valor: TipoFormato; texto: string }[] = [
  { valor: 'laboratorio', texto: 'Laboratorio' },
  { valor: 'sobremesa', texto: 'Sobremesa' },
  { valor: 'unicelda', texto: 'Unicelda' },
  { valor: 'plataforma', texto: 'Plataforma' },
  { valor: 'camiones', texto: 'Camiones' },
  { valor: 'determinadora', texto: 'Determinadora Hum.' },
  { valor: 'otros', texto: 'Otros' },
];

/** Lo propio del formato, tal como se guarda en `detalle.formato`. Los números se guardan como se digitaron. */
export interface FormatoEquipo {
  tipo?: TipoFormato | null;
  formaPlato?: FormaPlato | null;
  tipoCeldas?: 'analogicas' | 'digitales' | null;
  /** Camiones: cuántas celdas de carga tiene (se guarda aunque aún no se hayan digitado los mV). */
  cantidadCeldas?: number | null;
  tipoBalanza?: 'estandar' | 'multiplataforma' | null;
  sistemaLimitacion?: 'barra' | 'pernos' | null;
  burbujaNivelacion?: boolean | null;
  accesoriosCompletos?: boolean | null;
  accesoriosFaltantes?: string | null;
  montacargasHasta?: string | null;
  cargaRodanteHasta?: string | null;
  revisionBotones?: boolean | null;
  pernosCompletos?: boolean | null;
  pernosFaltantes?: string | null;
}

type CasillaPropia = 'burbujaNivelacion' | 'accesoriosCompletos' | 'revisionBotones' | 'pernosCompletos';

/** Un renglón del formato, después de los pasos comunes del checklist. */
export type Renglon =
  | { clase: 'casilla'; campo: CasillaPropia; texto: string }
  | { clase: 'texto'; campo: 'accesoriosFaltantes' | 'montacargasHasta' | 'cargaRodanteHasta' | 'pernosFaltantes'; texto: string; numerico: boolean; soloSiFalta?: CasillaPropia }
  | { clase: 'sumatoria' }
  | { clase: 'comparacion' }
  | { clase: 'anillos' }
  | { clase: 'limitacion' }
  | { clase: 'paso'; codigo: string };

const paso = (codigo: string): Renglon => ({ clase: 'paso', codigo });
const CIERRE = [paso('prueba_funcional'), paso('queda_operativa')];

const CON_ACCESORIOS: Renglon[] = [
  { clase: 'casilla', campo: 'burbujaNivelacion', texto: 'Tiene burbuja de nivelación' },
  { clase: 'casilla', campo: 'accesoriosCompletos', texto: 'Tiene accesorios completos' },
  { clase: 'texto', campo: 'accesoriosFaltantes', texto: 'Ingrese accesorios faltantes', numerico: false, soloSiFalta: 'accesoriosCompletos' },
  ...CIERRE,
];

const CON_SUMATORIA: Renglon[] = [{ clase: 'sumatoria' }, { clase: 'comparacion' }, { clase: 'anillos' }, paso('rev_sumatoria'), ...CIERRE];

const RENGLONES: Record<TipoFormato, Renglon[]> = {
  laboratorio: CON_ACCESORIOS,
  sobremesa: CON_ACCESORIOS,
  determinadora: CON_ACCESORIOS,
  unicelda: CIERRE,
  plataforma: CON_SUMATORIA,
  otros: CON_SUMATORIA,
  camiones: [
    { clase: 'texto', campo: 'montacargasHasta', texto: 'Ajuste con montacargas hasta (kg)', numerico: true },
    { clase: 'texto', campo: 'cargaRodanteHasta', texto: 'Pruebas de carga rodante hasta (kg)', numerico: true },
    paso('rev_sumatoria'),
    { clase: 'limitacion' },
    { clase: 'casilla', campo: 'revisionBotones', texto: 'Revisión botones superior/inferior' },
    { clase: 'casilla', campo: 'pernosCompletos', texto: 'Tiene pernos antigiro completos' },
    { clase: 'texto', campo: 'pernosFaltantes', texto: 'Cantidad de pernos faltantes', numerico: true, soloSiFalta: 'pernosCompletos' },
    ...CIERRE,
  ],
};

export const renglonesDe = (tipo: TipoFormato): Renglon[] => RENGLONES[tipo];

/** Pasos del catálogo que aparecen en algún renglón (los demás son comunes a todos los tipos y van primero). */
const PASOS_CON_LUGAR = new Set(['rev_sumatoria', 'prueba_funcional', 'queda_operativa']);
export const esPasoComun = (codigo: string) => !PASOS_CON_LUGAR.has(codigo);

const POR_CLASIFICACION: Record<string, TipoFormato> = {
  balanza_plataforma_industrial: 'plataforma',
  bascula_camionera: 'camiones',
  balanza_precision_analitica: 'laboratorio',
  balanza_laboratorio: 'laboratorio',
  balanza_comercial_sobremesa: 'sobremesa',
};

/** El tipo guardado o, si aún no se eligió, el que sugiere la clasificación del equipo. */
export function tipoFormatoDe(formato: FormatoEquipo | null | undefined, clasificacion: string | null | undefined): TipoFormato {
  if (formato?.tipo && TIPOS_FORMATO.some((t) => t.valor === formato.tipo)) return formato.tipo;
  return (clasificacion && POR_CLASIFICACION[clasificacion]) || 'otros';
}

/** Cuántas celdas (mV) se piden. `cantidad` solo cuenta en camiones, donde la elige el técnico. */
export function celdasDe(tipo: TipoFormato, cantidad: number): number {
  if (tipo === 'unicelda') return 1;
  if (tipo === 'plataforma') return 4;
  if (tipo === 'camiones') return cantidad;
  return 0;
}

/**
 * Posiciones de la prueba de excentricidad según el tipo de equipo: una por celda de carga. Unicelda = 1, plataforma = 4 y camiones = las celdas que tenga; el resto
 * de tipos (laboratorio, sobremesa, determinadora, otros) no la definen y conservan la de la forma del plato (5, o 4 en triangular).
 */
export function posicionesPorTipo(tipo: TipoFormato, cantidadCeldas: number): number | null {
  if (tipo === 'unicelda') return 1;
  if (tipo === 'plataforma') return celdasDe('plataforma', cantidadCeldas);
  if (tipo === 'camiones') return Math.min(Math.max(Math.trunc(cantidadCeldas) || 0, 1), 12);
  return null;
}

/**
 * Celdas (mV) que se guardan al elegir o cambiar el tipo de equipo. Un tipo que maneja celdas (unicelda 1, plataforma 4, camiones las que elija el técnico) se queda
 * con las suyas. Un tipo que no las maneja (laboratorio, sobremesa, determinadora, otros) conserva las que ya tenía el equipo: no las borra.
 */
export function celdasAGuardar(celdas: string[], tipo: TipoFormato, cantidad: number): string[] {
  const n = celdasDe(tipo, cantidad);
  return n > 0 ? celdas.slice(0, n) : celdas;
}

/** Lo que se envía: solo los campos del tipo elegido, o el mensaje para el técnico si un número está mal escrito. */
export function formatoParaGuardar(tipo: TipoFormato, f: FormatoEquipo): FormatoEquipo | string {
  const salida: FormatoEquipo = { tipo };
  if (tipo === 'determinadora') salida.formaPlato = f.formaPlato ?? null;
  if (tipo === 'camiones') {
    salida.cantidadCeldas = f.cantidadCeldas ?? null;
    salida.tipoCeldas = f.tipoCeldas ?? 'analogicas';
    salida.tipoBalanza = f.tipoBalanza ?? 'estandar';
    salida.sistemaLimitacion = f.sistemaLimitacion ?? 'barra';
  }
  for (const r of renglonesDe(tipo)) {
    if (r.clase === 'casilla') salida[r.campo] = f[r.campo] ?? false;
    if (r.clase === 'texto') {
      const t = f[r.campo]?.trim();
      if (!t || (r.soloSiFalta && f[r.soloSiFalta])) continue;
      if (r.numerico && leerLectura(t) === null) return `«${r.texto}» debe ser un número.`;
      salida[r.campo] = t;
    }
  }
  return salida;
}
