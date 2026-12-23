import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colores, radios } from '@/tema/colores';
import { MAX_RESPONSABLE, filtrarResponsables, type OpcionResponsable, type ResponsableElegido } from '@/utilidades/correlativos';

interface Props {
  opciones: readonly OpcionResponsable[];
  /** Quien envió la solicitud: solo se señala como sugerencia, no se rellena solo. */
  sugerido?: OpcionResponsable | null;
  /** El responsable: una persona elegida de la lista (idUsuario) o un texto libre (idUsuario null); null si el campo está vacío. */
  valor: ResponsableElegido | null;
  onCambio: (r: ResponsableElegido | null) => void;
  /** Texto con el que arranca el campo (por ejemplo el responsable actual al corregir). */
  textoInicial?: string;
  testID?: string;
}

/**
 * Responsable del correlativo: se escribe letra por letra. Vale CUALQUIER texto (aunque sea una letra): queda como texto libre. Si el texto coincide con una persona de la lista se
 * puede tocar para elegirla (entonces es un usuario y recibe el aviso). Con el campo vacío solo se señala al técnico que envía la solicitud como sugerencia (no se rellena solo).
 */
export function CampoResponsable({ opciones, sugerido, valor, onCambio, textoInicial, testID }: Props) {
  const [texto, setTexto] = useState(textoInicial ?? '');
  const elegido = valor?.idUsuario != null;
  const coincidencias = !elegido && texto.trim() ? filtrarResponsables(opciones, texto) : [];

  function elegir(o: OpcionResponsable) {
    setTexto(o.nombre);
    onCambio({ idUsuario: o.idUsuario, texto: o.nombre });
  }

  return (
    <View testID={testID}>
      <Text style={estilos.etiqueta}>RESPONSABLE</Text>
      <View style={estilos.fila}>
        <TextInput
          value={texto}
          onChangeText={(x) => {
            setTexto(x);
            // Lo escrito vale como texto libre; si antes se había elegido una persona, al volver a escribir deja de serlo
            onCambio(x.trim() ? { idUsuario: null, texto: x } : null);
          }}
          placeholder="Escribe el nombre del responsable"
          placeholderTextColor={colores.placeholder}
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={MAX_RESPONSABLE}
          style={estilos.entrada}
          testID={testID ? `${testID}-texto` : undefined}
        />
        {!!elegido && <Ionicons name="checkmark-circle" size={22} color={colores.verde} />}
      </View>

      {coincidencias.map((o) => (
        <Pressable key={o.idUsuario} onPress={() => elegir(o)} style={estilos.opcion} accessibilityRole="button" testID={`resp-opcion-${o.idUsuario}`}>
          <Ionicons name="person-outline" size={18} color={colores.textoSecundario} />
          <Text style={estilos.opcionTexto}>{o.nombre}</Text>
        </Pressable>
      ))}
      {!elegido && !!texto.trim() && (
        <Text style={estilos.ayuda} testID={testID ? `${testID}-libre` : undefined}>
          {coincidencias.length === 0 ? 'Se guardará tal cual como texto libre.' : 'Se guardará como texto libre, o toca un nombre de la lista si es esa persona (recibe el aviso).'}
        </Text>
      )}

      {!elegido && !!sugerido && (
        <Pressable onPress={() => elegir(sugerido)} style={estilos.sugerencia} accessibilityRole="button" testID="resp-sugerido">
          <Ionicons name="bulb-outline" size={18} color={colores.primario} />
          <Text style={estilos.sugerenciaTexto}>
            Sugerido: <Text style={{ fontWeight: '800' }}>{sugerido.nombre}</Text> (envió la solicitud)
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  etiqueta: { fontSize: 12.5, fontWeight: '800', color: colores.textoSecundario, letterSpacing: 0.8 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  entrada: { flex: 1, fontSize: 18, fontWeight: '700', color: colores.primario, marginTop: 2, padding: 0, paddingVertical: 4, borderBottomWidth: 1.5, borderBottomColor: colores.primario },
  opcion: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 10, marginTop: 6, backgroundColor: colores.tarjeta, borderWidth: 1, borderColor: colores.borde, borderRadius: radios.campo },
  opcionTexto: { fontSize: 15, color: colores.texto, flexShrink: 1 },
  ayuda: { fontSize: 13, color: colores.textoSecundario, marginTop: 6 },
  sugerencia: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, paddingVertical: 8, paddingHorizontal: 10, backgroundColor: colores.primarioSuave, borderRadius: radios.campo },
  sugerenciaTexto: { fontSize: 14, color: colores.primario, flexShrink: 1 },
});
