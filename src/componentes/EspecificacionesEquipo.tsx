import { StyleSheet, Text, View } from 'react-native';
import { colores } from '@/tema/colores';
import { formatoDivision, formatoMiles } from '@/utilidades/ensayos';

interface Props {
  clase: string | null | undefined;
  capacidadMax: number | null | undefined;
  d: number | null | undefined;
  e: number | null | undefined;
  /** Capacidad, d y e se trabajan siempre en kg (igual que en Ensayos de una OS). */
  unidad?: string;
}

/** Las variables de la balanza: unidad, clase de exactitud, capacidad máxima, d y e (las mismas tarjetas de Ensayos y Calibración de un servicio). */
export function EspecificacionesEquipo({ clase, capacidadMax, d, e, unidad = 'kg' }: Props) {
  return (
    <View testID="especificaciones-equipo">
      <View style={estilos.fila}>
        <Chip k="UNIDAD" v={unidad} />
        <Chip k="CLASE" v={clase ?? '—'} />
        <Chip k="CAP. MÁXIMA" v={capacidadMax != null ? `${formatoMiles(capacidadMax)} ${unidad}` : '—'} />
      </View>
      <View style={estilos.fila}>
        <Chip k="d" v={formatoDivision(d, unidad)} />
        <Chip k="e" v={formatoDivision(e, unidad)} />
      </View>
    </View>
  );
}

function Chip({ k, v }: { k: string; v: string }) {
  return (
    <View style={estilos.chip}>
      <Text style={estilos.chipK}>{k}</Text>
      <Text style={estilos.chipV}>{v}</Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  fila: { flexDirection: 'row', gap: 10, marginTop: 10 },
  chip: { flex: 1, backgroundColor: colores.blanco, borderWidth: 1, borderColor: colores.bordeSuave, borderRadius: 16, paddingVertical: 12, alignItems: 'center' },
  chipK: { fontSize: 12, fontWeight: '700', letterSpacing: 1, color: colores.textoSecundario },
  chipV: { fontSize: 19, fontWeight: '800', color: colores.titulo, marginTop: 2 },
});
