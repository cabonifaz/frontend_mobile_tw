import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { certificadoPendienteDeEquipo, guardarCertificadoOEncolar } from '@/api/colaTrabajo';
import { obtenerSolicitudConRespaldo } from '@/api/correlativos';
import { Aviso } from '@/componentes/Aviso';
import { Boton } from '@/componentes/Boton';
import { useConsulta } from '@/hooks/useConsulta';
import { useSesion } from '@/sesion/SesionContext';
import { colores, radios } from '@/tema/colores';
import { fechaHoraDe } from '@/utilidades/correlativos';

interface Props {
  visible: boolean;
  idOs: number;
  idOsEquipo: number;
  /** Cierra el modal. `guardado` = el certificado quedó en el informe: el trabajo en el equipo se vuelve a leer. */
  onCerrar: (guardado: boolean) => void;
}

/**
 * HU-14 — Modal "Correlativo y certificado" (etapa 5 del trabajo en el equipo): el correlativo que Metrología asignó al equipo (con su ticket, área y fecha) se coloca como
 * "Certificado / constancia*" y al guardar forma parte del informe técnico, vinculado al número de serie. Ya no hay reserva diaria: el correlativo se solicita con
 * anticipación (con señal) y Metrología lo asigna; sin señal se puede guardar igual: queda en el teléfono y se envía solo al volver la conexión.
 */
export function CertificadoModal(props: Props) {
  if (!props.visible) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => props.onCerrar(false)}>
      <View style={estilos.velo}>
        <Contenido {...props} />
      </View>
    </Modal>
  );
}

