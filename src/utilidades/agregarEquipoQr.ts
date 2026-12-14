import { agregarEquipoExistente, verificarEquipoExistente, type EquipoAgregado } from '@/api/ingresoEquipos';
import { confirmar } from '@/utilidades/dialogos';

/**
 * Agregar a la OS un equipo escaneado que no está en su lista (HU-22 y selección de equipo, HU-07):
 *   1. el servidor valida el código SIN agregarlo (mismo cliente, activo, validado…) y devuelve los datos del equipo y el objetivo que ocuparía;
 *   2. la app los muestra y pregunta si está seguro de registrarlo en esa orden;
 *   3. solo con el «Sí» se continúa. Si ocuparía el lugar del equipo de un objetivo sin iniciar, NO se cambia todavía: se envía la solicitud a Jefatura
 *      (`requiereAprobacion`) y el reemplazo se aplica cuando la aprueben. Sin objetivo elegido y con todos ya iniciados, se agrega como objetivo nuevo.
 * `objetivo` es el elegido (Selección de equipo o «Cambiar equipo»): puede estar iniciado y entonces, al aprobarse, empieza de cero. Sin él el servidor usa el primero sin iniciar.
 * Devuelve el equipo (agregado o pendiente de aprobación), o null si el técnico no confirmó. Los errores del servidor se propagan con su mensaje.
 */
export async function agregarEquipoPorQrConfirmando(
  token: string,
  idOs: number,
  numeroOs: string,
  codigo: string,
  objetivo?: { idOsEquipo: number; numero: number },
): Promise<EquipoAgregado | null> {
  const previo = await verificarEquipoExistente(token, idOs, codigo, objetivo?.idOsEquipo);
  const marcaModelo = [previo.marca, previo.modelo].map((v) => v?.trim()).filter(Boolean).join(' ');
  const datos = [
    previo.codigoTw,
    marcaModelo || null,
    previo.numSerie?.trim() ? `N/S: ${previo.numSerie.trim()}` : null,
    previo.codigoCliente?.trim() ? `Código del cliente: ${previo.codigoCliente.trim()}` : null,
    previo.ubicacion?.trim() ? `Ubicación: ${previo.ubicacion.trim()}` : null,
  ]
    .filter(Boolean)
    .join('\n');
  const reemplaza = previo.reemplazaCodigoTw?.trim();
  const destino = objetivo ? `el Objetivo ${objetivo.numero}` : 'su objetivo';
  const acepta = previo.requiereAprobacion
    ? await confirmar(
        'El reemplazo necesita aprobación',
        `${datos}\n\nOcuparía el lugar de ${reemplaza || 'otro equipo'}${previo.reemplazaNombre?.trim() ? ` (${previo.reemplazaNombre.trim()})` : ''} en ${destino}. Jefatura debe dar el visto bueno antes del cambio. Lo que ya esté registrado en ese objetivo se descarta y empieza de cero.\n\n¿Enviar la solicitud?`,
        'Sí, pedir aprobación',
        false,
      )
    : await confirmar(
        '¿Usar este equipo en la OS?',
        `${datos}\n\nSe agregará como un objetivo nuevo de ${numeroOs || 'la orden'} (todos los objetivos ya se iniciaron). Si querías cambiar el equipo de uno, cancela y usa «Cambiar equipo» en Objetivos de hoy.\n\n¿Estás seguro de registrarlo en esta orden?`,
        'Sí, registrarlo',
        false,
      );
  if (!acepta) return null;
  return agregarEquipoExistente(token, idOs, codigo, objetivo?.idOsEquipo);
}
