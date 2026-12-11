import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Diagnostico } from '@/api/informe';
import { Aviso } from '@/componentes/Aviso';
import { colores, radios } from '@/tema/colores';

const CONFORMIDAD = {
  conforme: { texto: 'CONFORME', color: colores.verde },
  con_observaciones: { texto: 'CONFORME CON OBSERVACIONES', color: colores.naranja },
  no_conforme: { texto: 'NO CONFORME', color: colores.rojo },
} as const;

/**
 * Análisis de conformidad del diagnóstico final. Lo elabora la IA con todo lo registrado y no se edita: si los datos cambian, se vuelve a generar.
 * Solo si la IA no responde o no hay señal se muestra el campo para escribirlo a mano.
 */
export function DiagnosticoIa(props: {
  diagnostico: Diagnostico;
  editable: boolean;
  generando: boolean;
  /** Motivo por el que la IA no pudo (o no puede) generarlo. */
  aviso: string | null;
  manual: string;
  mostrarManual: boolean;
  onManual: (texto: string) => void;
  onGenerar: () => void;
}) {
  const d = props.diagnostico;
  const resultado = d.conformidad ? CONFORMIDAD[d.conformidad] : null;
  const texto = d.origen === 'manual' ? null : d.texto;

  return (
    <View style={estilos.caja}>
      <Text style={estilos.titulo}>Análisis de conformidad *</Text>
      {resultado && !!texto && (
        <View style={[estilos.resultado, { borderColor: resultado.color }]} testID="diag-conformidad">
          <Text style={[estilos.resultadoTexto, { color: resultado.color }]}>{resultado.texto}</Text>
        </View>
      )}
      {d.desactualizado && <Aviso mensaje="Los datos cambiaron después de generar este diagnóstico: vuelve a generarlo." />}
      {!!texto && (
        <Text style={estilos.texto} selectable testID="diag-texto">
          {texto}
        </Text>
      )}
      {!texto && d.origen !== 'manual' && <Text style={estilos.ayuda}>La IA lo redacta con las pruebas, fallas, pasos realizados y recomendaciones registradas.</Text>}

      {props.editable && (
        <Pressable onPress={props.onGenerar} disabled={props.generando} style={[estilos.boton, props.generando && { opacity: 0.6 }]} accessibilityRole="button" accessibilityState={{ busy: props.generando }} testID="diag-generar">
          {props.generando ? <ActivityIndicator color={colores.blanco} /> : <Ionicons name="sparkles-outline" size={20} color={colores.blanco} />}
          <Text style={estilos.botonTexto}>{props.generando ? 'Generando…' : texto ? 'Volver a generar con IA' : 'Generar diagnóstico con IA'}</Text>
        </Pressable>
      )}

      {!!props.aviso && <Aviso mensaje={props.aviso} />}
      {props.mostrarManual ? (
        <View style={{ gap: 4 }}>
          <Text style={estilos.ayuda}>Diagnóstico escrito a mano (mínimo 20 caracteres; se guarda con el botón de guardar)</Text>
          <TextInput
            value={props.manual}
            onChangeText={(t) => props.onManual(t.slice(0, 3000))}
            multiline
            placeholder="Condición del equipo, resultado de las pruebas y conclusión"
            placeholderTextColor={colores.placeholder}
            style={estilos.entrada}
            testID="diag-manual"
          />
        </View>
      ) : (
        d.origen === 'manual' && !!d.texto && <Text style={estilos.texto}>{d.texto}</Text>
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  caja: { gap: 8, marginTop: 12 },
  titulo: { fontSize: 15, fontWeight: '800', color: colores.titulo },
  ayuda: { fontSize: 13, color: colores.textoSecundario },
  resultado: { alignSelf: 'flex-start', borderWidth: 1.5, borderRadius: radios.campo, paddingHorizontal: 10, paddingVertical: 4 },
  resultadoTexto: { fontSize: 13, fontWeight: '800' },
  texto: { fontSize: 14, lineHeight: 21, color: colores.texto },
  boton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, borderRadius: radios.campo, backgroundColor: colores.primario, paddingHorizontal: 12 },
  botonTexto: { color: colores.blanco, fontSize: 15, fontWeight: '800' },
  entrada: { minHeight: 120, borderWidth: 1, borderColor: colores.borde, borderRadius: radios.campo, padding: 10, textAlignVertical: 'top', color: colores.texto, fontSize: 14, backgroundColor: colores.blanco },
});
