import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colores, radios } from '@/tema/colores';
import { MAX_COMENTARIO } from '@/utilidades/evidencias';

interface Props {
  /** "Placa de identificación", "Foto adicional 2"… */
  titulo: string;
  /** Comentario actual ('' si no tiene). */
  inicial: string;
  /** Guarda el texto ya recortado ('' lo borra). Si falla debe lanzar el error: se muestra y la ventana queda abierta. */
  onGuardar: (texto: string) => Promise<void>;
  onCerrar: () => void;
}

/** Ventana del comentario opcional de una foto del registro fotográfico. Se monta solo mientras está abierta. */
export function ModalComentario({ titulo, inicial, onGuardar, onCerrar }: Props) {
  const [texto, setTexto] = useState(inicial);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sinCambios = texto.trim() === inicial.trim();

  async function guardar() {
    if (ocupado) return;
    setOcupado(true);
    setError(null);
    try {
      await onGuardar(texto.trim());
      onCerrar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el comentario.');
      setOcupado(false);
    }
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCerrar}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={estilos.velo}>
        <View style={estilos.modal} testID="modal-comentario">
          <Text style={estilos.titulo}>Comentario (opcional)</Text>
          <Text style={estilos.subtitulo}>{titulo}</Text>
          <TextInput
            value={texto}
            onChangeText={(t) => setTexto(t.slice(0, MAX_COMENTARIO))}
            placeholder="Escribe lo que quieras resaltar de esta foto"
            placeholderTextColor={colores.placeholder}
            multiline
            autoFocus
            style={estilos.campo}
            testID="texto-comentario"
          />
          <Text style={estilos.contador}>
            {texto.length} / {MAX_COMENTARIO}
          </Text>
          {error && <Text style={estilos.error}>{error}</Text>}
          <Pressable
            onPress={() => void guardar()}
            disabled={sinCambios || ocupado}
            style={[estilos.guardar, (sinCambios || ocupado) && { opacity: 0.5 }]}
            accessibilityRole="button"
            testID="guardar-comentario"
          >
            {ocupado ? <ActivityIndicator color={colores.blanco} /> : <Text style={estilos.guardarTexto}>Guardar comentario</Text>}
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
  titulo: { fontSize: 21, fontWeight: '800', color: colores.titulo },
  subtitulo: { color: colores.textoSecundario, fontSize: 15 },
  campo: { borderWidth: 1, borderColor: colores.borde, borderRadius: radios.campo, padding: 12, fontSize: 16, minHeight: 96, textAlignVertical: 'top', color: colores.texto },
  contador: { textAlign: 'right', color: colores.textoSecundario, fontSize: 13.5 },
  error: { color: colores.rojo, fontSize: 14.5 },
  guardar: { minHeight: 52, borderRadius: radios.boton, backgroundColor: colores.primario, alignItems: 'center', justifyContent: 'center' },
  guardarTexto: { color: colores.blanco, fontSize: 17, fontWeight: '700' },
  cancelar: { alignItems: 'center', paddingVertical: 10 },
  cancelarTexto: { color: colores.textoSecundario, fontSize: 17, fontWeight: '700' },
});
