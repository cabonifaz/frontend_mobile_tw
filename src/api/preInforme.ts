import { requireOptionalNativeModule } from 'expo';
import { entorno } from '@/config/entorno';
import { htmlFormatoCampo } from '@/utilidades/formatoCampoHtml';
import { PAPEL_A4 } from '@/utilidades/hojaCabeceraHtml';
import { htmlPreInforme } from '@/utilidades/preInformeHtml';
import { sistemaArchivos } from './archivosLocales';
import type { CabeceraInforme } from './informe';

/**
 * Pre-informe — PDF de la cabecera del informe del equipo, para imprimirlo y que lo firme el encargado de planta. Es OPCIONAL: no cuenta para que la etapa quede conforme.
 *   GET api/movil/servicios/{idOs}/equipos/{idOsEquipo}/cabecera-informe/pdf
 * Con señal el PDF lo GENERA el servidor con lo ya guardado de la cabecera y solo si está completa (si falta algo responde 400). Sin señal la app lo arma en el teléfono
 * con lo guardado en él (`generarPreInformeLocal`, expo-print): es un BORRADOR marcado como tal. La app lo deja en la carpeta `pre-informes` (se sobrescribe en cada
 * descarga) y lo abre con el lector de PDF del teléfono, desde donde se imprime o se comparte (`abrirPdf`).
 * No es el informe oficial: no asigna N° de informe ni cambia nada.
 */
const CARPETA = 'pre-informes';

export async function descargarPreInforme(token: string, idOs: number, idOsEquipo: number): Promise<string> {
  if (entorno.usarMock) throw new Error('El pre-informe se genera en el servidor: no está disponible en el modo demo.');
  const f = sistemaArchivos();
  if (!f) throw new Error('Esta versión de la app no puede guardar archivos. Instala la última.');
  const dir = new f.Directory(f.Paths.document, CARPETA);
  dir.create({ idempotent: true, intermediates: true });
  const destino = new f.File(dir, `pre-informe-${idOs}-${idOsEquipo}.pdf`);
  try {
    await f.File.downloadFileAsync(`${entorno.apiUrl}/api/movil/servicios/${encodeURIComponent(String(idOs))}/equipos/${encodeURIComponent(String(idOsEquipo))}/cabecera-informe/pdf`, destino, {
      headers: { Authorization: `Bearer ${token}` },
      idempotent: true,
    });
  } catch {
    throw new Error('No se pudo generar el pre-informe. Verifica que la cabecera esté completa y guardada, y que tengas conexión.');
  }
  if (!destino.exists || destino.size === 0) {
    try {
      destino.delete();
    } catch {
      // nada que borrar
    }
    throw new Error('No se pudo descargar el pre-informe. Inténtalo de nuevo.');
  }
  return destino.uri;
}

/** ¿Esta app trae el módulo para armar PDF en el teléfono? (las instaladas antes de agregarlo no.) */
export const puedeGenerarPreInformeLocal = (): boolean => !entorno.usarMock && sistemaArchivos() !== null && requireOptionalNativeModule('ExpoPrint') !== null;

/** Arma el pre-informe (borrador) en el teléfono con la cabecera guardada, incluida la que espera señal para enviarse. Devuelve la ruta del PDF. */
export async function generarPreInformeLocal(cabecera: CabeceraInforme, idOs: number, idOsEquipo: number): Promise<string> {
  const f = sistemaArchivos();
  if (!f || !requireOptionalNativeModule('ExpoPrint')) throw new Error('Esta versión de la app no puede armar el PDF sin conexión. Instala la última o descárgalo con señal.');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Print = require('expo-print') as typeof import('expo-print');
  try {
    const { uri } = await Print.printToFileAsync({ html: htmlPreInforme(cabecera), ...PAPEL_A4, base64: false });
    const dir = new f.Directory(f.Paths.document, CARPETA);
    dir.create({ idempotent: true, intermediates: true });
    const destino = new f.File(dir, `pre-informe-borrador-${idOs}-${idOsEquipo}.pdf`);
    if (destino.exists) destino.delete();
    await new f.File(uri).copy(destino);
    return destino.uri;
  } catch {
    throw new Error('No se pudo armar el PDF en el teléfono. Inténtalo de nuevo.');
  }
}

// ── "Cabecera del informe" · formato de campo (Servicio Programado) ───────────────────────────────────────────────────────
//   GET api/movil/servicios/{idOs}/equipos/{idOsEquipo}/cabecera-informe/formato-campo/pdf
// Datos de la cabecera ya conocidos en una sola hoja según el trabajo, con lo que se registra en planta EN BLANCO para llenar a mano. No exige la cabecera completa:
// se puede sacar antes de llegar (OS programada, en ruta, en ejecución o pausada). Sin señal se arma en el teléfono con la cabecera guardada (`generarFormatoCampoLocal`).
const CARPETA_FORMATO = 'cabecera-informe';

