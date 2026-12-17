import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { obtenerAnticipado, solicitarCorrelativoAnticipado, type ObjetivoAnticipado, type TicketCreado } from '@/api/correlativos';
import { Aviso } from '@/componentes/Aviso';
import { Boton } from '@/componentes/Boton';
import { useConsulta } from '@/hooks/useConsulta';
import { useSesion } from '@/sesion/SesionContext';
import { colores, radios } from '@/tema/colores';
import { MAX_TIPO_OTRO, esTipoOtro } from '@/utilidades/correlativos';

const MAX_OBSERVACION = 300;

interface Props {
  visible: boolean;
  idOs: number;
  /** `creado` = se creó el ticket (la pantalla puede volver a leer lo que necesite). */
  onCerrar: (creado: boolean) => void;
}

/**
 * Servicio Programado — "Pedir correlativo anticipado": EN RUTA a la planta el técnico elige primero el objetivo (equipo) y luego pide su correlativo a Metrología
 * (tipo de certificado y observación opcional). El back decide si ya se puede (salida marcada; OS en ruta, en ejecución o pausada) y qué objetivos se pueden elegir
 * (no completados, no bloqueados, sin certificado ni ticket abierto): la app solo lo muestra. Exige conexión. El correlativo se usa luego en el equipo, tras los ensayos.
 */
export function CorrelativoAnticipadoModal(props: Props) {
  if (!props.visible) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => props.onCerrar(false)}>
      <View style={estilos.velo}>
        <Contenido {...props} />
      </View>
    </Modal>
  );
}

