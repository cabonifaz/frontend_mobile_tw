/** Clave de un informe «provisional» (cierre guardado sin señal): `prov-<idOsEquipo>`. El servidor no la conoce; la cola de firmas la cambia por la real al enviar. */
const CLAVE = /^prov-(\d+)$/;

export const esClaveProvisional = (c: string): boolean => CLAVE.test(c);
export const idEquipoDeClaveProvisional = (c: string): number | null => {
  const m = CLAVE.exec(c);
  return m ? Number(m[1]) : null;
};
export const claveProvisional = (idOsEquipo: number): string => `prov-${idOsEquipo}`;
