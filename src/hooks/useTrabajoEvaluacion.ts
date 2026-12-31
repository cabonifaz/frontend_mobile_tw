import { useMemo } from 'react';
import { ErrorApi } from '@/api/cliente';
import type { DatosEquipoEvaluacion } from '@/api/colaEvaluacionEquipo';
import { obtenerTrabajoEvaluacionConRespaldo } from '@/api/evaluacionEquipo';
import { useAccionesEvaluaciones } from '@/hooks/useAccionesEvaluaciones';
import { useConsulta } from '@/hooks/useConsulta';
import { useEvaluacionEquipoPendiente } from '@/hooks/useEvaluacionEquipoPendiente';
import { useSesion } from '@/sesion/SesionContext';
import { tituloEquipoEvaluacion } from '@/utilidades/evaluaciones';
import { trabajoEvaluacionConPendientes } from '@/utilidades/evaluacionEquipo';

/**
 * M18 — Trabajo de un equipo de una evaluación, leído con respaldo (sin señal muestra lo último descargado) y con lo guardado en el teléfono superpuesto.
 * Lo usan el hub `evaluacion-equipo` y las 4 etapas. `puedeRegistrar` = la evaluación está en ejecución (o el técnico la inició sin señal y aún no se envió).
 */
export function useTrabajoEvaluacion(idEvaluacion: number, idEquipo: number) {
  const { sesion } = useSesion();
  const idUsuario = sesion?.usuario.idUsuario ?? 0;
  const valido = Number.isInteger(idEvaluacion) && idEvaluacion > 0 && Number.isInteger(idEquipo) && idEquipo > 0;
  const { pendientes, enviadas, cargado } = useEvaluacionEquipoPendiente(idUsuario, idEvaluacion, idEquipo);
  const acciones = useAccionesEvaluaciones(idUsuario);

  const consulta = useConsulta(async (token) => {
    if (!valido) throw new ErrorApi('Evaluación o equipo no válido.', 400, 1);
    return obtenerTrabajoEvaluacionConRespaldo(token, idUsuario, idEvaluacion, idEquipo);
  }, `${idEvaluacion}|${idEquipo}|${enviadas}`);

  // `useConsulta` conserva el dato anterior mientras carga otra clave: solo se usa el que es de ESTE equipo de ESTA evaluación (nunca el de otro equipo).
  const trabajo = useMemo(() => {
    const d = consulta.datos?.datos;
    if (!d || d.evaluacion.idEvaluacion !== idEvaluacion || d.equipo.idEquipo !== idEquipo) return null;
    return trabajoEvaluacionConPendientes(d, pendientes);
  }, [consulta.datos, pendientes, idEvaluacion, idEquipo]);

  const iniciadaSinSenal = acciones.some((a) => a.idEvaluacion === idEvaluacion && a.accion === 'iniciar');
  const finalizadaSinSenal = acciones.some((a) => a.idEvaluacion === idEvaluacion && a.accion === 'finalizar');
  const puedeRegistrar = !!trabajo && !finalizadaSinSenal && (trabajo.evaluacion.estado === 'en_ejecucion' || iniciadaSinSenal) && !trabajo.informe?.generado && !trabajo.cierreProvisional;

  const datosCola: DatosEquipoEvaluacion | null = useMemo(
    () =>
      trabajo && idUsuario
        ? { idUsuario, idEvaluacion, idEquipo, numeroEvaluacion: trabajo.evaluacion.numeroEvaluacion, equipo: tituloEquipoEvaluacion(trabajo.equipo) }
        : null,
    [trabajo, idUsuario, idEvaluacion, idEquipo],
  );

  return {
    sesion,
    idUsuario,
    valido,
    trabajo,
    datosCola,
    pendientes,
    cargando: consulta.cargando || !cargado,
    recargando: consulta.recargando,
    error: consulta.error,
    recargar: consulta.recargar,
    sinConexion: consulta.datos?.sinConexion ?? false,
    guardadoEn: consulta.datos?.guardadoEn ?? null,
    puedeRegistrar,
  };
}