function Contenido({ idOs, onCerrar }: Props) {
  const { sesion } = useSesion();
  const [idOsEquipo, setIdOsEquipo] = useState<number | null>(null);
  const [idTipo, setIdTipo] = useState<number | null>(null);
  const [tipoOtro, setTipoOtro] = useState('');
  const [observacion, setObservacion] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creado, setCreado] = useState<{ ticket: TicketCreado | null; mensaje: string; equipo: string } | null>(null);

  const { datos, cargando, error: errorCarga } = useConsulta((token) => obtenerAnticipado(token, idOs), `anticipado|${idOs}`);
  const cab = datos?.cabecera;
  const objetivos = datos?.objetivos ?? [];
  const tipos = datos?.tipos ?? [];
  const elegido = objetivos.find((o) => o.idOsEquipo === idOsEquipo) ?? null;
  const esOtro = esTipoOtro(tipos.find((t) => t.idTipo === idTipo)?.nombre);
  const listo = !!cab?.puedeSolicitar && !!elegido && idTipo !== null && (!esOtro || !!tipoOtro.trim());

  async function pedir() {
    if (!sesion || !elegido || idTipo === null || !listo) return;
    setEnviando(true);
    setError(null);
    try {
      const r = await solicitarCorrelativoAnticipado(sesion.token, idOs, elegido.idOsEquipo, idTipo, observacion.slice(0, MAX_OBSERVACION), esOtro ? tipoOtro : '');
      setCreado({ ticket: r.datos, mensaje: r.mensaje, equipo: titulo(elegido) });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo pedir el correlativo.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <View style={estilos.modal} testID="modal-correlativo-anticipado">
      <Pressable onPress={() => onCerrar(!!creado)} style={estilos.cerrar} hitSlop={12} accessibilityRole="button" accessibilityLabel="Cerrar">
        <Ionicons name="close" size={26} color={colores.titulo} />
      </Pressable>
      <Text style={estilos.titulo}>Pedir correlativo anticipado</Text>
      {!!cab && <Text style={estilos.subtitulo}>{cab.numeroOs} · en ruta a la planta</Text>}

      {cargando ? (
        <ActivityIndicator color={colores.primario} style={{ marginVertical: 30 }} />
      ) : errorCarga || !cab ? (
        <View style={{ marginTop: 14 }}>
          <Aviso tipo="error" mensaje={errorCarga ?? 'No se pudo leer el servicio.'} />
        </View>
      ) : creado ? (
        <View style={{ marginTop: 16 }}>
          <View style={estilos.exito} testID="anticipado-creado">
            <Ionicons name="checkmark-circle" size={26} color={colores.verde} />
            <View style={{ flex: 1 }}>
              <Text style={estilos.exitoTitulo}>{creado.ticket?.numero ?? 'Solicitud enviada'}</Text>
              <Text style={estilos.exitoTexto}>
                {creado.equipo}. Metrología te asignará el correlativo; lo usarás en el equipo al terminar los ensayos.
              </Text>
            </View>
          </View>
          <View style={{ marginTop: 14 }}>
            <Boton titulo="Listo" onPress={() => onCerrar(true)} />
          </View>
        </View>
      ) : (
        <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ paddingBottom: 4 }} keyboardShouldPersistTaps="handled">
          {!cab.puedeSolicitar && (
            <View style={{ marginTop: 14 }}>
              <Aviso mensaje={cab.motivo ?? 'Aún no puedes pedir el correlativo.'} />
            </View>
          )}

          <Text style={estilos.etiqueta}>1. ¿A qué objetivo se refiere? *</Text>
          {objetivos.length === 0 ? (
            <Text style={estilos.ayuda}>Este servicio no tiene objetivos.</Text>
          ) : (
            objetivos.map((o) => (
              <FilaObjetivo key={o.idOsEquipo} o={o} activo={o.idOsEquipo === idOsEquipo} habilitado={cab.puedeSolicitar && o.seleccionable} onPress={() => setIdOsEquipo(o.idOsEquipo)} />
            ))
          )}

          <Text style={estilos.etiqueta}>2. Tipo de certificado *</Text>
          <View style={estilos.chips}>
            {tipos.map((t) => {
              const activo = t.idTipo === idTipo;
              return (
                <Pressable
                  key={t.idTipo}
                  onPress={() => setIdTipo(t.idTipo)}
                  disabled={!cab.puedeSolicitar}
                  style={[estilos.chip, activo && estilos.chipActivo, !cab.puedeSolicitar && { opacity: 0.5 }]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: activo, disabled: !cab.puedeSolicitar }}
                  testID={`tipo-${t.idTipo}`}
                >
                  <Text style={[estilos.chipTexto, activo && { color: colores.blanco }]}>{t.nombre}</Text>
                </Pressable>
              );
            })}
          </View>
          {esOtro && (
            <TextInput
              value={tipoOtro}
              onChangeText={setTipoOtro}
              maxLength={MAX_TIPO_OTRO}
              editable={cab.puedeSolicitar}
              placeholder="Escribe el tipo de certificado *"
              placeholderTextColor={colores.placeholder}
              style={[estilos.entrada, { minHeight: 0, marginTop: 10 }]}
              accessibilityLabel="Tipo de certificado"
              testID="anticipado-tipo-otro"
            />
          )}

          <Text style={estilos.etiqueta}>Observación (opcional)</Text>
          <TextInput
            value={observacion}
            onChangeText={(t) => setObservacion(t.slice(0, MAX_OBSERVACION))}
            maxLength={MAX_OBSERVACION}
            multiline
            editable={cab.puedeSolicitar}
            placeholder="Ej.: llevo juego de pesas M1"
            placeholderTextColor={colores.placeholder}
            style={estilos.entrada}
            testID="anticipado-observacion"
          />
          <Text style={estilos.contador}>
            {observacion.length}/{MAX_OBSERVACION}
          </Text>

          {!!error && (
            <View style={{ marginTop: 8 }}>
              <Aviso tipo="error" mensaje={error} />
            </View>
          )}
          <View style={{ marginTop: 12 }}>
            <Boton titulo="Pedir correlativo" onPress={() => void pedir()} cargando={enviando} deshabilitado={!listo} />
          </View>
          <Text style={estilos.ayuda}>Necesita conexión. Usar el correlativo en el informe sigue pidiendo los ensayos finalizados.</Text>
        </ScrollView>
      )}
    </View>
  );
}

