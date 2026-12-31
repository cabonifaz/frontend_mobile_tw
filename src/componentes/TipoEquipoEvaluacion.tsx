import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Selector } from '@/componentes/Selector';
import { colores } from '@/tema/colores';
import { TIPOS_FORMATO, type TipoFormato } from '@/utilidades/formatoEquipo';

interface Props {
  tipo: TipoFormato;
  cantidadCeldas: number | null;
  onTipo: (t: TipoFormato) => void;
  onCantidadCeldas: (n: number) => void;
  editable: boolean;
  /** Texto bajo la lista (qué cambia según el tipo). */
  ayuda?: string;
}

/**
 * Lista desplegable «Tipo de equipo» (Laboratorio, Sobremesa, Unicelda, Plataforma, Camiones, Determinadora Hum., Otros), la misma de Detalle Serv. de una OS: según el
 * tipo cambian las celdas de carga y las posiciones de la excentricidad. En Camiones se elige cuántas celdas tiene (1 a 12).
 */
export function TipoEquipoEvaluacion({ tipo, cantidadCeldas, onTipo, onCantidadCeldas, editable, ayuda }: Props) {
  return (
    <View style={{ gap: 8 }}>
      <Selector
        etiqueta="Tipo de equipo"
        placeholder="Elige el tipo de equipo"
        opciones={TIPOS_FORMATO.map((o) => ({ valor: o.valor, texto: o.texto }))}
        valor={tipo}
        onCambio={(v) => editable && onTipo(v as TipoFormato)}
        deshabilitado={!editable}
        testID="tipo-equipo-evaluacion"
      />
      {tipo === 'camiones' && (
        <View style={estilos.cantidad}>
          <Text style={estilos.cantidadTexto}>Celdas de carga</Text>
          <View style={estilos.contador}>
            <Pressable onPress={() => editable && onCantidadCeldas(Math.max((cantidadCeldas ?? 4) - 1, 1))} hitSlop={8} accessibilityRole="button" accessibilityLabel="Menos celdas" style={estilos.boton}>
              <Ionicons name="remove" size={20} color={colores.primario} />
            </Pressable>
            <Text style={estilos.valor} testID="cantidad-celdas">{cantidadCeldas ?? 4}</Text>
            <Pressable onPress={() => editable && onCantidadCeldas(Math.min((cantidadCeldas ?? 4) + 1, 12))} hitSlop={8} accessibilityRole="button" accessibilityLabel="Más celdas" style={estilos.boton}>
              <Ionicons name="add" size={20} color={colores.primario} />
            </Pressable>
          </View>
        </View>
      )}
      {!!ayuda && <Text style={estilos.ayuda}>{ayuda}</Text>}
    </View>
  );
}

const estilos = StyleSheet.create({
  cantidad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cantidadTexto: { fontSize: 15, fontWeight: '700', color: colores.titulo },
  contador: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  boton: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colores.borde, alignItems: 'center', justifyContent: 'center', backgroundColor: colores.blanco },
  valor: { fontSize: 18, fontWeight: '800', color: colores.titulo, minWidth: 24, textAlign: 'center' },
  ayuda: { color: colores.textoSecundario, fontSize: 13 },
});
