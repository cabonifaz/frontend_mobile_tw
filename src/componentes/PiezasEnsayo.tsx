import type { RefObject } from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputInstance } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colores, radios } from '@/tema/colores';
import { formatoEmp, formatoError, type FilaCalculada, type FormaPlato } from '@/utilidades/ensayos';

/**
 * Piezas visuales de la pantalla «Ensayos y Calibración» que comparten las órdenes (OS/OM: `ensayos.tsx`) y las evaluaciones (`evaluacion-ensayos.tsx`):
 * tabla de pesaje y de posiciones (celdas amarillas = lo digita el técnico), estado de validación, etiqueta de la carga y esquema del plato.
 */

/** Fondo de las celdas que digita el técnico (la leyenda «Lo digita el técnico»). */
export const AMARILLO = '#FEFBEA';

export function LeyendaEnsayo() {
  return (
    <View style={estilos.leyenda}>
      <View style={estilos.leyendaItem}>
        <View style={[estilos.leyendaCaja, { backgroundColor: AMARILLO }]} />
        <Text style={estilos.leyendaTexto}>Lo digita el técnico</Text>
      </View>
      <View style={estilos.leyendaItem}>
        <View style={[estilos.leyendaCaja, { backgroundColor: colores.blanco }]} />
        <Text style={estilos.leyendaTexto}>Lo calcula el sistema</Text>
      </View>
    </View>
  );
}

export function TablaEncabezado({ columnas, posicion = false }: { columnas: string[]; posicion?: boolean }) {
  return (
    <View style={estilos.tablaCabecera}>
      <Text style={[estilos.th, { flex: posicion ? 0.7 : 1.15 }]}>{columnas[0]}</Text>
      <Text style={[estilos.th, { flex: 1.25 }]}>{columnas[1]}</Text>
      <Text style={[estilos.th, { flex: 0.85 }]}>{columnas[2]}</Text>
      <Text style={[estilos.th, { flex: 0.85 }]}>{columnas[3]}</Text>
      <View style={{ width: 34 }} />
    </View>
  );
}

export interface CampoFila {
  valor: string;
  onCambio: (t: string) => void;
  clave: string;
  /** Solo números enteros (indicación I de un equipo con e entera). */
  entero?: boolean;
}

export function FilaTabla(props: {
  carga?: CampoFila;
  posicion?: number;
  indicacion: CampoFila;
  calc: FilaCalculada;
  editable: boolean;
  refs: RefObject<Record<string, TextInputInstance | null>>;
}) {
  const { calc } = props;
  const fuera = calc.resultado === 'no_conforme';
  const entrada = (campo: CampoFila, flex: number) => (
    <View style={[estilos.celda, { flex, backgroundColor: AMARILLO }]}>
      <TextInput
        ref={(r) => {
          props.refs.current[campo.clave] = r;
        }}
        value={campo.valor}
        onChangeText={campo.onCambio}
        editable={props.editable}
        keyboardType={campo.entero ? 'number-pad' : 'decimal-pad'}
        style={[estilos.celdaEntrada, fuera && campo.clave.endsWith('-i') && estilos.celdaEntradaError]}
        placeholder="—"
        placeholderTextColor={colores.textoTenue}
        selectTextOnFocus
        testID={`celda-${campo.clave}`}
      />
    </View>
  );
  return (
    <View style={[estilos.fila, fuera && { backgroundColor: '#FEF2F2' }]}>
      {props.carga ? entrada(props.carga, 1.15) : <Text style={[estilos.celdaTexto, { flex: 0.7, paddingLeft: 10 }]}>{props.posicion}</Text>}
      {entrada(props.indicacion, 1.25)}
      <Text style={[estilos.celdaTexto, { flex: 0.85 }, fuera && { color: colores.rojo, fontWeight: '800' }]}>{formatoError(calc.error)}</Text>
      <Text style={[estilos.celdaTexto, { flex: 0.85 }]}>{formatoEmp(calc.emp)}</Text>
      <View style={{ width: 34, alignItems: 'center' }}>
        {calc.resultado === 'conforme' ? (
          <Ionicons name="checkmark-circle" size={24} color={colores.verde} />
        ) : calc.resultado === 'no_conforme' ? (
          <Ionicons name="close-circle" size={24} color={colores.rojo} />
        ) : (
          <Ionicons name="ellipse-outline" size={24} color={colores.textoTenue} />
        )}
      </View>
    </View>
  );
}

export function EstadoValidacion({ ok, texto }: { ok: boolean; texto: string }) {
  return (
    <View style={[estilos.info, !ok && { backgroundColor: '#FEF2F2' }]}>
      <Ionicons name={ok ? 'checkmark-circle-outline' : 'alert-circle-outline'} size={20} color={ok ? colores.primario : colores.rojoEtiquetaTexto} />
      <View style={{ flex: 1 }}>
        <Text style={[estilos.estadoTitulo, !ok && { color: colores.rojoEtiquetaTexto }]}>ESTADO DE VALIDACIÓN</Text>
        <Text style={[estilos.infoTexto, !ok && { color: colores.rojoEtiquetaTexto }]}>{texto}</Text>
      </View>
    </View>
  );
}

