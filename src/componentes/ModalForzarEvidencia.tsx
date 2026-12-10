import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colores, radios } from '@/tema/colores';
import { MAX_MOTIVO_FORZAR, motivoForzarValido } from '@/utilidades/evidencias';

interface Props {
  /** Nombre de la evidencia: "Placa de identificación", "QR"… */
  nombre: string;
  esVideo?: boolean;
  /** Consecuencia propia de esta toma (p. ej. la placa es de otro equipo). */
  aviso?: string | null;
  /** Fuerza la toma. Si falla debe lanzar el error: se muestra y la ventana queda abierta. */
  onAceptar: (motivo: string) => Promise<void>;
  onCerrar: () => void;
}

/** HU-12 — Aceptar una toma rechazada: consecuencias y motivo obligatorio. Se monta solo mientras está abierta. */
export function ModalForzarEvidencia({ nombre, esVideo = false, aviso, onAceptar, onCerrar }: Props) {
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valido = motivoForzarValido(motivo);

  async function aceptar() {
    if (!valido || ocupado) return;
    setOcupado(true);
    setError(null);
    try {
      await onAceptar(motivo);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo aceptar la foto.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCerrar}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={estilos.velo}>
        <View style={estilos.modal} testID="modal-forzar">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="warning" size={32} color={colores.rojo} />
            <Text style={estilos.titulo}>Aceptar {esVideo ? 'video rechazado' : 'foto rechazada'}</Text>
          </View>
          <Text style={estilos.texto}>
            La {esVideo ? 'toma' : 'foto'} de <Text style={{ fontWeight: '800', color: colores.titulo }}>{nombre}</Text> se guardará como evidencia aunque la IA la rechazó.
          </Text>
          <View style={estilos.cajaRoja}>
            <Text style={estilos.cajaRojaTexto}>
              <Ionicons name="document-text-outline" size={14} /> Se registra como <Text style={{ fontWeight: '800' }}>excepción</Text> en el expediente.
            </Text>
            <Text style={estilos.cajaRojaTexto}>
              <Ionicons name="trending-down-outline" size={14} /> Impacta tu <Text style={{ fontWeight: '800' }}>scorecard</Text>.
            </Text>
            <Text style={estilos.cajaRojaTexto}>
              <Ionicons name="eye-outline" size={14} /> Queda <Text style={{ fontWeight: '800' }}>visible para Jefatura</Text>.
            </Text>
          </View>
          {!!aviso && (
            <Text style={estilos.aviso} testID="aviso-forzar">
              {aviso}
            </Text>
          )}
          <Text style={estilos.etiqueta}>Escribe el motivo *</Text>
          <TextInput
            value={motivo}
            onChangeText={(t) => setMotivo(t.slice(0, MAX_MOTIVO_FORZAR))}
            placeholder="Describe por qué no se puede obtener una mejor toma"
            placeholderTextColor={colores.placeholder}
            multiline
            style={estilos.campo}
            testID="motivo-forzar"
          />
          <Text style={estilos.contador}>
            {motivo.length} / {MAX_MOTIVO_FORZAR}
          </Text>
          {error && <Text style={estilos.error}>{error}</Text>}
          <Pressable
            onPress={() => void aceptar()}
            disabled={!valido || ocupado}
            style={[estilos.aceptar, (!valido || ocupado) && { opacity: 0.5 }]}
            accessibilityRole="button"
            testID="aceptar-foto-continuar"
          >
            {ocupado ? <ActivityIndicator color={colores.blanco} /> : <Text style={estilos.aceptarTexto}>Aceptar {esVideo ? 'video' : 'foto'} y continuar</Text>}
          </Pressable>
          <Pressable onPress={onCerrar} style={estilos.cancelar} accessibilityRole="button">
            <Text style={estilos.cancelarTexto}>Cancelar</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const estilos = StyleSheet.create({
  velo: { flex: 1, backgroundColor: 'rgba(2,6,23,0.7)', justifyContent: 'center', padding: 22 },
  modal: { backgroundColor: colores.blanco, borderRadius: 22, padding: 20, gap: 8 },
  titulo: { flex: 1, fontSize: 24, fontWeight: '800', color: colores.rojoEtiquetaTexto },
  texto: { color: colores.textoSecundario, fontSize: 15, lineHeight: 21 },
  cajaRoja: { backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FCA5A5', borderRadius: 12, padding: 12, gap: 6 },
  cajaRojaTexto: { color: colores.titulo, fontSize: 15.5, lineHeight: 22 },
  aviso: { backgroundColor: '#FFF7ED', borderWidth: 1, borderColor: '#FED7AA', borderRadius: 12, padding: 12, color: colores.titulo, fontSize: 14.5, lineHeight: 21 },
  etiqueta: { fontSize: 17, fontWeight: '700', color: colores.titulo, marginTop: 6 },
  campo: { borderWidth: 1, borderColor: colores.borde, borderRadius: radios.campo, padding: 12, fontSize: 16, minHeight: 84, textAlignVertical: 'top', color: colores.texto },
  contador: { textAlign: 'right', color: colores.textoSecundario, fontSize: 13.5 },
  error: { color: colores.rojo, fontSize: 14.5 },
  aceptar: { minHeight: 54, borderRadius: radios.boton, backgroundColor: colores.rojo, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  aceptarTexto: { color: colores.blanco, fontSize: 18, fontWeight: '700' },
  cancelar: { alignItems: 'center', paddingVertical: 10 },
  cancelarTexto: { color: colores.textoSecundario, fontSize: 18, fontWeight: '700' },
});
