import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colores, radios } from '@/tema/colores';
import { filtrarResponsables, type OpcionResponsable } from '@/utilidades/correlativos';

interface Props {
  opciones: readonly OpcionResponsable[];
  /** Quien envió la solicitud: solo se señala como sugerencia, no se rellena solo. */
  sugerido?: OpcionResponsable | null;
  /** El responsable elegido (id), o null si todavía no se eligió. */
  valor: number | null;
  onCambio: (idUsuario: number | null) => void;
  /** Texto con el que arranca el campo (por ejemplo el responsable actual al corregir). */
  textoInicial?: string;
  testID?: string;
}

/**
 * Responsable del correlativo: se escribe letra por letra y se elige de las coincidencias (no hay lista desplegable ni valor por defecto).
 * Con el campo vacío o sin coincidencias solo se señala al técnico que envía la solicitud como sugerencia.
 */
export function CampoResponsable({ opciones, sugerido, valor, onCambio, textoInicial, testID }: Props) {
  const [texto, setTexto] = useState(textoInicial ?? '');
  const elegido = valor != null ? (opciones.find((o) => o.idUsuario === valor) ?? (sugerido?.idUsuario === valor ? sugerido : null)) : null;
  const coincidencias = !elegido && texto.trim() ? filtrarResponsables(opciones, texto) : [];

  function elegir(o: OpcionResponsable) {
    setTexto(o.nombre);
    onCambio(o.idUsuario);
  }

  return (
    <View testID={testID}>
      <Text style={estilos.etiqueta}>RESPONSABLE</Text>
      <View style={estilos.fila}>
        <TextInput
          value={texto}
          onChangeText={(x) => {
            setTexto(x);
            if (valor != null) onCambio(null); // al volver a escribir se debe elegir de nuevo
          }}
          placeholder="Escribe el nombre del responsable"
          placeholderTextColor={colores.placeholder}
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={80}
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
      {!elegido && !!texto.trim() && coincidencias.length === 0 && <Text style={estilos.ayuda}>Sin coincidencias: sigue escribiendo el nombre.</Text>}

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
