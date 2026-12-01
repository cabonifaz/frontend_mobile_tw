import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { obtenerCabeceraInformeConRespaldo } from '@/api/informe';
import { descargarFormatoCampo, generarFormatoCampoLocal, puedeGenerarPreInformeLocal } from '@/api/preInforme';
import { abrirPdf } from '@/api/procedimientos';
import { obtenerObjetivosConRespaldo, type ObjetivoEquipo } from '@/api/ruta';
import { Aviso } from '@/componentes/Aviso';
import { Boton } from '@/componentes/Boton';
import { useConsulta } from '@/hooks/useConsulta';
import { useSesion } from '@/sesion/SesionContext';
import { colores, radios } from '@/tema/colores';

interface Props {
  visible: boolean;
  idOs: number;
  onCerrar: () => void;
}

/**
 * Servicio Programado — "Cabecera del informe": el técnico elige el objetivo y descarga el PDF de la cabecera en FORMATO DE CAMPO (datos de la cabecera ya conocidos y,
 * en blanco para llenar a mano al imprimirlo, las Variables ambientales y los Ensayos y calibración). No exige la cabecera completa: se puede sacar antes de llegar.
 * Sin señal (o si el servidor no responde) se arma en el teléfono con la cabecera guardada, si esta versión de la app puede. Se abre con el lector de PDF del teléfono.
 */
export function CabeceraInformeModal(props: Props) {
  if (!props.visible) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={props.onCerrar}>
      <View style={estilos.velo}>
        <Contenido {...props} />
      </View>
    </Modal>
  );
}

function Contenido({ idOs, onCerrar }: Props) {
  const { sesion } = useSesion();
  const idUsuario = sesion?.usuario.idUsuario ?? 0;
  const [idOsEquipo, setIdOsEquipo] = useState<number | null>(null);
  const [descargando, setDescargando] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: 'error' | 'info'; texto: string } | null>(null);

  const { datos, cargando, error } = useConsulta((token) => obtenerObjetivosConRespaldo(token, idUsuario, idOs, true), `cabecera-objetivos|${idOs}`);
  const equipos = datos?.datos.equipos ?? [];

  async function descargar() {
    if (!sesion || idOsEquipo === null) return;
    setDescargando(true);
    setMensaje(null);
    try {
      let uri: string;
      try {
        uri = await descargarFormatoCampo(sesion.token, idOs, idOsEquipo);
      } catch (e) {
        // Sin señal o el servidor no respondió: se arma en el teléfono con la cabecera guardada, si esta versión puede
        if (!puedeGenerarPreInformeLocal()) throw e;
        const cab = await obtenerCabeceraInformeConRespaldo(sesion.token, idUsuario, idOs, idOsEquipo, true);
        uri = await generarFormatoCampoLocal(cab.datos, idOs, idOsEquipo);
        setMensaje({ tipo: 'info', texto: 'Sin conexión con el servidor: se armó en el teléfono con lo guardado.' });
      }
      await abrirPdf(uri);
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e instanceof Error ? e.message : 'No se pudo descargar la cabecera del informe.' });
    } finally {
      setDescargando(false);
    }
  }

  return (
    <View style={estilos.modal} testID="modal-cabecera-informe">
      <Pressable onPress={onCerrar} style={estilos.cerrar} hitSlop={12} accessibilityRole="button" accessibilityLabel="Cerrar">
        <Ionicons name="close" size={26} color={colores.titulo} />
      </Pressable>
      <Text style={estilos.titulo}>Cabecera del informe</Text>
      <Text style={estilos.subtitulo}>PDF para imprimir: Variables ambientales y Ensayos y calibración se llenan a mano.</Text>

      {cargando ? (
        <ActivityIndicator color={colores.primario} style={{ marginVertical: 30 }} />
      ) : error || !datos ? (
        <View style={{ marginTop: 14 }}>
          <Aviso tipo="error" mensaje={error ?? 'No se pudieron leer los objetivos.'} />
        </View>
      ) : (
        <ScrollView style={{ maxHeight: 480 }} keyboardShouldPersistTaps="handled">
          {datos.sinConexion && (
            <View style={{ marginTop: 12 }}>
              <Aviso mensaje="Sin conexión: se muestran los objetivos guardados en el teléfono." />
            </View>
          )}
          <Text style={estilos.etiqueta}>¿De qué objetivo? *</Text>
          {equipos.length === 0 ? (
            <Text style={estilos.ayuda}>Este servicio no tiene objetivos.</Text>
          ) : (
            equipos.map((o) => <FilaObjetivo key={o.idOsEquipo} o={o} activo={o.idOsEquipo === idOsEquipo} onPress={() => setIdOsEquipo(o.idOsEquipo)} />)
          )}

          {!!mensaje && (
            <View style={{ marginTop: 8 }}>
              <Aviso tipo={mensaje.tipo} mensaje={mensaje.texto} />
            </View>
          )}
          <View style={{ marginTop: 12 }}>
            <Boton titulo="Descargar PDF" onPress={() => void descargar()} cargando={descargando} deshabilitado={idOsEquipo === null} />
          </View>
        </ScrollView>
      )}
    </View>
  );
}

function FilaObjetivo({ o, activo, onPress }: { o: ObjetivoEquipo; activo: boolean; onPress: () => void }) {
  const detalle = [o.marca, o.modelo, o.numeroSerie ? `Serie ${o.numeroSerie}` : null, o.codigoTw].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={onPress}
      style={[estilos.objetivo, activo && estilos.objetivoActivo]}
      accessibilityRole="radio"
      accessibilityState={{ selected: activo }}
      testID={`cabecera-objetivo-${o.idOsEquipo}`}
    >
      <Ionicons name={activo ? 'radio-button-on' : 'radio-button-off'} size={22} color={colores.primario} />
      <View style={{ flex: 1 }}>
        <Text style={estilos.objetivoTitulo}>
          Equipo {o.numero} · {o.nombre}
        </Text>
        {!!detalle && <Text style={estilos.objetivoDetalle}>{detalle}</Text>}
      </View>
      <Ionicons name="document-text-outline" size={20} color={colores.textoSecundario} />
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  velo: { flex: 1, backgroundColor: 'rgba(2,6,23,0.55)', justifyContent: 'center', padding: 20 },
  modal: { backgroundColor: colores.blanco, borderRadius: 22, padding: 20 },
  cerrar: { position: 'absolute', top: 14, right: 14, zIndex: 2 },
  titulo: { fontSize: 22, fontWeight: '800', color: colores.titulo, textAlign: 'center', marginTop: 2 },
  subtitulo: { fontSize: 14.5, color: colores.textoSecundario, textAlign: 'center', marginTop: 4, lineHeight: 20 },
  etiqueta: { fontSize: 16.5, fontWeight: '700', color: colores.titulo, marginTop: 16, marginBottom: 6 },
  ayuda: { fontSize: 13.5, color: colores.textoSecundario, marginTop: 8 },
  objetivo: { flexDirection: 'row', gap: 10, alignItems: 'center', borderWidth: 1.5, borderColor: colores.borde, borderRadius: radios.tarjeta, padding: 12, marginBottom: 8 },
  objetivoActivo: { borderColor: colores.primario, backgroundColor: colores.primarioSuave },
  objetivoTitulo: { fontSize: 16, fontWeight: '700', color: colores.titulo },
  objetivoDetalle: { fontSize: 13.5, color: colores.textoSecundario, marginTop: 2 },
});
