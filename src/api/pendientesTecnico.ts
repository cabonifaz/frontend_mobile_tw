import { entorno } from '@/config/entorno';
import { informesPorFirmar, progresoTerminado, type OsPorFirmar } from '@/utilidades/progreso';
import { accionesPendientes } from './colaEquipos';
import { obtenerFirmasConRespaldo } from './firmas';
import { listarProgreso, quitarProgreso } from './progreso';
import { obtenerObjetivos } from './ruta';
import { obtenerServiciosProgramadosConRespaldo } from './servicios';
import { obtenerTrabajoEquipoConRespaldo } from './trabajo';

/**
 * Lo que «Progreso Guardado» pregunta al servidor (con los mismos endpoints de siempre):
 *  - qué avances guardados en el teléfono ya se terminaron (o su objetivo cambió de equipo), para sacarlos de la lista;
 *  - qué trabajos tienen el equipo en pausa, para pedir que se reanude antes de continuar;
 *  - qué órdenes tienen informes generados esperando firma, para llegar a ellos en un toque.
 */

/** Cuántas órdenes se consultan como mucho al buscar informes por firmar. */
const MAXIMO_ORDENES = 10;

/** Quita del teléfono los trabajos en el equipo que el servidor ya da por terminados. Sin señal no quita nada. */
export async function depurarProgreso(token: string, idUsuario: number): Promise<void> {
  if (entorno.usarMock || !token || !idUsuario) return;
  const servicios = (await listarProgreso(idUsuario)).filter((p) => p.tipo === 'servicio');
  for (const idOs of new Set(servicios.map((p) => Number(p.params.id)))) {
    try {
      const { resumen, equipos } = await obtenerObjetivos(token, idOs);
      // Por visitas la lista es solo la de una visita: que un equipo no esté en ella no significa que ya no exista
      for (const id of progresoTerminado(servicios.filter((p) => Number(p.params.id) === idOs), equipos, !resumen.idProgramacion)) await quitarProgreso(idUsuario, id);
    } catch {
      // Sin señal o la orden ya no responde: el avance se queda como está
    }
  }
}

/**
 * Ids de los avances cuyo equipo está en pausa. Manda lo último que hizo el técnico y aún no se envió (pausar o reanudar sin señal);
 * si no hay nada pendiente, el estado del servidor (sin señal, el último guardado). Si no se puede saber, no se marca.
 */
export async function obtenerProgresosPausados(token: string, idUsuario: number): Promise<Set<string>> {
  const pausados = new Set<string>();
  if (!token || !idUsuario) return pausados;
  const acciones = await accionesPendientes(idUsuario);
  const servicios = (await listarProgreso(idUsuario)).filter((p) => p.tipo === 'servicio');
  await Promise.all(
    servicios.map(async (p) => {
      const idOs = Number(p.params.id);
      const idOsEquipo = Number(p.params.equipo);
      if (!(idOs > 0) || !(idOsEquipo > 0)) return;
      const ultima = acciones.filter((x) => x.idOs === idOs && x.idOsEquipo === idOsEquipo).at(-1);
      if (ultima) {
        if (ultima.accion === 'pausar') pausados.add(p.id);
        return;
      }
      const r = await obtenerTrabajoEquipoConRespaldo(token, idUsuario, idOs, idOsEquipo).catch(() => null);
      if (r?.datos.cabecera.estado === 'pausado') pausados.add(p.id);
    }),
  );
  return pausados;
}

/** Las órdenes del técnico con informes listos y sin firmar (sin señal, lo último guardado en el teléfono). */
export async function obtenerInformesPorFirmar(token: string, idUsuario: number): Promise<OsPorFirmar[]> {
  const servicios = await obtenerServiciosProgramadosConRespaldo(token, idUsuario, '');
  const conInformes = servicios.filter((s) => s.objetivosCompletados > 0 || s.pendienteConformidad).slice(0, MAXIMO_ORDENES);
  const lista = await Promise.all(
    conInformes.map((s) =>
      obtenerFirmasConRespaldo(token, idUsuario, s.idOs, s.idProgramacion ?? null).then(
        (r): OsPorFirmar | null => {
          const os = informesPorFirmar(r.datos);
          return os && { ...os, idProgramacion: s.idProgramacion ?? null };
        },
        () => null,
      ),
    ),
  );
  return lista.filter((o): o is OsPorFirmar => o !== null);
}
