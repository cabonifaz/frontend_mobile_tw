import type { CabeceraInforme } from '@/api/informe';
import { documentoHoja } from '@/utilidades/hojaCabeceraHtml';

/**
 * "Cabecera del informe" · FORMATO DE CAMPO armado EN EL TELÉFONO (sin señal): igual que el PDF del servidor (GeneradorFormatoCampoPdf), una sola página con la hoja
 * según el trabajo, los datos ya conocidos y en blanco lo que se registra en planta, para llenarlo a mano. Función pura.
 */
export const htmlFormatoCampo = (c: CabeceraInforme): string => documentoHoja(c, 'PARA LLENAR A MANO', true, 'Generado en el teléfono (sin señal)');