export async function descargarFormatoCampo(token: string, idOs: number, idOsEquipo: number): Promise<string> {
  if (entorno.usarMock) throw new Error('El formato de campo se genera en el servidor: no está disponible en el modo demo.');
  const f = sistemaArchivos();
  if (!f) throw new Error('Esta versión de la app no puede guardar archivos. Instala la última.');
  const dir = new f.Directory(f.Paths.document, CARPETA_FORMATO);
  dir.create({ idempotent: true, intermediates: true });
  const destino = new f.File(dir, `cabecera-informe-${idOs}-${idOsEquipo}.pdf`);
  try {
    await f.File.downloadFileAsync(
      `${entorno.apiUrl}/api/movil/servicios/${encodeURIComponent(String(idOs))}/equipos/${encodeURIComponent(String(idOsEquipo))}/cabecera-informe/formato-campo/pdf`,
      destino,
      { headers: { Authorization: `Bearer ${token}` }, idempotent: true },
    );
  } catch {
    throw new Error('No se pudo descargar la cabecera del informe. Verifica tu conexión e inténtalo de nuevo.');
  }
  if (!destino.exists || destino.size === 0) {
    try {
      destino.delete();
    } catch {
      // nada que borrar
    }
    throw new Error('No se pudo descargar la cabecera del informe. Inténtalo de nuevo.');
  }
  return destino.uri;
}

/** Arma el formato de campo en el teléfono (sin señal) con la cabecera guardada. Devuelve la ruta del PDF. */
export async function generarFormatoCampoLocal(cabecera: CabeceraInforme, idOs: number, idOsEquipo: number): Promise<string> {
  const f = sistemaArchivos();
  if (!f || !requireOptionalNativeModule('ExpoPrint')) throw new Error('Esta versión de la app no puede armar el PDF sin conexión. Instala la última o descárgalo con señal.');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Print = require('expo-print') as typeof import('expo-print');
  try {
    const { uri } = await Print.printToFileAsync({ html: htmlFormatoCampo(cabecera), ...PAPEL_A4, base64: false });
    const dir = new f.Directory(f.Paths.document, CARPETA_FORMATO);
    dir.create({ idempotent: true, intermediates: true });
    const destino = new f.File(dir, `cabecera-informe-borrador-${idOs}-${idOsEquipo}.pdf`);
    if (destino.exists) destino.delete();
    await new f.File(uri).copy(destino);
    return destino.uri;
  } catch {
    throw new Error('No se pudo armar el PDF en el teléfono. Inténtalo de nuevo.');
  }
}

// ── Seguimiento de Jefatura: la cabecera del informe de un equipo del servicio ─────────────────────────────────────────────
//   GET api/movil/jefatura/servicios/{idOs}/equipos/{idOsEquipo}/cabecera/pdf
// Con lo que el técnico lleva guardado (no exige la cabecera completa) y el diseño según el trabajo; si todavía no registra nada, el servidor entrega la hoja para llenar a mano,
// la misma del técnico. Exige conexión: el alcance del jefe lo valida el servidor.
export async function descargarCabeceraJefatura(token: string, idOs: number, idOsEquipo: number): Promise<string> {
  if (entorno.usarMock) throw new Error('La cabecera se genera en el servidor: no está disponible en el modo demo.');
  const f = sistemaArchivos();
  if (!f) throw new Error('Esta versión de la app no puede guardar archivos. Instala la última.');
  const dir = new f.Directory(f.Paths.document, CARPETA_FORMATO);
  dir.create({ idempotent: true, intermediates: true });
  const destino = new f.File(dir, `cabecera-jefatura-${idOs}-${idOsEquipo}.pdf`);
  try {
    await f.File.downloadFileAsync(
      `${entorno.apiUrl}/api/movil/jefatura/servicios/${encodeURIComponent(String(idOs))}/equipos/${encodeURIComponent(String(idOsEquipo))}/cabecera/pdf`,
      destino,
      { headers: { Authorization: `Bearer ${token}` }, idempotent: true },
    );
  } catch {
    throw new Error('No se pudo descargar la cabecera. Revisa tu conexión e inténtalo de nuevo.');
  }
  if (!destino.exists || destino.size === 0) {
    try {
      destino.delete();
    } catch {
      // nada que borrar
    }
    throw new Error('No se pudo descargar la cabecera. Inténtalo de nuevo.');
  }
  return destino.uri;
}