function Contenido({ idOs, idOsEquipo, onCerrar }: Props) {
  const { sesion } = useSesion();
  const [enTelefono, setEnTelefono] = useState<string | null>(null); // correlativo ya guardado en el teléfono, por enviar
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const idUsuario = sesion?.usuario?.idUsuario ?? 0;
  const { datos, cargando, error: errorCarga } = useConsulta(async (token) => (await obtenerSolicitudConRespaldo(token, idUsuario, idOs, idOsEquipo)).datos, `modal-cert|${idOs}|${idOsEquipo}`);
  const c = datos?.cabecera;
  const asignado = datos?.asignado ?? null;
  // El correlativo que Metrología asignó (no hay reserva ni se sugiere otro)
  const seleccionado = asignado?.correlativo ?? null;

  useEffect(() => {
    if (idUsuario > 0) void certificadoPendienteDeEquipo(idUsuario, idOs, idOsEquipo).then(setEnTelefono);
  }, [idUsuario, idOs, idOsEquipo]);

  async function guardar() {
    if (!sesion || !seleccionado) return;
    setGuardando(true);
    setError(null);
    try {
      const r = await guardarCertificadoOEncolar(sesion.token, { idUsuario, numeroOs: c?.numeroOs ?? '', equipo: c?.equipo ?? '', idOs, idOsEquipo }, seleccionado);
      if (r.estado === 'en_telefono') {
        setEnTelefono(seleccionado);
        return;
      }
      onCerrar(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el certificado.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <View style={estilos.modal} testID="modal-certificado">
      <Pressable onPress={() => onCerrar(false)} style={estilos.cerrar} hitSlop={12} accessibilityRole="button" accessibilityLabel="Cerrar">
        <Ionicons name="close" size={26} color={colores.titulo} />
      </Pressable>
      <Text style={estilos.titulo}>Correlativo y certificado</Text>

      {cargando ? (
        <ActivityIndicator color={colores.primario} style={{ marginVertical: 30 }} />
      ) : errorCarga || !c ? (
        <Aviso tipo="error" mensaje={errorCarga ?? 'No se pudo leer el equipo.'} />
      ) : (
        <>
          <Text style={estilos.subtitulo}>
            Número de serie: <Text style={{ fontWeight: '800', color: colores.titulo }}>{c.numeroSerie ?? '—'}</Text>
            {c.codigoCliente ? ` · ${c.codigoCliente}` : ''}
          </Text>

          {!c.numeroCertificado && !!enTelefono ? (
            <View style={estilos.guardado} testID="certificado-en-telefono">
              <Ionicons name="cloud-upload-outline" size={22} color={colores.primario} />
              <Text style={estilos.guardadoTexto}>
                Certificado <Text style={{ fontWeight: '800' }}>{enTelefono}</Text> guardado en el teléfono · por enviar. Se envía solo cuando vuelva la señal.
              </Text>
            </View>
          ) : c.numeroCertificado ? (
            <View style={estilos.guardado} testID="certificado-vigente">
              <Ionicons name="checkmark-circle" size={22} color={colores.verde} />
              <Text style={estilos.guardadoTexto}>
                Certificado <Text style={{ fontWeight: '800' }}>{c.numeroCertificado}</Text> guardado: forma parte del informe técnico.
              </Text>
            </View>
          ) : (
            <>
              {asignado && (
                <View style={estilos.asignado}>
                  <View style={estilos.asignadoCab}>
                    <Text style={estilos.asignadoEtiqueta}>CORRELATIVO ASIGNADO</Text>
                    <View style={estilos.pill}>
                      <Text style={estilos.pillTexto}>ASIGNADO</Text>
                    </View>
                  </View>
                  <Text style={estilos.correlativo}>{asignado.correlativo}</Text>
                  <Text style={estilos.asignadoPie}>
                    {asignado.ticket} · Área de Metrología{asignado.asignadoEn ? ` · ${fechaHoraDe(asignado.asignadoEn)}` : ''}
                  </Text>
                </View>
              )}

              {!asignado && (
                <View style={{ marginTop: 14 }}>
                  <Aviso mensaje="Aún no tienes un correlativo asignado. Solicítalo a Metrología y se habilitará aquí." />
                  <View style={{ marginTop: 10 }}>
                    <Boton
                      titulo="Solicitar correlativo"
                      variante="secundario"
                      onPress={() => {
                        onCerrar(false);
                        router.push({ pathname: '/solicitud-correlativo', params: { id: String(idOs), equipo: String(idOsEquipo) } });
                      }}
                    />
                  </View>
                </View>
              )}

              <Text style={estilos.etiqueta}>Certificado / constancia *</Text>
              <View style={[estilos.campo, !!seleccionado && estilos.campoListo]} testID="campo-certificado">
                <Text style={[estilos.campoTexto, !seleccionado && { color: colores.placeholder }]}>{seleccionado ?? 'Elige un correlativo'}</Text>
                {!!seleccionado && <Ionicons name="checkmark-circle" size={22} color={colores.primario} />}
              </View>
              <Text style={estilos.ayuda}>
                Tomado del correlativo al tocar «Usar correlativo». Se vincula al número de serie y forma parte del informe técnico.
              </Text>

              {!!error && (
                <View style={{ marginTop: 10 }}>
                  <Aviso tipo="error" mensaje={error} />
                </View>
              )}
              <View style={{ marginTop: 14 }}>
                <Boton titulo="Guardar" onPress={() => void guardar()} cargando={guardando} deshabilitado={!seleccionado || !!enTelefono} />
              </View>
            </>
          )}
        </>
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  velo: { flex: 1, backgroundColor: 'rgba(2,6,23,0.55)', justifyContent: 'center', padding: 20 },
  modal: { backgroundColor: colores.blanco, borderRadius: 22, padding: 20 },
  cerrar: { position: 'absolute', top: 14, right: 14, zIndex: 2 },
  titulo: { fontSize: 24, fontWeight: '800', color: colores.titulo, textAlign: 'center', marginTop: 2 },
  subtitulo: { fontSize: 15.5, color: colores.textoSecundario, textAlign: 'center', marginTop: 4 },
  guardado: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: colores.verdeFondo, borderColor: colores.verdeBorde, borderWidth: 1, borderRadius: radios.tarjeta, padding: 14, marginTop: 16 },
  guardadoTexto: { flex: 1, color: colores.titulo, fontSize: 16, lineHeight: 22 },
  asignado: { borderWidth: 1.5, borderColor: colores.primario, borderRadius: radios.tarjeta, padding: 14, marginTop: 16, backgroundColor: colores.primarioSuave },
  asignadoCab: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  asignadoEtiqueta: { fontSize: 12.5, fontWeight: '800', color: colores.textoSecundario, letterSpacing: 0.8 },
  pill: { backgroundColor: colores.azulFondo, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 3 },
  pillTexto: { color: colores.azulTexto, fontSize: 11.5, fontWeight: '800' },
  correlativo: { fontSize: 30, fontWeight: '800', color: colores.primario, marginTop: 4 },
  asignadoPie: { fontSize: 14, color: colores.textoSecundario, marginTop: 2 },
  etiqueta: { fontSize: 17, fontWeight: '700', color: colores.titulo, marginTop: 16, marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: colores.borde, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colores.blanco },
  chipActivo: { backgroundColor: colores.primario, borderColor: colores.primario },
  chipTexto: { fontSize: 16, fontWeight: '700', color: colores.titulo },
  campo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1.5, borderColor: colores.borde, borderRadius: radios.campo, paddingHorizontal: 14, minHeight: 52 },
  campoListo: { borderColor: colores.primario, backgroundColor: colores.primarioSuave },
  campoTexto: { fontSize: 18, fontWeight: '700', color: colores.titulo },
  ayuda: { fontSize: 13.5, color: colores.textoSecundario, marginTop: 6, lineHeight: 19 },
});