export function EtiquetaGrupo({ estado }: { estado: 'conforme' | 'error' | 'en_curso' }) {
  const s =
    estado === 'conforme'
      ? { t: 'CONFORME', f: colores.verdeEtiquetaFondo, c: colores.verdeEtiquetaTexto }
      : estado === 'error'
        ? { t: 'ERROR', f: colores.rojoEtiquetaFondo, c: colores.rojoEtiquetaTexto }
        : { t: 'EN CURSO', f: colores.azulFondo, c: colores.azulTexto };
  return (
    <View style={[estilos.etiqueta, { backgroundColor: s.f }]}>
      <Text style={[estilos.etiquetaTexto, { color: s.c }]}>{s.t}</Text>
    </View>
  );
}

/** Posiciones sobre el plato (porcentaje del recuadro): 1 al centro; las demás en las esquinas, en puntos o en los vértices. */
const PUNTOS: Record<FormaPlato, { x: number; y: number }[]> = {
  rectangular: [{ x: 50, y: 50 }, { x: 14, y: 22 }, { x: 14, y: 78 }, { x: 86, y: 78 }, { x: 86, y: 22 }],
  circular: [{ x: 50, y: 50 }, { x: 50, y: 14 }, { x: 14, y: 50 }, { x: 50, y: 86 }, { x: 86, y: 50 }],
  triangular: [{ x: 50, y: 58 }, { x: 50, y: 14 }, { x: 14, y: 86 }, { x: 86, y: 86 }],
};

/** Una posición por celda de carga: en dos filas (esquinas en plataforma; a lo largo de la plataforma en camiones). */
function puntosPorCelda(n: number): { x: number; y: number }[] {
  const columnas = n <= 2 ? n : Math.ceil(n / 2);
  const filas = n <= 2 ? 1 : 2;
  return Array.from({ length: n }, (_, i) => {
    const fila = Math.floor(i / columnas);
    const col = i % columnas;
    return { x: columnas === 1 ? 50 : 14 + (72 * col) / (columnas - 1), y: filas === 1 ? 50 : fila === 0 ? 24 : 76 };
  });
}

export function Plato({ forma, porCelda }: { forma: FormaPlato; porCelda?: number | null }) {
  const puntos = porCelda != null ? puntosPorCelda(porCelda) : PUNTOS[forma];
  return (
    <View style={estilos.plato}>
      <View style={[estilos.platoFondo, porCelda == null && forma === 'circular' && { borderRadius: 999, width: 150, alignSelf: 'center' }, porCelda == null && forma === 'triangular' && { width: 190, alignSelf: 'center' }]}>
        {puntos.map((p, i) => (
          <View key={i} style={[estilos.punto, { left: `${p.x}%`, top: `${p.y}%`, backgroundColor: i === 0 && porCelda == null ? colores.primarioOscuro : colores.primario }]}>
            <Text style={estilos.puntoTexto}>{i + 1}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  leyenda: { flexDirection: 'row', gap: 18, marginTop: 12 },
  leyendaItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  leyendaCaja: { width: 16, height: 16, borderRadius: 3, borderWidth: 1, borderColor: colores.borde },
  leyendaTexto: { fontSize: 14, color: colores.textoSecundario },
  tablaCabecera: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#EEF2F7', borderWidth: 1, borderColor: colores.bordeSuave, marginTop: 10, paddingVertical: 10, paddingHorizontal: 6 },
  th: { fontSize: 14, fontWeight: '700', color: colores.textoSecundario, paddingHorizontal: 4 },
  fila: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderTopWidth: 0, borderColor: colores.bordeSuave, backgroundColor: colores.blanco, paddingHorizontal: 6, minHeight: 56 },
  celda: { height: 56, justifyContent: 'center' },
  celdaEntrada: { fontSize: 17.5, fontWeight: '700', color: colores.titulo, paddingHorizontal: 8, paddingVertical: 8, height: '100%' },
  celdaEntradaError: { borderWidth: 2, borderColor: colores.primario },
  celdaTexto: { fontSize: 17.5, color: colores.titulo, paddingHorizontal: 4 },
  info: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: colores.primarioSuave, borderRadius: radios.tarjeta, padding: 14, marginTop: 14 },
  infoTexto: { flex: 1, color: colores.titulo, fontSize: 15.5, lineHeight: 21 },
  estadoTitulo: { fontSize: 12.5, fontWeight: '800', letterSpacing: 0.8, color: colores.primario, marginBottom: 2 },
  etiqueta: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  etiquetaTexto: { fontSize: 11.5, fontWeight: '800', letterSpacing: 0.4 },
  plato: { marginTop: 14, alignItems: 'center' },
  platoFondo: { width: '84%', height: 150, backgroundColor: '#EEF2F7', borderWidth: 2, borderColor: colores.borde, borderRadius: 14 },
  punto: { position: 'absolute', width: 36, height: 36, marginLeft: -18, marginTop: -18, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  puntoTexto: { color: colores.blanco, fontWeight: '800', fontSize: 17 },
});
