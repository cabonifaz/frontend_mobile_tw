import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { obtenerCierreOs, solicitarCierreOs } from '@/api/cierreOs';
import { ErrorApi } from '@/api/cliente';
import { Aviso } from '@/componentes/Aviso';
import { Boton } from '@/componentes/Boton';
import { useConsulta } from '@/hooks/useConsulta';
import { useRefrescoAutomatico } from '@/hooks/useRefrescoAutomatico';
import { useSesion } from '@/sesion/SesionContext';
import { colores, radios } from '@/tema/colores';

const MAX_MOTIVO = 500;

/**
 * "Terminar y cerrar" cuando la OS / OM todavía tiene objetivos sin terminar: avisa que se cierra por completo y que no se podrá retomar, pide el motivo y
 * envía la solicitud a Jefatura. Mientras espera muestra que está pendiente; si la rechazan, el motivo del jefe. Sin objetivos pendientes no muestra nada.
 */
export function CierreAnticipado({ idOs }: { idOs: number }) {
  const { sesion } = useSesion();
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);

  const { datos, cargando, error, recargar } = useConsulta((token) => obtenerCierreOs(token, idOs), `cierre-os|${idOs}`);

  const primeraVez = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (primeraVez.current) primeraVez.current = false;
      else void recargar();
    }, [recargar]),
  );
  // La respuesta de Jefatura aparece sola
  useRefrescoAutomatico(recargar, 30);

  async function enviar() {
    const limpio = motivo.trim();
    if (!sesion || enviando || limpio.length < 3) return;
    setEnviando(true);
    setFallo(null);
    try {
      await solicitarCierreOs(sesion.token, idOs, limpio);
      setAbierto(false);
      setMotivo('');
      await recargar();
    } catch (e) {
      setFallo(e instanceof ErrorApi && e.estadoHttp === 0 ? 'Sin conexión: pedir el cierre necesita señal. Inténtalo cuando vuelva.' : e instanceof Error ? e.message : 'No se pudo enviar la solicitud.');
    } finally {
      setEnviando(false);
    }
  }

  if (cargando && !datos) return <ActivityIndicator color={colores.primario} style={{ marginTop: 14 }} />;
  if (!datos) return error ? <Text style={estilos.sinDatos}>No se pudo consultar el cierre de la orden: {error}</Text> : null;

  if (datos.estadoOs === 'finalizada') {
    if (datos.estado !== 'aprobada') return null;
    return (
      <View style={[estilos.caja, estilos.verde]} testID="cierre-aprobado">
        <Ionicons name="lock-closed" size={22} color={colores.verdeEtiquetaTexto} />
        <View style={{ flex: 1 }}>
          <Text style={[estilos.titulo, { color: colores.verdeEtiquetaTexto }]}>{datos.numeroOs} cerrada con aprobación de Jefatura</Text>
          <Text style={estilos.texto}>Ya no se puede retomar.{datos.comentario ? ` Comentario: “${datos.comentario}”` : ''}</Text>
        </View>
      </View>
    );
  }
  if (datos.sinTerminar === 0) return null;

  if (datos.estado === 'pendiente') {
    return (
      <View style={[estilos.caja, estilos.ambar]} testID="cierre-pendiente">
        <Ionicons name="time-outline" size={22} color={colores.amarilloTexto} />
        <View style={{ flex: 1 }}>
          <Text style={[estilos.titulo, { color: colores.amarilloTexto }]}>Esperando la aprobación de Jefatura</Text>
          <Text style={estilos.texto}>Pediste cerrar {datos.numeroOs}. Mientras no la aprueben, la orden sigue abierta. Te llegará una notificación con la respuesta.</Text>
          {!!datos.motivo && <Text style={estilos.texto}>Tu motivo: “{datos.motivo}”</Text>}
        </View>
      </View>
    );
  }

  const sinFirma = Math.max(0, datos.objetivos - datos.firmados);
  return (
    <View style={{ marginTop: 10 }}>
      {datos.estado === 'rechazada' && (
        <View style={[estilos.caja, estilos.rojo, { marginTop: 0, marginBottom: 10 }]} testID="cierre-rechazado">
          <Ionicons name="close-circle" size={22} color={colores.rojo} />
          <View style={{ flex: 1 }}>
            <Text style={[estilos.titulo, { color: colores.rojo }]}>Jefatura no aprobó el cierre</Text>
            <Text style={estilos.texto}>{datos.comentario ? `“${datos.comentario}”. ` : ''}La orden sigue abierta: puedes continuar con los objetivos.</Text>
          </View>
        </View>
      )}
      <Pressable
        onPress={() => {
          setFallo(null);
          setAbierto(true);
        }}
        style={estilos.boton}
        accessibilityRole="button"
        testID="terminar-cierre-anticipado"
      >
        <Text style={estilos.botonTexto}>Terminar y cerrar el servicio</Text>
      </Pressable>

      <Modal visible={abierto} transparent animationType="fade" onRequestClose={() => { if (!enviando) setAbierto(false); }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={estilos.fondoModal}>
          <View style={estilos.modal} testID="cierre-dialogo">
            <Ionicons name="warning" size={44} color={colores.naranja} style={{ alignSelf: 'center' }} />
            <Text style={estilos.modalTitulo}>Vas a cerrar {datos.numeroOs} por completo</Text>
            <Text style={estilos.modalTexto}>
              {datos.sinTerminar === 1 ? `Queda 1 de ${datos.objetivos} objetivos sin terminar` : `Quedan ${datos.sinTerminar} de ${datos.objetivos} objetivos sin terminar`}
              {sinFirma === 1 ? ' y falta la firma de 1 informe' : sinFirma > 1 ? ` y faltan las firmas de ${sinFirma} informes` : ''}.
            </Text>
            <View style={[estilos.caja, estilos.rojo, { marginTop: 0 }]}>
              <Ionicons name="lock-closed" size={20} color={colores.rojo} />
              <Text style={[estilos.texto, { flex: 1, marginTop: 0 }]}>
                <Text style={{ fontWeight: '800' }}>No podrás retomar este servicio</Text> ni trabajar en los objetivos que faltan, incluidas sus otras visitas.
              </Text>
            </View>
            <Text style={estilos.modalTexto}>Primero tiene que aprobarlo Jefatura. Hasta que responda, la orden sigue abierta.</Text>
            <Text style={estilos.campoEtiqueta}>¿Por qué se cierra sin terminar? *</Text>
            <TextInput
              value={motivo}
              onChangeText={setMotivo}
              placeholder="Ej.: El cliente canceló el resto de los equipos."
              placeholderTextColor={colores.placeholder}
              maxLength={MAX_MOTIVO}
              multiline
              editable={!enviando}
              style={estilos.entrada}
              testID="cierre-motivo"
            />
            {!!fallo && <Aviso tipo="error" mensaje={fallo} />}
            <Boton titulo="Pedir aprobación a Jefatura" onPress={() => void enviar()} cargando={enviando} deshabilitado={motivo.trim().length < 3} />
            <Boton titulo="Cancelar" variante="secundario" onPress={() => setAbierto(false)} deshabilitado={enviando} />
          </View>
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
  boton: { minHeight: 52, borderRadius: radios.boton, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, backgroundColor: colores.primarioOscuro },
  botonTexto: { color: colores.blanco, fontSize: 16.5, fontWeight: '700' },
  fondoModal: { flex: 1, backgroundColor: 'rgba(11,31,58,0.55)', justifyContent: 'center', padding: 20 },
  modal: { backgroundColor: colores.tarjeta, borderRadius: 18, padding: 20, gap: 12, maxWidth: 520, width: '100%', alignSelf: 'center' },
  modalTitulo: { fontSize: 19, fontWeight: '800', color: colores.titulo, textAlign: 'center' },
  modalTexto: { fontSize: 14, lineHeight: 20, color: colores.textoSecundario, textAlign: 'center' },
  campoEtiqueta: { fontSize: 13.5, fontWeight: '700', color: colores.titulo },
  entrada: { borderWidth: 1, borderColor: colores.borde, borderRadius: radios.campo, paddingHorizontal: 12, paddingVertical: 10, minHeight: 78, fontSize: 14.5, color: colores.texto, textAlignVertical: 'top' },
});
