import { Image, Modal, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { EnlaceFirma } from '@/api/firmas';
import { colores, radios } from '@/tema/colores';
import { fechaCorta } from '@/utilidades/formato';

/** Abre el menú del teléfono para enviar el link de firma (WhatsApp, correo…). */
export function compartirEnlace(enlace: EnlaceFirma, para: string) {
  return Share.share({ message: `Total Weight · ${para} del servicio ${enlace.numeroOs}: ${enlace.url}` });
}

interface Props {
  /** null = cerrado. */
  enlace: EnlaceFirma | null;
  titulo: string;
  explicacion: string;
  /** Texto que acompaña al link al compartirlo. */
  para: string;
  onCerrar: () => void;
}

/** QR y link para que alguien firme desde su propio celular. */
export function ModalEnlaceFirma({ enlace, titulo, explicacion, para, onCerrar }: Props) {
  return (
    <Modal visible={!!enlace} animationType="slide" onRequestClose={onCerrar}>
      <SafeAreaView style={estilos.area}>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
          <View style={estilos.tituloFila}>
            <Pressable onPress={onCerrar} hitSlop={12} accessibilityRole="button" accessibilityLabel="Cerrar">
              <Ionicons name="close" size={26} color={colores.titulo} />
            </Pressable>
            <Text style={estilos.titulo}>{titulo}</Text>
          </View>
          {enlace && (
            <>
              <Text style={estilos.linea}>{explicacion}</Text>
              <View style={estilos.qrCaja}>
                <Image source={{ uri: `data:image/png;base64,${enlace.qrPng}` }} style={estilos.qr} resizeMode="contain" accessibilityLabel="Código QR de firma" />
              </View>
              <Text selectable style={[estilos.linea, { textAlign: 'center' }]}>
                {enlace.url}
              </Text>
              {!!enlace.venceEn && <Text style={estilos.vence}>Válido hasta el {fechaCorta(enlace.venceEn)}</Text>}
              <Pressable onPress={() => void compartirEnlace(enlace, para)} style={estilos.boton} accessibilityRole="button" testID="compartir-enlace">
                <Ionicons name="share-social-outline" size={20} color={colores.blanco} />
                <Text style={estilos.botonTexto}>Compartir link</Text>
              </Pressable>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const estilos = StyleSheet.create({
  area: { flex: 1, backgroundColor: colores.fondo },
  tituloFila: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  titulo: { fontWeight: '700', color: colores.titulo, flexShrink: 1, fontSize: 22 },
  linea: { fontSize: 14.5, color: colores.textoSecundario, lineHeight: 20 },
  qrCaja: { alignSelf: 'center', backgroundColor: colores.blanco, padding: 12, borderRadius: radios.tarjeta, borderWidth: 1, borderColor: colores.bordeSuave },
  qr: { width: 240, height: 240 },
  vence: { textAlign: 'center', color: colores.textoSecundario, fontSize: 13.5 },
  boton: { minHeight: 52, borderRadius: radios.boton, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colores.primario },
  botonTexto: { color: colores.blanco, fontSize: 16.5, fontWeight: '700' },
});
