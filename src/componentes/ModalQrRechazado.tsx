import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ModalForzarEvidencia } from '@/componentes/ModalForzarEvidencia';
import { colores, radios } from '@/tema/colores';

interface Props {
  motivo: string | null;
  /** Lo que decodificó la cámara, para comprobar qué etiqueta se leyó. */
  leido: string | null;
  onLeerDeNuevo: () => void;
  /** Fuerza el registro con el motivo del técnico. Si falla debe lanzar el error. */
  onForzar: (motivoTecnico: string) => Promise<void>;
  onCerrar: () => void;
}

/** El QR no corresponde al equipo: leer de nuevo o forzar el registro con un motivo (HU-12). Se monta solo mientras está abierta. */
export function ModalQrRechazado({ motivo, leido, onLeerDeNuevo, onForzar, onCerrar }: Props) {
  const [forzando, setForzando] = useState(false);
  if (forzando) return <ModalForzarEvidencia nombre="QR del equipo" onAceptar={onForzar} onCerrar={() => setForzando(false)} />;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCerrar}>
      <View style={estilos.velo}>
        <View style={estilos.modal} testID="modal-qr-rechazado">
          <View style={estilos.icono}>
            <Ionicons name="close" size={36} color={colores.blanco} />
          </View>
          <Text style={estilos.titulo}>El QR no coincide</Text>
          <View style={estilos.cajaRoja}>
            <Text style={estilos.cajaRojaTexto}>
              <Text style={{ fontWeight: '800' }}>Motivo: </Text>
              {motivo ?? 'El QR leído no corresponde a este equipo.'}
            </Text>
            {!!leido && <Text style={estilos.cajaRojaTexto}>Se leyó: «{leido.slice(0, 80)}»</Text>}
          </View>
          <Pressable onPress={onLeerDeNuevo} style={estilos.primario} accessibilityRole="button" testID="qr-leer-de-nuevo">
            <Ionicons name="qr-code-outline" size={20} color={colores.blanco} />
            <Text style={estilos.primarioTexto}>Leer de nuevo</Text>
          </Pressable>
          <Pressable onPress={() => setForzando(true)} style={estilos.enlace} accessibilityRole="button" testID="qr-forzar">
            <Text style={estilos.enlaceTexto}>Forzar continuación</Text>
          </Pressable>
          <Pressable onPress={onCerrar} style={estilos.enlace} accessibilityRole="button">
            <Text style={[estilos.enlaceTexto, { color: colores.textoSecundario }]}>Cerrar</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const estilos = StyleSheet.create({
  velo: { flex: 1, backgroundColor: 'rgba(2,6,23,0.7)', justifyContent: 'center', padding: 22 },
  modal: { backgroundColor: colores.blanco, borderRadius: 22, padding: 20, gap: 8 },
  icono: { width: 74, height: 74, borderRadius: 37, backgroundColor: colores.rojo, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  titulo: { fontSize: 24, fontWeight: '800', color: colores.rojoEtiquetaTexto, textAlign: 'center' },
  cajaRoja: { backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FCA5A5', borderRadius: 12, padding: 12, gap: 6 },
  cajaRojaTexto: { color: colores.titulo, fontSize: 15.5, lineHeight: 22 },
  primario: { minHeight: 54, borderRadius: radios.boton, backgroundColor: colores.primario, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 6 },
  primarioTexto: { color: colores.blanco, fontSize: 18, fontWeight: '700' },
  enlace: { alignItems: 'center', paddingVertical: 10 },
  enlaceTexto: { color: colores.rojo, fontSize: 18, fontWeight: '700' },
});
