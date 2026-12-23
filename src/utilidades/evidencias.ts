import type { CabeceraEvidencias, DatosIa, Evidencia } from '@/api/evidencias';
import { colores } from '@/tema/colores';

/**
 * HU-11 / HU-12 / HU-13 — Textos y reglas de pantalla del registro fotográfico. Quien decide si una evidencia está completa, rechazada o forzada es el
 * back; aquí solo se arman los textos (etiquetas, avance, "Ver detalles") y los tiempos del microvideo.
 */

export const DURACION_MIN_SEG = 3;
export const DURACION_MAX_SEG = 5;
/** Los videos adicionales no tienen el mínimo del encendido: basta 1 s (el máximo es el mismo). */
export const DURACION_MIN_ADICIONAL_SEG = 1;
export const MIN_MOTIVO_FORZAR = 3;
export const MAX_MOTIVO_FORZAR = 300;
/** Comentario opcional de una foto (mismo tope que el servidor). */
export const MAX_COMENTARIO = 200;

/** Aprobada por la IA, forzada por el técnico o sin validar (IA no disponible): cuenta para "Guardar y volver". */
export function estaCompleta(e: Pick<Evidencia, 'estado'>): boolean {
  return e.estado === 'aprobada' || e.estado === 'forzada' || e.estado === 'omitida';
}

export interface EtiquetaEstado {
  texto: string;
  fondo: string;
  color: string;
}

/** La etiqueta de la tarjeta: VERIFICADA (placa), APROBADO (video), LEÍDO (QR), APROBADA, FORZADA, RECHAZADA, SIN VALIDAR o PENDIENTE. */
export function etiquetaEvidencia(e: Pick<Evidencia, 'estado' | 'codigo'>): EtiquetaEstado {
  switch (e.estado) {
    case 'aprobada':
      return {
        texto: e.codigo === 'placa' ? 'VERIFICADA' : e.codigo === 'encendido' ? 'APROBADO' : e.codigo === 'qr' ? 'LEÍDO' : 'APROBADA',
        fondo: colores.verdeEtiquetaFondo,
        color: colores.verdeEtiquetaTexto,
      };
    case 'forzada':
      return { texto: 'FORZADA', fondo: colores.amarilloFondo, color: colores.amarilloTexto };
    case 'rechazada':
      return { texto: 'RECHAZADA', fondo: colores.rojoEtiquetaFondo, color: colores.rojoEtiquetaTexto };
    case 'omitida':
      return { texto: 'SIN VALIDAR', fondo: colores.grisFondo, color: colores.grisTexto };
    default:
      return { texto: 'PENDIENTE', fondo: colores.amarilloFondo, color: colores.amarilloTexto };
  }
}

/**
 * Sin señal: las evidencias del panel que no están completas ni guardadas en el teléfono (en cola). Una toma en cola cuenta como cubierta: la IA la valida al volver la señal y,
 * si la rechaza, el servidor la acepta sola como forzada y avisa a Jefatura. Vacío = el registro fotográfico está completo para seguir.
 */
export function evidenciasSinCubrir(evidencias: readonly Pick<Evidencia, 'codigo' | 'estado'>[], enCola: ReadonlySet<string>): string[] {
  return evidencias.filter((e) => !estaCompleta(e) && !enCola.has(e.codigo)).map((e) => e.codigo);
}

/** "5 de 9 completas"; con tomas esperando a la IA: "0 de 9 completas · 9 por validar". */
export function textoAvanceConCola(c: Pick<CabeceraEvidencias, 'completas' | 'total'>, porValidar: number): string {
  return porValidar > 0 ? `${textoAvance(c)} · ${porValidar} por validar` : textoAvance(c);
}


/** "5 de 9 completas". */
export function textoAvance(c: Pick<CabeceraEvidencias, 'completas' | 'total'>): string {
  return `${c.completas} de ${c.total} completas`;
}

