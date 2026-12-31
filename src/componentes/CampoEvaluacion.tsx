import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { colores, radios } from '@/tema/colores';

interface Props extends Omit<TextInputProps, 'style' | 'value' | 'onChangeText'> {
  etiqueta?: string;
  valor: string;
  onCambio: (t: string) => void;
  unidad?: string;
  error?: string | null;
  /** Varias líneas (detalle, resumen, recomendaciones). */
  largo?: boolean;
  contador?: number;
}

/** Campo de texto o número de las pantallas del trabajo de una evaluación (M18): etiqueta, unidad opcional, error y modo de varias líneas. */
export function CampoEvaluacion({ etiqueta, valor, onCambio, unidad, error, largo = false, contador, editable = true, ...resto }: Props) {
  return (
    <View style={{ marginTop: etiqueta ? 16 : 0 }}>
      {!!etiqueta && <Text style={estilos.etiqueta}>{etiqueta}</Text>}
      <View style={[estilos.caja, !!error && { borderColor: colores.error }, !editable && { backgroundColor: '#F1F4F8' }]}>
        <TextInput
          value={valor}
          onChangeText={onCambio}
          editable={editable}
          multiline={largo}
          textAlignVertical={largo ? 'top' : 'center'}
          placeholderTextColor={colores.placeholder}
          autoCorrect={false}
          style={[estilos.input, largo && { minHeight: 110 }]}
          {...resto}
        />
        {!!unidad && <Text style={estilos.unidad}>{unidad}</Text>}
      </View>
      {!!error && <Text style={estilos.error}>{error}</Text>}
      {contador !== undefined && (
        <Text style={estilos.contador}>
          {valor.length}/{contador}
        </Text>
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  etiqueta: { fontSize: 16, fontWeight: '700', color: colores.titulo, marginBottom: 8 },
  caja: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colores.borde, borderRadius: radios.campo, backgroundColor: colores.blanco, minHeight: 50 },
  input: { flex: 1, minWidth: 0, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, color: colores.texto },
  unidad: { paddingRight: 14, fontSize: 16, color: colores.textoTenue },
  error: { color: colores.error, fontSize: 13, marginTop: 6 },
  contador: { alignSelf: 'flex-end', fontSize: 12, color: colores.textoTenue, marginTop: 4 },
});
