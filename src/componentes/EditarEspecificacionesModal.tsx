import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ErrorApi } from '@/api/cliente';
import { MAX_MOTIVO_ESPECIFICACIONES, MIN_MOTIVO_ESPECIFICACIONES, type GuardarEspecificacionesEvaluacion } from '@/api/evaluacionEquipo';
import { Boton } from '@/componentes/Boton';
import { colores, radios } from '@/tema/colores';
import { confirmar } from '@/utilidades/dialogos';
import { MAX_DECIMALES_ESPEC, textoDeNumero, validarEspecificacion } from '@/utilidades/especificacionEquipo';
import { resumenAjusteEspecificaciones } from '@/utilidades/evaluacionEquipo';

interface Valores {
  capacidadMax: number | null;
  d: number | null;
  e: number | null;
}

interface Props {
  visible: boolean;
  onCerrar: () => void;
  /** Los vigentes (con el ajuste que ya tenga la evaluación). */
  actuales: Valores;
  /** Los del equipo antes de cualquier ajuste: si lo digitado vuelve a ellos no se pide motivo. */
  originales: Valores | null;
  /** Guarda (o deja en el teléfono). Si lanza un error, el modal lo muestra y se queda abierto. */
  onGuardar: (g: GuardarEspecificacionesEvaluacion) => Promise<void>;
  unidad?: string;
}

const igual = (a: number | null, b: number) => a !== null && Math.abs(a - b) < 0.00005;

/**
 * M18 — El técnico ajusta Cap. máx, d y e del equipo SOLO para esta evaluación (la ficha del equipo no cambia). El motivo es obligatorio cuando los valores difieren de los del
 * equipo, se pide confirmación y se avisa que se notifica a Jefatura de Servicio Técnico. Mismas reglas de validación que Ensayos de una OS.
 */
export function EditarEspecificacionesModal(props: Props) {
  // El formulario se monta solo con el modal abierto: cada vez arranca con los valores vigentes y sin motivo
  return (
    <Modal visible={props.visible} transparent animationType="fade" onRequestClose={props.onCerrar}>
      {props.visible && <Formulario {...props} />}
    </Modal>
  );
}

