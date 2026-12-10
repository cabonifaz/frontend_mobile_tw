import type { CabeceraInforme } from '@/api/informe';
import { ESTILOS_HOJA, encabezadoHoja, hojaCabecera } from '@/utilidades/hojaCabeceraHtml';

/**
 * "Cabecera del informe" · FORMATO DE CAMPO armado EN EL TELÉFONO (sin señal): el mismo diseño que el PDF del servidor (GeneradorFormatoCampoPdf) en HTML para expo-print.
 * Lleva los datos de la cabecera ya conocidos (lo que falta sale como línea para escribir) y, EN BLANCO para llenar a mano al imprimir, las Variables ambientales y
 * los Ensayos y calibración (pesaje y excentricidad), Primero va la hoja según el trabajo (hojaCabeceraHtml). Función pura.
 */

/** Filas de pesaje en blanco (la app acepta hasta 12). Igual que el servidor. */
export const FILAS_PESAJE = 10;
/** 1 centro y 2 a 5 esquinas (plato triangular usa 4). Igual que el servidor. */
export const POSICIONES_EXCENTRICIDAD = ['Centro', 'Esquina 2', 'Esquina 3', 'Esquina 4', 'Esquina 5'];

const campo = (etiqueta: string, flex = 1): string => `<div class="campo" style="flex:${flex}"><div class="raya"></div><span>${etiqueta}</span></div>`;
const casillas = '<span class="cas"></span> Conforme &nbsp;<span class="cas"></span> Fuera EMP';
const grilla = (cabeceras: string[], filas: string[][], conResultado: boolean): string =>
  `<table class="g"><tr>${cabeceras.map((h) => `<th>${h}</th>`).join('')}</tr>${filas
    .map((f) => `<tr>${f.map((c) => `<td>${c}</td>`).join('')}${conResultado ? `<td class="res">${casillas}</td>` : ''}</tr>`)
    .join('')}</table>`;

export function htmlFormatoCampo(c: CabeceraInforme, generadoEn: Date = new Date()): string {
  const lima = new Date(generadoEn.getTime() - 5 * 3_600_000).toISOString();
  const fecha = `${lima.slice(8, 10)}/${lima.slice(5, 7)}/${lima.slice(0, 4)} ${lima.slice(11, 16)}`;
  const pesaje = Array.from({ length: FILAS_PESAJE }, (_, i) => [String(i + 1), '', '', '', '']);
  const excentricidad = POSICIONES_EXCENTRICIDAD.map((p) => [p, '', '', '']);

  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { margin: 30px; }
    body { font-family: Helvetica, Arial, sans-serif; font-size: 11px; color: #0F172A; margin: 0; }
    ${ESTILOS_HOJA}
    h2 { font-size: 13px; color: #0057B8; margin: 14px 0 4px; display: inline-block; }
    .gris { color: #64748B; } .peq { font-size: 9.5px; } .fila { display: flex; gap: 14px; }
    .ayuda { color: #64748B; font-size: 9.5px; margin-left: 8px; }
    table.g { width: 100%; border-collapse: collapse; margin: 3px 0 4px; } table.g th { background: #EFF4FF; border: 0.6px solid #CBD5E1; padding: 3px; font-size: 9.5px; text-align: left; }
    table.g td { border: 0.6px solid #CBD5E1; height: 20px; padding: 0 4px; font-size: 10px; } td.res { width: 130px; font-size: 9px; white-space: nowrap; }
    .cas { display: inline-block; width: 8px; height: 8px; border: 0.8px solid #0F172A; vertical-align: -1px; }
    .campo { display: flex; flex-direction: column; } .campo .raya { border-bottom: 0.6px solid #64748B; height: 16px; } .campo span { color: #64748B; font-size: 8.5px; }
    .sub { font-weight: bold; margin-top: 8px; display: flex; justify-content: space-between; } .forma { font-weight: normal; font-size: 10px; } .forma .cas { margin-left: 6px; }
    .nobreak { page-break-inside: avoid; } .pie { margin-top: 14px; font-size: 8.5px; color: #64748B; }
  </style></head><body>
  ${encabezadoHoja(c, 'PARA LLENAR A MANO', 'Generado en el teléfono (sin señal)')}
  ${hojaCabecera(c, true)}
  <div class="salto">${encabezadoHoja(c, 'PARA LLENAR A MANO')}</div>
  <h2>Variables ambientales</h2><span class="ayuda">Mide al inicio y al final del trabajo en el equipo.</span>
  ${grilla(['Variable', 'Inicial', 'Hora', 'Final', 'Hora'], [['Temperatura (°C)', '', '', '', ''], ['Humedad relativa (%HR)', '', '', '', '']], false)}
  <div class="fila">${campo('Procedencia del equipo (N.I = no indicado)', 2)}${campo('Fecha')}</div>

  <h2>Ensayos y calibración</h2><span class="ayuda">Error E = Indicación I − Carga L. Marca el resultado según el EMP.</span>
  <div class="fila">${campo('Patrón / juego de pesas usado', 2)}${campo('Certificado del patrón')}</div>
  <div class="sub">Pesaje (linealidad)</div>
  ${grilla(['N°', 'Carga L', 'Indicación I', 'Error E', 'EMP (±)', 'Resultado'], pesaje, true)}

  <div class="nobreak">
    <div class="sub">Excentricidad <span class="forma">Forma del plato: <span class="cas"></span> Rectangular <span class="cas"></span> Circular <span class="cas"></span> Triangular</span></div>
    ${campo('Carga de excentricidad (L)')}
    ${grilla(['Posición', 'Indicación I', 'Error E', 'EMP (±)', 'Resultado'], excentricidad, true)}
    <div class="gris peq">Plato triangular: deja en blanco la Esquina 5.</div>
  </div>

  <div class="pie">Formato de campo armado en el teléfono el ${fecha} (hora de Lima). Los valores escritos a mano se registran luego en la app; no reemplaza al informe técnico oficial.</div>
  </body></html>`;
}
