import { capturasPendientes } from './colaEvidencias';
import { firmasPendientesDeOs, type FirmaPendiente } from './colaFirmas';
import { listarPendientesTrabajo } from './colaTrabajo';
import { ErrorApi } from './cliente';
import { obtenerFirmasConRespaldo, type Firmas, type InformeFirma, type ResponsableFirma } from './firmas';
import type { ConRespaldo } from './respaldo';
import type { CabeceraInforme } from './informe';
import { leerRespaldo } from './respaldo';
import { claveProvisional } from '@/utilidades/clavesProvisionales';

/**
 * Contingencia sin señal — informe «provisional».
 *
 * Con el cierre provisional guardado en el teléfono el informe todavía no existe en el servidor, pero el cliente puede firmarlo ya. Ese informe se muestra en la lista de
 * firmas con la clave `prov-<idOsEquipo>` (el servidor no la conoce) y el responsable de la cabecera. La firma queda en la cola de firmas; al volver la señal se envía el
 * cierre, se genera el informe, la cola busca la clave real de ese equipo y recién entonces manda la firma (`colaFirmas.ts`).
 * Se puede firmar en el dispositivo, dejar «cliente ausente» o fotografiar el formato físico; link y QR exigen conexión.
 */

/** Lo que de este informe ya se firmó en el teléfono (sin enviar), como lo mostraría el servidor. */
function firmaEnTelefono(pendientes: FirmaPendiente[], clave: string): Pick<ResponsableFirma, 'firma' | 'modo' | 'firmadoEn' | 'trazos' | 'motivo'> | null {
  const p = pendientes.find((x) => (x.tipo === 'responsable' || x.tipo === 'responsable_fisico') && x.clave === clave);
  if (!p) return null;
  if (p.tipo === 'responsable_fisico') return { firma: 'firmado', modo: 'fisico', firmadoEn: null, trazos: null, motivo: null };
  const f = (p.cuerpo as { firma: { modo: 'dispositivo' | 'ausente'; trazos?: [number, number][][]; motivo?: string } }).firma;
  if (f.modo === 'ausente') return { firma: 'ausente', modo: 'ausente', firmadoEn: null, trazos: null, motivo: f.motivo ?? null };
  return { firma: 'firmado', modo: 'dispositivo', firmadoEn: null, trazos: f.trazos ? { trazos: f.trazos } : null, motivo: null };
}

/**
 * Agrega a la lista de firmas los informes de los equipos con cierre provisional guardado en el teléfono (los que el servidor aún no tiene generados).
 * Sin cierres provisionales devuelve la misma lista.
 */