function Formulario({ onCerrar, actuales, originales, onGuardar, unidad = 'kg' }: Props) {
  const [textos, setTextos] = useState({ capacidad: textoDeNumero(actuales.capacidadMax), d: textoDeNumero(actuales.d), e: textoDeNumero(actuales.e) });
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    const v = validarEspecificacion(textos.capacidad, textos.d, textos.e, { capMaxima: actuales.capacidadMax, d: actuales.d, e: actuales.e });
    if ('error' in v) return setError(v.error);
    const referencia = originales ?? actuales;
    const vuelveAlOriginal = igual(referencia.capacidadMax, v.valores.capacidad) && igual(referencia.d, v.valores.d) && igual(referencia.e, v.valores.e);
    const texto = motivo.trim();
    if (!vuelveAlOriginal && texto.length < MIN_MOTIVO_ESPECIFICACIONES) return setError(`Indica el motivo del cambio (mínimo ${MIN_MOTIVO_ESPECIFICACIONES} caracteres).`);
    setError(null);

    const cambio = resumenAjusteEspecificaciones(actuales, { capacidadMax: v.valores.capacidad, d: v.valores.d, e: v.valores.e });
    const acepta = await confirmar(
      vuelveAlOriginal ? 'Restablecer datos del equipo' : 'Ajustar datos del equipo',
      `${cambio}\n\nSe notificará a Jefatura y a Servicio Técnico. El cambio vale solo para esta evaluación.${vuelveAlOriginal ? '' : `\n\nMotivo: ${texto}`}`,
      vuelveAlOriginal ? 'Restablecer' : 'Ajustar',
      false,
    );
    if (!acepta) return;

    setGuardando(true);
    try {
      await onGuardar({ capMax: v.valores.capacidad, d: v.valores.d, e: v.valores.e, ...(vuelveAlOriginal ? {} : { motivo: texto }) });
      onCerrar();
    } catch (e) {
      setError(e instanceof ErrorApi || e instanceof Error ? e.message : 'No se pudieron guardar los datos del equipo.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <>
      <View style={estilos.velo}>
        <View style={estilos.modal} testID="modal-especificaciones-evaluacion">
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Text style={estilos.titulo}>Datos del equipo</Text>
            <Text style={estilos.sub}>Corrige lo que no coincida con el equipo en campo. Los valores van en {unidad}.</Text>
            {([
              ['capacidad', 'Capacidad máxima'],
              ['d', 'División de escala (d)'],
              ['e', 'División de verificación (e)'],
            ] as const).map(([campo, titulo]) => (
              <View key={campo}>
                <Text style={estilos.etiqueta}>{titulo}</Text>
                <TextInput
                  value={textos[campo]}
                  onChangeText={(t) => setTextos((x) => ({ ...x, [campo]: t.replace(/[^0-9.,]/g, '').slice(0, 15) }))}
                  keyboardType="decimal-pad"
                  placeholder={`Hasta ${MAX_DECIMALES_ESPEC} decimales`}
                  placeholderTextColor={colores.placeholder}
                  style={estilos.entrada}
                  editable={!guardando}
                  testID={`espec-eval-${campo}`}
                />
              </View>
            ))}
            <Text style={estilos.etiqueta}>Motivo del cambio</Text>
            <TextInput
              value={motivo}
              onChangeText={(t) => setMotivo(t.slice(0, MAX_MOTIVO_ESPECIFICACIONES))}
              placeholder="Ej.: la placa del equipo indica otra capacidad"
              placeholderTextColor={colores.placeholder}
              style={[estilos.entrada, { minHeight: 76, paddingTop: 10 }]}
              multiline
              textAlignVertical="top"
              editable={!guardando}
              testID="espec-eval-motivo"
            />
            <Text style={estilos.contador}>
              {motivo.length}/{MAX_MOTIVO_ESPECIFICACIONES}
            </Text>
            <View style={estilos.info}>
              <Ionicons name="notifications-outline" size={20} color={colores.primario} />
              <Text style={estilos.infoTexto}>
                Se notificará a Jefatura y a Servicio Técnico con el valor anterior, el nuevo y el motivo. El cambio vale solo para esta evaluación; los ensayos ya guardados se
                recalculan al volver a guardarlos.
              </Text>
            </View>
            {!!error && (
              <Text style={estilos.error} testID="error-especificaciones-evaluacion">
                {error}
              </Text>
            )}
            <View style={{ gap: 4, marginTop: 14 }}>
              <Boton titulo="Guardar cambios" onPress={() => void guardar()} cargando={guardando} />
              <Pressable onPress={onCerrar} disabled={guardando} style={estilos.cancelar} accessibilityRole="button">
                <Text style={estilos.cancelarTexto}>Cancelar</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </View>
    </>
  );
}

const estilos = StyleSheet.create({
  velo: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 22 },
  modal: { backgroundColor: colores.blanco, borderRadius: 20, padding: 20, maxHeight: '92%' },
  titulo: { fontSize: 22, fontWeight: '800', color: colores.titulo },
  sub: { fontSize: 15, color: colores.textoSecundario, marginTop: 4, marginBottom: 4, lineHeight: 21 },
  etiqueta: { fontSize: 15.5, fontWeight: '700', color: colores.titulo, marginTop: 12, marginBottom: 6 },
  entrada: { borderWidth: 1, borderColor: colores.borde, borderRadius: radios.campo, paddingHorizontal: 12, minHeight: 48, fontSize: 17, color: colores.texto },
  contador: { alignSelf: 'flex-end', fontSize: 12, color: colores.textoTenue, marginTop: 4 },
  info: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: colores.primarioSuave, borderRadius: radios.tarjeta, padding: 12, marginTop: 10 },
  infoTexto: { flex: 1, color: colores.titulo, fontSize: 13.5, lineHeight: 19 },
  error: { color: '#B91C1C', fontSize: 14.5, fontWeight: '700', marginTop: 10 },
  cancelar: { alignItems: 'center', paddingVertical: 14 },
  cancelarTexto: { fontSize: 18, fontWeight: '600', color: colores.textoSecundario },
});
