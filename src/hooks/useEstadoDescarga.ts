import { useCallback, useEffect, useRef, useState } from 'react';
import { suscribirDescarga } from '@/api/descargaDelDia';
import { medirDescarga, type EstadoDescarga } from '@/api/estadoDescarga';

/**
 * Cuánto de lo necesario para trabajar sin señal está guardado en el teléfono (ver `api/estadoDescarga.ts`). Se mide al abrir la pantalla y cada vez que termina una
 * descarga (la automática o la del botón); `medir()` lo vuelve a medir a pedido. null mientras hace la primera medición.
 */
export function useEstadoDescarga(idUsuario: number | null | undefined): { estado: EstadoDescarga | null; medir: () => Promise<EstadoDescarga | null> } {
  const [estado, setEstado] = useState<EstadoDescarga | null>(null);
  const vigente = useRef(true);

  const medir = useCallback(async (): Promise<EstadoDescarga | null> => {
    if (!idUsuario) return null;
    const r = await medirDescarga(idUsuario);
    if (vigente.current) setEstado(r);
    return r;
  }, [idUsuario]);

  useEffect(() => {
    vigente.current = true;
    void medir();
    const baja = suscribirDescarga(() => void medir());
    return () => {
      vigente.current = false;
      baja();
    };
  }, [medir]);

  return { estado: idUsuario ? estado : null, medir };
}
