import type { CabeceraInforme } from '@/api/informe';
import { documentoHoja } from '@/utilidades/hojaCabeceraHtml';

/**
 * Pre-informe generado EN EL TELÉFONO (sin señal): igual que el PDF del servidor (GeneradorPreInformePdf), una sola página con la hoja según el trabajo.
 * Es un BORRADOR: lleva la marca «generado en el teléfono»; el pre-informe del servidor se descarga con señal. Función pura.
 */
export const htmlPreInforme = (c: CabeceraInforme): string => documentoHoja(c, 'DOCUMENTO NO OFICIAL', false, 'BORRADOR generado en el teléfono');
