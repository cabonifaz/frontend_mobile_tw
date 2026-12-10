/**
 * Pista en pantalla mientras se encuadra la etiqueta del equipo (evidencia «QR»): dice si el QR que ve la cámara parece de este equipo, también sin conexión.
 * Es solo una pista: quien decide es el servidor (SP_RegistrarEvidenciaMovil) con el texto del QR y lo que la IA lee en la foto.
 * Coincide si el código leído (sin distinguir mayúsculas) es el N/S, el código del cliente o el COD TW del equipo, o si un texto más largo contiene
 * el COD TW o el código del cliente (de 5 o más caracteres). Una etiqueta QR de TW (enlace q.me-qr.com/… o tw.com.pe/e/…) no trae el código:
 * la reconoce el servidor por un vínculo que la app no tiene.
 */
export interface DatosEquipoQr {
  codigoTw: string | null;
  codigoCliente: string | null;
  numeroSerie: string | null;
}

export type ResultadoQrLocal = 'coincide' | 'etiqueta_tw' | 'no_coincide' | 'invalido';

const ETIQUETA_TW = /^https?:\/\/(q\.me-qr\.com\/[A-Za-z0-9_-]{4,40}|(www\.)?tw\.com\.pe\/e\/[A-Za-z0-9_-]{3,40})\/?([?#].*)?$/;

export function evaluarQrLocal(contenido: string, equipo: DatosEquipoQr): ResultadoQrLocal {
  const leido = contenido.trim();
  const codigo = leido.toUpperCase();
  if (!codigo || codigo.length > 300) return 'invalido';
  const mayus = (v: string | null) => v?.trim().toUpperCase() ?? '';
  if ([equipo.numeroSerie, equipo.codigoCliente, equipo.codigoTw].some((v) => mayus(v) !== '' && mayus(v) === codigo)) return 'coincide';
  if ([equipo.codigoTw, equipo.codigoCliente].some((v) => mayus(v).length >= 5 && codigo.includes(mayus(v)))) return 'coincide';
  return ETIQUETA_TW.test(leido) ? 'etiqueta_tw' : 'no_coincide';
}
