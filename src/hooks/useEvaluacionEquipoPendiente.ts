import { useEffect, useState } from 'react';
import {
  enviadasEvaluacionEquipoDesdeApertura,
  pendientesDeEquipoEvaluacion,
  pendientesDeEvaluacion,
  suscribirColaEvaluacionEquipo,
  type PendienteEvaluacionEquipo,
} from '@/api/colaEvaluacionEquipo';

interface Estado {
  pendientes: PendienteEvaluacionEquipo[];
  enviadas: number;
  /** Ya se leyó lo guardado en el teléfono. */
  cargado: boolean;
}

interface EstadoDe extends Estado {
  /** A qué usuario, evaluación y equipo corresponde lo leído (al cambiar de equipo no se debe mostrar lo del anterior). */
  clave: string;
}

/**
 * M18 — Lo que el técnico guardó en el teléfono del trabajo de una evaluación y todavía no se envió (de un equipo, o de todos los equipos si no se indica `idEquipo`), más
 * cuántos registros se enviaron desde que abrió la app: la pantalla suma `enviadas` a la clave de su consulta para volver a leer del servidor cuando el envío termina.
 */
export function useEvaluacionEquipoPendiente(idUsuario: number, idEvaluacion: number, idEquipo?: number): Estado {
  const clave = `${idUsuario}|${idEvaluacion}|${idEquipo ?? 0}`;
  const [estado, setEstado] = useState<EstadoDe>({ clave, pendientes: [], enviadas: enviadasEvaluacionEquipoDesdeApertura(), cargado: false });

  useEffect(() => {
    if (!idUsuario || !idEvaluacion) return;
    let vigente = true;
    const leer = () => {
      const consulta = idEquipo ? pendientesDeEquipoEvaluacion(idUsuario, idEvaluacion, idEquipo) : pendientesDeEvaluacion(idUsuario, idEvaluacion);
      void consulta.then((pendientes) => {
        if (vigente) setEstado({ clave, pendientes, enviadas: enviadasEvaluacionEquipoDesdeApertura(), cargado: true });
      });
    };
    leer();
    const dejar = suscribirColaEvaluacionEquipo(leer);
    return () => {
      vigente = false;
      dejar();
    };
  }, [idUsuario, idEvaluacion, idEquipo, clave]);

  if (!idUsuario || !idEvaluacion) return { pendientes: [], enviadas: estado.enviadas, cargado: true };
  // Lo leído para otro equipo no se usa: hasta leer el de este, sin pendientes y «no cargado»
  return estado.clave === clave ? estado : { pendientes: [], enviadas: estado.enviadas, cargado: false };
}
