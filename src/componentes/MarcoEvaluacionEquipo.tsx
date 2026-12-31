import type { ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { nombreDeCodigo, obtenerCatalogo } from '@/api/catalogos';
import { EncabezadoApp } from '@/componentes/EncabezadoApp';
import { useConsulta } from '@/hooks/useConsulta';
import { useDiseno } from '@/hooks/useDiseno';
import { useSesion } from '@/sesion/SesionContext';
import { colores } from '@/tema/colores';

interface Props {
  titulo: string;
  /** Texto bajo el título (equipo y evaluación). */
  subtitulo?: string | null;
  onRecargar?: () => void | Promise<void>;
  recargando?: boolean;
  /** Se dibuja encima del contenido y no se desplaza con él (p. ej. el botón flotante de guardar). */
  flotante?: ReactNode;
  children: ReactNode;
}

/** Marco común de las pantallas del trabajo de un equipo de una evaluación (M18): encabezado de la app, flecha de volver y título. */
export function MarcoEvaluacionEquipo({ titulo, subtitulo, onRecargar, recargando = false, flotante, children }: Props) {
  const { sesion } = useSesion();
  const usuario = sesion?.usuario;
  const d = useDiseno();
  const { datos: cargos } = useConsulta((token) => obtenerCatalogo(token, 'CARGO_USUARIO').catch(() => undefined));
  const cargo = nombreDeCodigo(cargos ?? undefined, usuario?.cargo) ?? usuario?.cargo ?? 'Técnico de Campo';

  return (
    <SafeAreaView style={estilos.area} edges={['top']}>
      <EncabezadoApp nombre={usuario?.nombre ?? ''} apellido={usuario?.apellido} subtitulo={`${usuario?.nombre ?? ''} · ${cargo}`} />
      <ScrollView
        contentContainerStyle={[estilos.contenido, { paddingHorizontal: d.margen, maxWidth: d.anchoMaximo }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={onRecargar ? <RefreshControl refreshing={recargando} onRefresh={() => void onRecargar()} colors={[colores.primario]} /> : undefined}
      >
        <View style={estilos.tituloFila}>
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Volver">
            <Ionicons name="arrow-back" size={24} color={colores.titulo} />
          </Pressable>
          <Text style={[estilos.titulo, { fontSize: d.tituloPantalla }]} accessibilityRole="header">
            {titulo}
          </Text>
        </View>
        {!!subtitulo && <Text style={estilos.subtitulo}>{subtitulo}</Text>}
        {children}
      </ScrollView>
      {flotante}
    </SafeAreaView>
  );
}

const estilos = StyleSheet.create({
  area: { flex: 1, backgroundColor: colores.fondo },
  contenido: { paddingTop: 18, paddingBottom: 32, width: '100%', alignSelf: 'center' },
  tituloFila: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 },
  titulo: { fontWeight: '700', color: colores.titulo, flexShrink: 1 },
  subtitulo: { color: colores.textoSecundario, fontSize: 14, marginBottom: 12 },
});