export async function conInformesProvisionales(idUsuario: number, idOs: number, base: Firmas): Promise<Firmas> {
  if (idUsuario <= 0) return base;
  const cierres = (await listarPendientesTrabajo(idUsuario)).filter((p) => p.tipo === 'cierre' && p.idOs === idOs);
  if (cierres.length === 0) return base;
  const pendientes = await firmasPendientesDeOs(idUsuario, idOs);

  const informes = [...base.informes];
  const responsables = [...base.responsables];
  for (const cierre of cierres) {
    const existente = informes.find((i) => i.idOsEquipo === cierre.idOsEquipo);
    if (existente?.completo) continue; // el servidor ya lo generó: se firma con su clave real
    const cabecera = await leerRespaldo<CabeceraInforme>(idUsuario, `informe.${idOs}.${cierre.idOsEquipo}`).catch(() => null);
    const nombre = (existente?.responsable ?? cabecera?.datos.responsableNombre ?? '').trim();
    const cargo = existente?.cargo ?? cabecera?.datos.responsableCargo ?? null;
    const telefono = existente?.telefono ?? cabecera?.datos.responsableTelefono ?? null;
    const clave = claveProvisional(cierre.idOsEquipo);
    const hecho = firmaEnTelefono(pendientes, clave);
    const nuevo: InformeFirma = {
      idOsEquipo: cierre.idOsEquipo,
      idInforme: null,
      numeroInforme: 'PROVISIONAL',
      equipo: existente?.equipo ?? cierre.equipo,
      codigoEquipo: existente?.codigoEquipo ?? null,
      completo: nombre !== '',
      motivo: nombre !== '' ? null : 'Falta «Quien atiende en planta» en la cabecera del informe.',
      responsable: nombre || null,
      cargo,
      telefono,
      clave: nombre !== '' ? clave : null,
      firma: hecho?.firma === 'firmado' ? 'firmado' : hecho?.firma === 'ausente' ? 'ausente' : 'pendiente',
      firmadoEn: hecho?.firmadoEn ?? null,
    };
    const i = informes.findIndex((x) => x.idOsEquipo === cierre.idOsEquipo);
    if (i >= 0) informes[i] = nuevo;
    else informes.push(nuevo);
    if (nombre !== '') {
      responsables.push({
        clave,
        nombre,
        cargo,
        telefono,
        nInformes: 1,
        informes: 'PROVISIONAL',
        firma: nuevo.firma,
        modo: hecho?.modo ?? null,
        resuelto: nuevo.firma === 'firmado',
        firmadoEn: hecho?.firmadoEn ?? null,
        firmante: null,
        motivo: hecho?.motivo ?? null,
        trazos: hecho?.trazos ?? null,
      });
    }
  }
  const completos = informes.filter((i) => i.completo).length;
  return { ...base, informes, responsables, cabecera: { ...base.cabecera, completos: Math.max(base.cabecera.completos, completos) } };
}

/** Registros de la OS que siguen guardados en el teléfono (trabajo, fotos y firmas). La constancia solo se hace cuando es 0. */
export async function registrosSinEnviarDeOs(idUsuario: number, idOs: number): Promise<number> {
  if (idUsuario <= 0 || idOs <= 0) return 0;
  const [trabajo, fotos, firmas] = await Promise.all([listarPendientesTrabajo(idUsuario), capturasPendientes(idUsuario, idOs), firmasPendientesDeOs(idUsuario, idOs)]);
  return trabajo.filter((p) => p.idOs === idOs).length + fotos.length + firmas.length;
}

/** Lista de firmas «vacía» armada solo con lo del teléfono: para cuando nunca se pudo descargar y hay cierres provisionales guardados. */
async function firmasSoloLocales(idUsuario: number, idOs: number): Promise<Firmas | null> {
  const cierres = (await listarPendientesTrabajo(idUsuario)).filter((p) => p.tipo === 'cierre' && p.idOs === idOs);
  if (cierres.length === 0) return null;
  return {
    cabecera: {
      idOs,
      numeroOs: cierres[0].numeroOs,
      cliente: null,
      plazoHoras: 48,
      segundosRestantes: null,
      tacitaActiva: false,
      informes: 0,
      completos: 0,
      firmados: 0,
      responsables: 0,
      resueltos: 0,
      listo: false,
      constanciaFirmada: false,
      constanciaGenerada: false,
      cerrado: false,
    },
    informes: [],
    responsables: [],
  };
}

/**
 * La lista de firmas para la pantalla: lo del servidor (o lo último guardado) más los informes provisionales del teléfono. Sin señal y sin nada descargado, si hay un cierre
 * provisional guardado se arma solo con lo local para poder firmar; si no hay nada que mostrar, devuelve el error de conexión como siempre.
 */
export async function obtenerFirmasParaFirmar(token: string, idUsuario: number, idOs: number): Promise<ConRespaldo<Firmas>> {
  try {
    const r = await obtenerFirmasConRespaldo(token, idUsuario, idOs);
    return { ...r, datos: await conInformesProvisionales(idUsuario, idOs, r.datos) };
  } catch (e) {
    if (!(e instanceof ErrorApi) || e.estadoHttp !== 0) throw e;
    const local = await firmasSoloLocales(idUsuario, idOs);
    if (!local) throw e;
    return { datos: await conInformesProvisionales(idUsuario, idOs, local), sinConexion: true, guardadoEn: new Date() };
  }
}
