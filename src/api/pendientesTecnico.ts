import { entorno } from '@/config/entorno';
import { informesPorFirmar, progresoTerminado, type OsPorFirmar } from '@/utilidades/progreso';
import { obtenerFirmasConRespaldo } from './firmas';
import { listarProgreso, quitarProgreso } from './progreso';
import { obtenerObjetivos } from './ruta';
import { obtenerServiciosProgramadosConRespaldo } from './servicios';

/**
 * Lo que «Progreso Guardado» pregunta al servidor (con los mismos endpoints de siempre):
 *  - qué avances guardados en el teléfono ya se terminaron (o su objetivo cambió de equipo), para sacarlos de la lista;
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
