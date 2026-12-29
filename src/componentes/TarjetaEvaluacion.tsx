import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colores, radios } from '@/tema/colores';
import { ETIQUETA_ESTADO_EVALUACION, textoEquipos, textoRecojoEquipos, type EstadoVistaEvaluacion, type EvaluacionVista } from '@/utilidades/evaluaciones';
import { fechaHora } from '@/utilidades/formato';

interface Props {
  evaluacion: EvaluacionVista;
  onAbrir: () => void;
}

/** Color de la tarjeta de evaluación (violeta): se distingue a simple vista de las OS/OM, que usan el azul de la marca. */
const MORADO = '#6D28D9';
const MORADO_FONDO = '#EDE9FE';

const etiquetasEstado: Record<EstadoVistaEvaluacion, { fondo: string; texto: string }> = {
  programada: { fondo: colores.azulFondo, texto: colores.azulTexto },
  en_ejecucion: { fondo: colores.verdeEtiquetaFondo, texto: colores.verdeEtiquetaTexto },
  finalizada: { fondo: colores.grisFondo, texto: colores.grisTexto },
};

/**
 * M18 — Tarjeta de una evaluación de Servicio Técnico en la agenda. Flujo corto: no tiene checklist, llegada ni objetivos, solo se abre el detalle para
 * iniciarla y finalizarla. «POR ENVIAR» = la acción se guardó en el teléfono sin señal y se envía sola.
 */
export function TarjetaEvaluacion({ evaluacion: e, onAbrir }: Props) {
  const etiqueta = etiquetasEstado[e.estado];
  const lugar = [e.sede, e.direccion].filter(Boolean).join(' · ');

  return (
    <Pressable
      onPress={onAbrir}
      accessibilityRole="button"
      accessibilityLabel={`Evaluación ${e.numeroEvaluacion}, ${e.cliente ?? 'cliente sin nombre'}, ${ETIQUETA_ESTADO_EVALUACION[e.estado]}`}
      style={({ pressed }) => [estilos.tarjeta, pressed && { opacity: 0.85 }]}
      testID={`evaluacion-${e.numeroEvaluacion}`}
    >
      <View style={estilos.franja} />
      <View style={estilos.cuerpo}>
        <View style={estilos.tipoFila}>
          <View style={estilos.tipo}>
            <Ionicons name="clipboard-outline" size={14} color={MORADO} />
            <Text style={estilos.tipoTexto}>EVALUACIÓN</Text>
          </View>
          <Text style={estilos.numero}>{e.numeroEvaluacion}</Text>
          <View style={{ flex: 1 }} />
          <View style={[estilos.etiqueta, { backgroundColor: etiqueta.fondo }]}>
            <Text style={[estilos.etiquetaTexto, { color: etiqueta.texto }]}>{ETIQUETA_ESTADO_EVALUACION[e.estado]}</Text>
          </View>
        </View>

        <Text style={estilos.cliente} numberOfLines={2}>
          {e.cliente ?? 'Cliente sin nombre'}
        </Text>
        {!!lugar && (
          <View style={estilos.linea}>
            <Ionicons name="location-outline" size={15} color={colores.textoSecundario} />
            <Text style={estilos.lineaTexto} numberOfLines={2}>
              {lugar}
            </Text>
          </View>
        )}
        <View style={estilos.linea}>
          <Ionicons name="calendar-outline" size={15} color={colores.textoSecundario} />
          <Text style={estilos.lineaTexto}>{fechaHora(e.fechaEvaluacion, null)}</Text>
        </View>

        <View style={estilos.datos}>
          <View style={estilos.dato}>
            <Ionicons name={e.rol === 'responsable' ? 'person-outline' : 'people-outline'} size={14} color={colores.primarioOscuro} />
            <Text style={estilos.datoTexto}>{e.rol === 'responsable' ? 'Responsable' : 'Apoyo'}</Text>
          </View>
          <View style={estilos.dato}>
            <Ionicons name="hardware-chip-outline" size={14} color={colores.primarioOscuro} />
            <Text style={estilos.datoTexto}>{textoEquipos(e.equipos.length)}</Text>
          </View>
          <View style={estilos.dato}>
            <Ionicons name={e.recojoEquipos ? 'cube-outline' : 'business-outline'} size={14} color={colores.primarioOscuro} />
            <Text style={estilos.datoTexto}>{textoRecojoEquipos(e.recojoEquipos)}</Text>
          </View>
        </View>

        {e.porEnviar && (
          <View style={estilos.porEnviar} testID={`por-enviar-${e.numeroEvaluacion}`}>
            <Ionicons name="cloud-upload-outline" size={14} color={colores.amarilloTexto} />
            <Text style={estilos.porEnviarTexto}>POR ENVIAR · se envía sola al volver la señal</Text>
          </View>
        )}

        <View style={estilos.pie}>
          <Text style={estilos.pieTexto}>{e.estado === 'programada' ? 'Abrir para iniciar' : e.estado === 'en_ejecucion' ? 'Abrir para finalizar' : 'Ver detalle'}</Text>
          <Ionicons name="chevron-forward" size={18} color={MORADO} />
        </View>
      </View>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  tarjeta: {
    flexDirection: 'row',
    backgroundColor: colores.tarjeta,
    borderRadius: radios.tarjeta,
    borderWidth: 1,
    borderColor: '#DDD6FE',
    overflow: 'hidden',
  },
  franja: { width: 6, backgroundColor: MORADO },
  cuerpo: { flex: 1, padding: 16 },
  tipoFila: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tipo: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: MORADO_FONDO, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  tipoTexto: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6, color: MORADO },
  numero: { fontSize: 13, fontWeight: '700', color: colores.textoSecundario },
  etiqueta: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  etiquetaTexto: { fontSize: 11, fontWeight: '800', letterSpacing: 0.4 },
  cliente: { fontSize: 18, fontWeight: '700', color: colores.primarioOscuro, marginTop: 10 },
  linea: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 5 },
  lineaTexto: { flex: 1, fontSize: 14, color: colores.texto },
  datos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  dato: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colores.primarioSuave, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 5 },
  datoTexto: { fontSize: 12.5, fontWeight: '600', color: colores.primarioOscuro },
  porEnviar: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, backgroundColor: colores.amarilloFondo, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  porEnviarTexto: { flex: 1, fontSize: 11.5, fontWeight: '800', letterSpacing: 0.2, color: colores.amarilloTexto },
  pie: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 2, marginTop: 12 },
  pieTexto: { fontSize: 14, fontWeight: '700', color: MORADO },
});