/** Bajo "Guardar y volver" cuando está bloqueado: "Faltan 4 evidencias · (*) obligatorias para cerrar el equipo." */
export function textoFaltan(c: Pick<CabeceraEvidencias, 'completas' | 'total'>): string {
  const n = c.total - c.completas;
  return `${n === 1 ? 'Falta 1 evidencia' : `Faltan ${n} evidencias`} · (*) obligatorias para cerrar el equipo.`;
}

/** "1 evidencia forzada · registrada como excepción y visible para Jefatura." */
export function textoForzadas(n: number): string {
  return `${n} ${n === 1 ? 'evidencia forzada' : 'evidencias forzadas'} · registrada${n === 1 ? '' : 's'} como excepción y visible para Jefatura.`;
}

/** "0:04" para la duración del microvideo. */
export function textoDuracion(seg: number | null | undefined): string {
  const s = Math.max(0, Math.round(seg ?? 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Se puede detener la grabación desde el mínimo: 3 s en el encendido, 1 s en un video adicional. */
export function puedeDetener(seg: number, minimo: number = DURACION_MIN_SEG): boolean {
  return seg >= minimo;
}

/** Avance de la barra de grabación (0 a 1 sobre el máximo de 5 s). */
export function progresoGrabacion(seg: number): number {
  return Math.max(0, Math.min(1, seg / DURACION_MAX_SEG));
}

/** El motivo escrito para forzar una foto rechazada: de 3 a 300 caracteres. */
export function motivoForzarValido(texto: string): boolean {
  const n = texto.trim().length;
  return n >= MIN_MOTIVO_FORZAR && n <= MAX_MOTIVO_FORZAR;
}

/** Lo que leyó la IA de la placa, para "LO QUE LEYÓ LA IA". */
export function datosPlaca(d: DatosIa | null | undefined): { clave: string; valor: string }[] {
  if (!d) return [];
  const filas: [string, unknown][] = [
    ['Marca', d.marca],
    ['Modelo', d.modelo],
    ['Serie', d.serie],
    ['Capacidad máxima', d.capacidad],
  ];
  return filas.filter(([, v]) => typeof v === 'string' && v.trim()).map(([k, v]) => ({ clave: k, valor: String(v).trim() }));
}

/** Resultado de la IA sobre la hoja del informe: legibilidad, hoja completa y firma. */
export function datosInforme(d: DatosIa | null | undefined): { legibilidad: string | null; hojaCompleta: boolean | null; firmaVisible: boolean | null } {
  return {
    legibilidad: typeof d?.legibilidad === 'string' ? d.legibilidad : null,
    hojaCompleta: typeof d?.hojaCompleta === 'boolean' ? d.hojaCompleta : null,
    firmaVisible: typeof d?.firmaVisible === 'boolean' ? d.firmaVisible : null,
  };
}

/** La página que corresponde a la próxima captura del informe: la siguiente a las ya válidas (máximo 10). */
export function siguientePagina(paginas: number): number {
  return Math.min(10, Math.max(1, paginas + 1));
}

/** Convierte lo que llega del back (objeto) o de un texto JSON en los datos de la IA; cualquier otra cosa → null. */
export function leerDatosIa(valor: unknown): DatosIa | null {
  if (valor && typeof valor === 'object' && !Array.isArray(valor)) return valor as DatosIa;
  if (typeof valor === 'string') {
    try {
      const x: unknown = JSON.parse(valor);
      return x && typeof x === 'object' && !Array.isArray(x) ? (x as DatosIa) : null;
    } catch {
      return null;
    }
  }
  return null;
}

/** Etiqueta de una evidencia cuya toma está en el teléfono esperando señal para pasar por la IA. */
export const ETIQUETA_EN_COLA: EtiquetaEstado = { texto: 'EN COLA', fondo: colores.azulFondo, color: colores.azulTexto };

/** Banner del registro fotográfico: "2 evidencias esperando señal · se envían solas a la IA; hasta entonces no cuentan como completas." */
export function textoEnCola(n: number): string {
  return `${n} ${n === 1 ? 'evidencia esperando señal' : 'evidencias esperando señal'} · se ${n === 1 ? 'envía sola' : 'envían solas'} a la IA al recuperar la conexión; hasta entonces no ${n === 1 ? 'cuenta' : 'cuentan'} como completa${n === 1 ? '' : 's'}.`;
}

/**
 * La "evidencia" que abre la cámara para las fotos adicionales: no es una de las 9 del panel (no la devuelve el back), solo da el título y la
 * descripción al modal de captura. Son extras opcionales del servicio: no pasan por la IA y no cuentan para "Guardar y volver".
 */
export const EVIDENCIA_ADICIONAL: Evidencia = {
  orden: 10,
  codigo: 'adicional',
  nombre: 'Fotos adicionales',
  descripcion: 'Foto extra del servicio',
  obligatoria: false,
  medio: 'foto',
  estado: 'pendiente',
  idEvidencia: null,
  intento: null,
  esVideo: false,
  duracionSeg: null,
  paginas: 0,
  motivoRechazoIa: null,
  motivoForzado: null,
  forzadaPor: null,
  forzadaEn: null,
  intentosPrevios: 0,
  capturadaEn: null,
  resultadoIa: null,
  tieneCuadro: false,
};

/** La que abre la cámara para un video adicional (hasta 5 s): como las fotos adicionales, sin IA y fuera de las 9. */
export const VIDEO_ADICIONAL: Evidencia = {
  ...EVIDENCIA_ADICIONAL,
  orden: 11,
  codigo: 'video_adicional',
  nombre: 'Videos adicionales',
  descripcion: 'Video extra del servicio · máximo 5 s',
  medio: 'video',
  esVideo: true,
};

/** "menos de 1 min", "29 min", "2 h 5 min": cuánto tardó en llegar al servidor una toma hecha sin señal. */
export function textoRetraso(seg: number | null | undefined): string {
  const s = Math.max(0, Math.round(seg ?? 0));
  if (s < 60) return 'menos de 1 min';
  const min = Math.round(s / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const resto = min % 60;
  return resto === 0 ? `${h} h` : `${h} h ${resto} min`;
}

/** "3 fotos" o "2 videos" (suman los que esperan señal), con "· 1 esperando señal" si los hay. Los adicionales no tienen tope. */
export function textoAdicionales(subidas: number, enCola: number, que: 'foto' | 'video' = 'foto'): string {
  const total = subidas + enCola;
  const base = total === 1 ? `1 ${que}` : `${total} ${que}s`;
  return enCola > 0 ? `${base} · ${enCola} esperando señal` : base;
}

/** Título de la cabecera: "SERVICIO: MC · Báscula Camionera #01". */
export function tituloServicio(c: Pick<CabeceraEvidencias, 'servicioSigla' | 'nombre' | 'numero'>): string {
  return `SERVICIO: ${c.servicioSigla ? `${c.servicioSigla} · ` : ''}${c.nombre} #${String(c.numero).padStart(2, '0')}`;
}

/** Tomas que la IA compara con la foto Inicial para verificar que sea la misma balanza: se piden después de ella. */
export const CODIGOS_MISMA_BALANZA: readonly string[] = ['encendido', 'desmontaje', 'abierto', 'prueba', 'final'];

/** True si antes de esta toma hay que tomar la Inicial (todavía no está en el servidor ni guardada en el teléfono). */
export function faltaInicial(codigo: string, evidencias: readonly { codigo: string; idEvidencia: number | null }[], enCola: ReadonlySet<string>): boolean {
  if (!CODIGOS_MISMA_BALANZA.includes(codigo)) return false;
  return !enCola.has('inicial') && !evidencias.some((e) => e.codigo === 'inicial' && e.idEvidencia !== null);
}