const titulo = (o: ObjetivoAnticipado) => `Equipo ${o.numero} · ${o.nombre}`;

function FilaObjetivo({ o, activo, habilitado, onPress }: { o: ObjetivoAnticipado; activo: boolean; habilitado: boolean; onPress: () => void }) {
  const detalle = [o.marca, o.modelo, o.numeroSerie ? `Serie ${o.numeroSerie}` : null, o.codigoCliente ?? o.codigoTw].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={onPress}
      disabled={!habilitado}
      style={[estilos.objetivo, activo && estilos.objetivoActivo, !habilitado && estilos.objetivoInactivo]}
      accessibilityRole="radio"
      accessibilityState={{ selected: activo, disabled: !habilitado }}
      accessibilityLabel={`${titulo(o)}${o.motivo ? `. ${o.motivo}` : ''}`}
      testID={`objetivo-${o.idOsEquipo}`}
    >
      <Ionicons name={activo ? 'radio-button-on' : 'radio-button-off'} size={22} color={habilitado ? colores.primario : colores.textoTenue} />
      <View style={{ flex: 1 }}>
        <Text style={estilos.objetivoTitulo}>{titulo(o)}</Text>
        {!!detalle && <Text style={estilos.objetivoDetalle}>{detalle}</Text>}
        {!!o.motivo && <Text style={estilos.objetivoMotivo}>{o.motivo}</Text>}
      </View>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  velo: { flex: 1, backgroundColor: 'rgba(2,6,23,0.55)', justifyContent: 'center', padding: 20 },
  modal: { backgroundColor: colores.blanco, borderRadius: 22, padding: 20 },
  cerrar: { position: 'absolute', top: 14, right: 14, zIndex: 2 },
  titulo: { fontSize: 22, fontWeight: '800', color: colores.titulo, textAlign: 'center', marginTop: 2, paddingHorizontal: 24 },
  subtitulo: { fontSize: 15, color: colores.textoSecundario, textAlign: 'center', marginTop: 4 },
  etiqueta: { fontSize: 16.5, fontWeight: '700', color: colores.titulo, marginTop: 16, marginBottom: 6 },
  ayuda: { fontSize: 13.5, color: colores.textoSecundario, marginTop: 8, lineHeight: 19 },
  objetivo: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', borderWidth: 1.5, borderColor: colores.borde, borderRadius: radios.tarjeta, padding: 12, marginBottom: 8 },
  objetivoActivo: { borderColor: colores.primario, backgroundColor: colores.primarioSuave },
  objetivoInactivo: { backgroundColor: colores.grisFondo, borderColor: colores.bordeSuave },
  objetivoTitulo: { fontSize: 16, fontWeight: '700', color: colores.titulo },
  objetivoDetalle: { fontSize: 13.5, color: colores.textoSecundario, marginTop: 2 },
  objetivoMotivo: { fontSize: 13, color: colores.amarilloTexto, marginTop: 4, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: colores.borde, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colores.blanco },
  chipActivo: { backgroundColor: colores.primario, borderColor: colores.primario },
  chipTexto: { fontSize: 15, fontWeight: '700', color: colores.titulo },
  entrada: { borderWidth: 1.5, borderColor: colores.borde, borderRadius: radios.campo, padding: 12, minHeight: 72, fontSize: 16, color: colores.titulo, textAlignVertical: 'top' },
  contador: { alignSelf: 'flex-end', fontSize: 12.5, color: colores.textoTenue, marginTop: 4 },
  exito: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: colores.verdeFondo, borderColor: colores.verdeBorde, borderWidth: 1, borderRadius: radios.tarjeta, padding: 14 },
  exitoTitulo: { fontSize: 20, fontWeight: '800', color: colores.titulo },
  exitoTexto: { fontSize: 15, color: colores.titulo, lineHeight: 21, marginTop: 2 },
});
