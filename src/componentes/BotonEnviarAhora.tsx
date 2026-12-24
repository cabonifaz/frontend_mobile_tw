import { useState } from 'react';
import { View } from 'react-native';
import { sincronizarTodo } from '@/api/sincronizador';
import { Aviso } from '@/componentes/Aviso';
import { Boton } from '@/componentes/Boton';

interface Props {
  token: string;
  idUsuario: number;
  /** Se llama al terminar el intento (haya enviado algo o no), para que la pantalla vuelva a leer lo suyo. */
  onTerminado: () => void;
}

/** «Enviar ahora»: acelera el envío de todo lo guardado en el teléfono (trabajo, fotos, firmas…) sin esperar al envío automático, y dice qué pasó. */
export function BotonEnviarAhora({ token, idUsuario, onTerminado }: Props) {
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<{ tipo: 'error' | 'info'; texto: string } | null>(null);

  async function enviar() {
    if (enviando || !token || idUsuario <= 0) return;
    setEnviando(true);
    setResultado(null);
    try {
      const r = await sincronizarTodo(token, idUsuario);
      if (r.sinConexion) setResultado({ tipo: 'error', texto: 'Sin conexión con el servidor: no se pudo enviar. Lo guardado sigue en el teléfono y se enviará solo cuando vuelva la señal.' });
      else if (r.avisos.length > 0) setResultado({ tipo: 'error', texto: r.avisos.join(' ') });
      else if (r.pendientes > 0) setResultado({ tipo: 'info', texto: `Se enviaron ${r.enviadas} registros; quedan ${r.pendientes} por enviar (algunos esperan a que el servidor procese el cierre). Toca de nuevo en unos segundos.` });
      else setResultado({ tipo: 'info', texto: r.enviadas > 0 ? `Listo: se enviaron ${r.enviadas} registros a la intranet.` : 'No había nada por enviar.' });
    } catch (e) {
      setResultado({ tipo: 'error', texto: e instanceof Error ? e.message : 'No se pudo enviar.' });
    } finally {
      setEnviando(false);
      onTerminado();
    }
  }

  return (
    <View style={{ gap: 10, marginBottom: 12 }} testID="enviar-ahora">
      <Boton titulo="Enviar ahora" onPress={() => void enviar()} cargando={enviando} />
      {resultado && <Aviso tipo={resultado.tipo} mensaje={resultado.texto} />}
    </View>
  );
}
