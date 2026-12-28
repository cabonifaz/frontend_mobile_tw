import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { ErrorApi } from '@/api/cliente';
import { obtenerReprogramacionOs, solicitarReprogramacionOs } from '@/api/reprogramacionOs';
import { Aviso } from '@/componentes/Aviso';
import { Boton } from '@/componentes/Boton';
import { SelectorFecha } from '@/componentes/SelectorFecha';
import { useConsulta } from '@/hooks/useConsulta';
import { useRefrescoAutomatico } from '@/hooks/useRefrescoAutomatico';
import { useSesion } from '@/sesion/SesionContext';
import { colores, radios } from '@/tema/colores';
import { fechaLimaHoy } from '@/utilidades/agenda';
import { errorPropuestaReprogramacion, fechaTexto, HORARIOS_RAPIDOS, MAX_MOTIVO_REPROGRAMACION } from '@/utilidades/reprogramacionPendientes';

/**
 * "Reprogramar lo pendiente": al cerrar la jornada con objetivos sin concluir, el técnico propone otra fecha para ellos DENTRO DE LA MISMA OS / OM, sin perder lo avanzado.
 * Jefatura la aprueba (Aprobaciones); al aprobarla los objetivos salen de la visita de hoy y Programación agenda la nueva visita. Mientras espera muestra que está pendiente;
 * si la rechazan, el motivo del jefe. Si todavía no se puede (por ejemplo, la orden no va por visitas) lo dice. Sin objetivos pendientes ni historial no muestra nada.
 */
