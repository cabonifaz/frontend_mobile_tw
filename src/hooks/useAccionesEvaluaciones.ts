import { useEffect, useState } from 'react';
import { evaluacionesPendientes, suscribirColaEvaluaciones, type AccionEvaluacionPendiente } from '@/api/colaEvaluaciones';

/**
 * Acciones de evaluaciones (Iniciar / Finalizar) que el técnico hizo sin conexión y aún no se enviaron (M18).
 * Mientras existan, la agenda y el detalle muestran la evaluación ya en el estado nuevo (`aplicarAccionesPendientes`) con la marca «POR ENVIAR».
 */
export function useAccionesEvaluaciones(idUsuario: number | undefined): AccionEvaluacionPendiente[] {
  const [pendientes, setPendientes] = useState<AccionEvaluacionPendiente[]>([]);

  useEffect(() => {
    let vigente = true;
    const leerCola = async () => {
      const lista = idUsuario ? await evaluacionesPendientes(idUsuario) : [];
      if (vigente) setPendientes(lista);
    };
    void leerCola();
    const baja = suscribirColaEvaluaciones(() => void leerCola());
    return () => {
      vigente = false;
      baja();
    };
  }, [idUsuario]);

  return pendientes;
}
