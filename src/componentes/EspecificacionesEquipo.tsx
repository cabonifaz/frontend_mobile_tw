import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colores } from '@/tema/colores';
import { formatoDivision, formatoMiles } from '@/utilidades/ensayos';

interface Originales {
  capacidadMax: number | null;
  d: number | null;
  e: number | null;
}

interface Props {
  clase: string | null | undefined;
  capacidadMax: number | null | undefined;
  d: number | null | undefined;
  e: number | null | undefined;
  /** Capacidad, d y e se trabajan siempre en kg (igual que en Ensayos de una OS). */
  unidad?: string;
  /** Con esto, Cap. máxima, d y e se pueden tocar para ajustarlas (solo en esta evaluación). */
  onEditar?: () => void;
  /** Los valores del equipo antes del ajuste: cada tarjeta que cambió muestra el original pequeño y tachado, con la etiqueta AJUSTADO. */
  originales?: Originales | null;
  /** El ajuste se guardó sin señal y todavía no se envió. */
  porEnviar?: boolean;
}

const cambio = (a: number | null | undefined, b: number | null | undefined) => a != null && b != null && Math.abs(a - b) >= 0.00005;

/** Las variables de la balanza: unidad, clase de exactitud, capacidad máxima, d y e (las mismas tarjetas de Ensayos y Calibración de un servicio). */
export function EspecificacionesEquipo({ clase, capacidadMax, d, e, unidad = 'kg', onEditar, originales, porEnviar }: Props) {
  const aCap = !!originales && cambio(originales.capacidadMax, capacidadMax);
  const aD = !!originales && cambio(originales.d, d);
  const aE = !!originales && cambio(originales.e, e);
  return (
    <View testID="especificaciones-equipo">
      <View style={estilos.fila}>
        <Chip k="UNIDAD" v={unidad} />
        <Chip k="CLASE" v={clase ?? '—'} />
        <Chip
          k="CAP. MÁXIMA"
          v={capacidadMax != null ? `${formatoMiles(capacidadMax)} ${unidad}` : '—'}
          onPress={onEditar}
          original={aCap ? `${formatoMiles(originales!.capacidadMax)} ${unidad}` : null}
          testID="chip-capacidad"
        />
      </View>
      <View style={estilos.fila}>
        <Chip k="d" v={formatoDivision(d, unidad)} onPress={onEditar} original={aD ? formatoDivision(originales!.d, unidad) : null} testID="chip-d" />
        <Chip k="e" v={formatoDivision(e, unidad)} onPress={onEditar} original={aE ? formatoDivision(originales!.e, unidad) : null} testID="chip-e" />
      </View>
      {!!onEditar && (
        <Pressable onPress={onEditar} style={estilos.editar} accessibilityRole="button" accessibilityLabel="Editar especificaciones" testID="editar-especificaciones">
          <Ionicons name="create-outline" size={18} color={colores.primario} />
          <Text style={estilos.editarTexto}>Editar capacidad, d y e</Text>
          {(aCap || aD || aE) && (
            <View style={estilos.ajustado}>
              <Text style={estilos.ajustadoTexto}>AJUSTADO</Text>
            </View>
          )}
          {!!porEnviar && (
            <View style={[estilos.ajustado, { backgroundColor: colores.amarilloFondo }]}>
              <Text style={[estilos.ajustadoTexto, { color: colores.amarilloTexto }]}>POR ENVIAR</Text>
            </View>
          )}
        </Pressable>
      )}
    </View>
  );
}

function Chip({ k, v, onPress, original, testID }: { k: string; v: string; onPress?: () => void; original?: string | null; testID?: string }) {
  const contenido = (
    <>
      <Text style={estilos.chipK}>{k}</Text>
      <Text style={estilos.chipV}>{v}</Text>
      {!!original && <Text style={estilos.original}>{original}</Text>}
    </>
  );
  const estilo = [estilos.chip, !!original && estilos.chipAjustado];
  return onPress ? (
    <Pressable onPress={onPress} style={estilo} accessibilityRole="button" accessibilityLabel={`${k}: ${v}. Toca para editar`} testID={testID}>
      {contenido}
    </Pressable>
  ) : (
    <View style={estilo} testID={testID}>
      {contenido}
    </View>
  );
}

const estilos = StyleSheet.create({
  fila: { flexDirection: 'row', gap: 10, marginTop: 10 },
  chip: { flex: 1, backgroundColor: colores.blanco, borderWidth: 1, borderColor: colores.bordeSuave, borderRadius: 16, paddingVertical: 12, alignItems: 'center' },
  chipAjustado: { borderColor: colores.amarilloTexto, backgroundColor: colores.amarilloFondo },
  chipK: { fontSize: 12, fontWeight: '700', letterSpacing: 1, color: colores.textoSecundario },
  chipV: { fontSize: 19, fontWeight: '800', color: colores.titulo, marginTop: 2 },
  original: { fontSize: 12, color: colores.textoSecundario, textDecorationLine: 'line-through', marginTop: 2 },
  editar: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, alignSelf: 'flex-start', flexWrap: 'wrap' },
  editarTexto: { color: colores.primario, fontWeight: '700', fontSize: 14.5 },
  ajustado: { backgroundColor: colores.amarilloFondo, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  ajustadoTexto: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.4, color: colores.amarilloTexto },
});