export function ReprogramarPendientes({ idOs }: { idOs: number }) {
  const { sesion } = useSesion();
  const [abierto, setAbierto] = useState(false);
  const [fecha, setFecha] = useState('');
  const [horaInicio, setHoraInicio] = useState('');
  const [horaFin, setHoraFin] = useState('');
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);

  const { datos, cargando, error, recargar } = useConsulta((token) => obtenerReprogramacionOs(token, idOs), `reprogramacion-os|${idOs}`);

  const primeraVez = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (primeraVez.current) primeraVez.current = false;
      else void recargar();
    }, [recargar]),
  );
  // La respuesta de Jefatura aparece sola
  useRefrescoAutomatico(recargar, 30);

  const errorForm = errorPropuestaReprogramacion({ fecha, horaInicio, horaFin, motivo }, fechaLimaHoy());

  async function enviar() {
    if (!sesion || enviando || errorForm) return;
    setEnviando(true);
    setFallo(null);
    try {
      await solicitarReprogramacionOs(sesion.token, idOs, { fecha, horaInicio, horaFin, motivo });
      setAbierto(false);
      setFecha('');
      setHoraInicio('');
      setHoraFin('');
      setMotivo('');
      await recargar();
    } catch (e) {
      setFallo(e instanceof ErrorApi && e.estadoHttp === 0 ? 'Sin conexión: pedir la reprogramación necesita señal. Inténtalo cuando vuelva.' : e instanceof Error ? e.message : 'No se pudo enviar la solicitud.');
    } finally {
      setEnviando(false);
    }
  }

  if (cargando && !datos) return <ActivityIndicator color={colores.primario} style={{ marginTop: 14 }} />;
  if (!datos) return error ? <Text style={estilos.sinDatos}>No se pudo consultar la reprogramación: {error}</Text> : null;
  if (datos.estadoOs === 'finalizada') return null;

  if (datos.estado === 'pendiente') {
    return (
      <View style={[estilos.caja, estilos.ambar]} testID="reprogramacion-pendiente">
        <Ionicons name="time-outline" size={22} color={colores.amarilloTexto} />
        <View style={{ flex: 1 }}>
          <Text style={[estilos.titulo, { color: colores.amarilloTexto }]}>Reprogramación esperando a Jefatura</Text>
          <Text style={estilos.texto}>
            Propusiste el {fechaTexto(datos.fechaPropuesta)}{datos.horaInicio && datos.horaFin ? ` de ${datos.horaInicio} a ${datos.horaFin}` : ''} para lo pendiente de {datos.numeroOs}.
            Mientras no la aprueben, los objetivos siguen en tu visita. Te llegará una notificación.
          </Text>
          {!!datos.motivo && <Text style={estilos.texto}>Tu motivo: “{datos.motivo}”</Text>}
        </View>
      </View>
    );
  }

  const aprobada = datos.estado === 'aprobada';
  const rechazada = datos.estado === 'rechazada';
  if (!datos.disponible && !aprobada) {
    return datos.motivoNoDisponible ? <Text style={estilos.sinDatos} testID="reprogramacion-no-disponible">Reprogramar lo pendiente: {datos.motivoNoDisponible}</Text> : null;
  }

  return (
    <View style={{ marginTop: 10 }}>
      {aprobada && (
        <View style={[estilos.caja, estilos.verde, { marginTop: 0, marginBottom: datos.disponible ? 10 : 0 }]} testID="reprogramacion-aprobada">
          <Ionicons name="checkmark-circle" size={22} color={colores.verdeEtiquetaTexto} />
          <View style={{ flex: 1 }}>
            <Text style={[estilos.titulo, { color: colores.verdeEtiquetaTexto }]}>Jefatura aprobó reprogramar lo pendiente</Text>
            <Text style={estilos.texto}>
              Esos objetivos salieron de esta visita y vuelven a Programación Operativa para {datos.numeroOs} (propuesta: {fechaTexto(datos.fechaPropuesta)}); solo falta que el cliente confirme la nueva fecha. Lo que avanzaste se conserva.
              {datos.comentario ? ` Comentario: “${datos.comentario}”` : ''}
            </Text>
          </View>
        </View>
      )}
      {rechazada && datos.disponible && (
        <View style={[estilos.caja, estilos.rojo, { marginTop: 0, marginBottom: 10 }]} testID="reprogramacion-rechazada">
          <Ionicons name="close-circle" size={22} color={colores.rojo} />
          <View style={{ flex: 1 }}>
            <Text style={[estilos.titulo, { color: colores.rojo }]}>Jefatura no aprobó la reprogramación</Text>
            <Text style={estilos.texto}>{datos.comentario ? `“${datos.comentario}”. ` : ''}Los objetivos siguen en tu visita: puedes terminarlos o proponer otra fecha.</Text>
          </View>
        </View>
      )}
      {datos.disponible && (
        <Pressable
          onPress={() => {
            setFallo(null);
            setAbierto(true);
          }}
          style={estilos.boton}
          accessibilityRole="button"
          testID="reprogramar-pendientes"
        >
          <Ionicons name="calendar-outline" size={20} color={colores.primario} />
          <Text style={estilos.botonTexto}>Reprogramar lo pendiente</Text>
        </Pressable>
      )}

      <Modal visible={abierto} transparent animationType="fade" onRequestClose={() => { if (!enviando) setAbierto(false); }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={estilos.fondoModal}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }} keyboardShouldPersistTaps="handled">
            <View style={estilos.modal} testID="reprogramacion-dialogo">
              <Ionicons name="calendar" size={42} color={colores.primario} style={{ alignSelf: 'center' }} />
              <Text style={estilos.modalTitulo}>Reprogramar lo pendiente de {datos.numeroOs}</Text>
              <Text style={estilos.modalTexto}>
                {datos.pendientes === 1 ? 'Queda 1 objetivo' : `Quedan ${datos.pendientes} objetivos`} sin concluir en tu visita
                {datos.codigos ? ` (${datos.codigos})` : ''}.
              </Text>
              <View style={[estilos.caja, estilos.verde, { marginTop: 0 }]}>
                <Ionicons name="shield-checkmark-outline" size={20} color={colores.verdeEtiquetaTexto} />
                <Text style={[estilos.texto, { flex: 1, marginTop: 0 }]}>
                  <Text style={{ fontWeight: '800' }}>No pierdes lo que ya avanzaste.</Text> La nueva visita es de la misma orden {datos.numeroOs}, no se crea otra. Primero tiene que aprobarlo Jefatura; luego vuelve a Programación Operativa y solo falta que el cliente confirme la nueva fecha.
                </Text>
              </View>
              <Text style={estilos.campoEtiqueta}>Nueva fecha *</Text>
              <SelectorFecha valor={fecha} onCambio={setFecha} hoy={fechaLimaHoy()} deshabilitado={enviando} />
              <Text style={estilos.campoEtiqueta}>Horario *</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {HORARIOS_RAPIDOS.map((h) => {
                  const activo = horaInicio === h.horaInicio && horaFin === h.horaFin;
                  return (
                    <Pressable
                      key={h.texto}
                      onPress={() => {
                        setHoraInicio(h.horaInicio);
                        setHoraFin(h.horaFin);
                      }}
                      disabled={enviando}
                      style={[estilos.atajoHora, activo && { backgroundColor: colores.primario }]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: activo }}
                    >
                      <Text style={[estilos.atajoHoraTexto, activo && { color: colores.blanco }]}>{h.texto}</Text>
                      <Text style={[estilos.atajoHoraRango, activo && { color: colores.blanco }]}>{h.horaInicio}–{h.horaFin}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={estilos.campoEtiqueta}>Hora de inicio *</Text>
                  <TextInput value={horaInicio} onChangeText={setHoraInicio} placeholder="08:00" placeholderTextColor={colores.placeholder} maxLength={5} autoCapitalize="none" keyboardType="numbers-and-punctuation" editable={!enviando} style={estilos.entradaLinea} testID="reprogramacion-inicio" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={estilos.campoEtiqueta}>Hora de fin *</Text>
                  <TextInput value={horaFin} onChangeText={setHoraFin} placeholder="12:00" placeholderTextColor={colores.placeholder} maxLength={5} autoCapitalize="none" keyboardType="numbers-and-punctuation" editable={!enviando} style={estilos.entradaLinea} testID="reprogramacion-fin" />
                </View>
              </View>
              <Text style={estilos.campoEtiqueta}>¿Por qué queda pendiente? *</Text>
              <TextInput
                value={motivo}
                onChangeText={setMotivo}
                placeholder="Ej.: No alcanzó el tiempo; el cliente da acceso a los equipos restantes otro día."
                placeholderTextColor={colores.placeholder}
                maxLength={MAX_MOTIVO_REPROGRAMACION}
                multiline
                editable={!enviando}
                style={estilos.entrada}
                testID="reprogramacion-motivo"
              />
              {!!errorForm && (fecha !== '' || horaInicio !== '' || horaFin !== '' || motivo !== '') && <Text style={estilos.errorForm}>{errorForm}</Text>}
              {!!fallo && <Aviso tipo="error" mensaje={fallo} />}
              <Boton titulo="Pedir aprobación a Jefatura" onPress={() => void enviar()} cargando={enviando} deshabilitado={!!errorForm || enviando} />
              <Boton titulo="Cancelar" variante="secundario" onPress={() => setAbierto(false)} deshabilitado={enviando} />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const estilos = StyleSheet.create({
  caja: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', borderWidth: 1, borderRadius: radios.tarjeta, padding: 12, marginTop: 10 },
  verde: { backgroundColor: colores.verdeFondo, borderColor: colores.verdeBorde },
  ambar: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
  rojo: { backgroundColor: colores.rojoEtiquetaFondo, borderColor: colores.rojoEtiquetaFondo },
  titulo: { fontSize: 15.5, fontWeight: '800' },
  texto: { fontSize: 14, color: colores.texto, lineHeight: 20, marginTop: 3 },
  sinDatos: { fontSize: 13, color: colores.textoSecundario, textAlign: 'center', marginTop: 12 },
  boton: { minHeight: 52, borderRadius: radios.boton, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, flexDirection: 'row', gap: 8, borderWidth: 1.5, borderColor: colores.primario, backgroundColor: colores.blanco },
  botonTexto: { color: colores.primario, fontSize: 16.5, fontWeight: '700' },
  fondoModal: { flex: 1, backgroundColor: 'rgba(11,31,58,0.55)', padding: 20 },
  modal: { backgroundColor: colores.tarjeta, borderRadius: 18, padding: 20, gap: 10, maxWidth: 520, width: '100%', alignSelf: 'center' },
  modalTitulo: { fontSize: 19, fontWeight: '800', color: colores.titulo, textAlign: 'center' },
  modalTexto: { fontSize: 14, lineHeight: 20, color: colores.textoSecundario, textAlign: 'center' },
  campoEtiqueta: { fontSize: 13.5, fontWeight: '700', color: colores.titulo },
  entradaLinea: { borderWidth: 1, borderColor: colores.borde, borderRadius: radios.campo, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colores.texto },
  entrada: { borderWidth: 1, borderColor: colores.borde, borderRadius: radios.campo, paddingHorizontal: 12, paddingVertical: 10, minHeight: 78, fontSize: 14.5, color: colores.texto, textAlignVertical: 'top' },
  errorForm: { fontSize: 13, color: colores.rojo },
  atajoHora: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colores.primario, borderRadius: radios.campo, backgroundColor: colores.blanco },
  atajoHoraTexto: { color: colores.primario, fontSize: 13.5, fontWeight: '700' },
  atajoHoraRango: { color: colores.textoSecundario, fontSize: 12 },
});
