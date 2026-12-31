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

/**
 * M18 — Lo que el técnico guardó en el teléfono del trabajo de una evaluación y todavía no se envió (de un equipo, o de todos los equipos si no se indica `idEquipo`), más
 * cuántos registros se enviaron desde que abrió la app: la pantalla suma `enviadas` a la clave de su consulta para volver a leer del servidor cuando el envío termina.
 */
export function useEvaluacionEquipoPendiente(idUsuario: number, idEvaluacion: number, idEquipo?: number): Estado {
  const [estado, setEstado] = useState<Estado>({ pendientes: [], enviadas: enviadasEvaluacionEquipoDesdeApertura(), cargado: false });

  useEffect(() => {
    if (!idUsuario || !idEvaluacion) return;
    let vigente = true;
    const leer = () => {
      const consulta = idEquipo ? pendientesDeEquipoEvaluacion(idUsuario, idEvaluacion, idEquipo) : pendientesDeEvaluacion(idUsuario, idEvaluacion);
      void consulta.then((pendientes) => {
        if (vigente) setEstado({ pendientes, enviadas: enviadasEvaluacionEquipoDesdeApertura(), cargado: true });
      });
    };
    leer();
    const dejar = suscribirColaEvaluacionEquipo(leer);
    return () => {
      vigente = false;
      dejar();
    };
  }, [idUsuario, idEvaluacion, idEquipo]);

  return idUsuario && idEvaluacion ? estado : { ...estado, cargado: true };
}
