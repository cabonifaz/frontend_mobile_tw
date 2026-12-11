import { solicitar } from './cliente';
import { conRespaldo, type ConRespaldo } from './respaldo';
import { entorno } from '@/config/entorno';

/**
 * Historial de informes de un equipo (de esta orden y de las anteriores), solo consulta y sin precios.
 *   GET api/movil/servicios/{idOs}/equipos/{idOsEquipo}/historial → SP_ObtenerHistorialEquipoMovil
 * Sin conexión se muestra lo último que se consultó de ese equipo.
 */

export interface InformeHistorial {
  idInforme: number;
  numero: string;
  version: number;
  estado: string;
  /** yyyy-MM-dd */
  fecha: string | null;
  numeroOs: string | null;
  tipoServicio: string | null;
  tecnico: string | null;
  severidad: string | null;
  estadoEquipo: string | null;
  diagnostico: string | null;
  ensayos: number;
  ensayosNoConformes: number;
  deEstaOrden: boolean;
  fallas: { titulo: string; detalle: string | null }[];
  recomendaciones: string[];
}

export interface HistorialEquipo {
  equipo: { nombre: string; marca: string | null; modelo: string | null; numeroSerie: string | null; codigoTw: string | null; codigoCliente: string | null };
  informes: InformeHistorial[];
}

const DEMO: HistorialEquipo = {
  equipo: { nombre: 'Báscula Camionera', marca: 'Mettler Toledo', modelo: 'VTC-221', numeroSerie: 'MT-552', codigoTw: 'EQ-TW-2026-0501', codigoCliente: 'BAL-001' },
  informes: [
    {
      idInforme: 1, numero: 'INF-000123', version: 1, estado: 'aprobado', fecha: '2026-06-14', numeroOs: 'OS-000512', tipoServicio: 'Mantenimiento correctivo',
      tecnico: 'Juan Pérez', severidad: 'media', estadoEquipo: 'con_observaciones', diagnostico: 'Resultado de conformidad: Con observaciones. Se reemplazó una celda de carga y se calibró el equipo.',
      ensayos: 10, ensayosNoConformes: 0, deEstaOrden: false, fallas: [{ titulo: 'Celda de carga 2 inestable', detalle: 'Lectura variable en la esquina 2.' }], recomendaciones: ['Revisar el sellado de la caja de unión'],
    },
  ],
};

export async function obtenerHistorialEquipo(token: string, idUsuario: number, idOs: number, idOsEquipo: number): Promise<ConRespaldo<HistorialEquipo>> {
  if (entorno.usarMock) return { datos: DEMO, sinConexion: false, guardadoEn: new Date() };
  const ruta = `/api/movil/servicios/${encodeURIComponent(String(idOs))}/equipos/${encodeURIComponent(String(idOsEquipo))}/historial`;
  return conRespaldo(idUsuario, `historial.${idOs}.${idOsEquipo}`, async () => (await solicitar<HistorialEquipo>(ruta, { token })).datos!);
}
