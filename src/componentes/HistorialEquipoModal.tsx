import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { obtenerHistorialEquipo, type InformeHistorial } from '@/api/historialEquipo';
import { horaRespaldo } from '@/api/respaldo';
import { Aviso } from '@/componentes/Aviso';
import { useConsulta } from '@/hooks/useConsulta';
import { useDiseno } from '@/hooks/useDiseno';
import { useSesion } from '@/sesion/SesionContext';
import { colores, radios } from '@/tema/colores';
import { fechaCorta } from '@/utilidades/formato';
import { textoEstadoEquipo, textoSeveridad } from '@/utilidades/informe';

const ESTADOS: Record<string, { texto: string; fondo: string; color: string }> = {
  pendiente_revision: { texto: 'POR REVISAR', fondo: colores.amarilloFondo, color: colores.amarilloTexto },
  en_revision: { texto: 'EN REVISIÓN', fondo: colores.azulFondo, color: colores.azulTexto },
  observado: { texto: 'OBSERVADO', fondo: colores.rojoEtiquetaFondo, color: colores.rojoEtiquetaTexto },
  aprobado: { texto: 'APROBADO', fondo: colores.verdeEtiquetaFondo, color: colores.verdeEtiquetaTexto },
  revisado: { texto: 'APROBADO', fondo: colores.verdeEtiquetaFondo, color: colores.verdeEtiquetaTexto },
};

/** Historial de informes de un equipo de la orden. Se monta solo mientras está abierto. */
export function HistorialEquipoModal({ idOs, idOsEquipo, onCerrar }: { idOs: number; idOsEquipo: number; onCerrar: () => void }) {
  const { sesion } = useSesion();
  const idUsuario = sesion?.usuario.idUsuario ?? 0;
  const d = useDiseno();
  const [abierto, setAbierto] = useState<number | null>(null);
  const { datos, cargando, error } = useConsulta((token) => obtenerHistorialEquipo(token, idUsuario, idOs, idOsEquipo), `historial|${idOs}|${idOsEquipo}`);
  const h = datos?.datos;
  const equipo = h?.equipo;

  return (
    <Modal visible animationType="slide" onRequestClose={onCerrar}>
      <SafeAreaView style={estilos.area}>
        <View style={[estilos.cabecera, { paddingHorizontal: d.margen }]}>
          <Pressable onPress={onCerrar} hitSlop={12} accessibilityRole="button" accessibilityLabel="Cerrar el historial" testID="cerrar-historial">
            <Ionicons name="close" size={28} color={colores.titulo} />
          </Pressable>
          <Text style={estilos.titulo} accessibilityRole="header">
            Historial de informes
          </Text>
        </View>
        <ScrollView contentContainerStyle={[estilos.contenido, { paddingHorizontal: d.margen, maxWidth: d.anchoMaximo }]}>
          {cargando ? (
            <ActivityIndicator color={colores.primario} style={{ marginTop: 40 }} />
          ) : error || !h || !equipo ? (
            <Aviso tipo="error" mensaje={error ?? 'No se pudo cargar el historial.'} />
          ) : (
            <>
              <Text style={estilos.equipo}>{equipo.nombre}</Text>
              <Text style={estilos.linea}>
                {[equipo.marca, equipo.modelo].filter(Boolean).join(' ') || '—'} · NS: {equipo.numeroSerie ?? '—'} · COD TW: {equipo.codigoTw ?? '—'}
              </Text>
              {datos.sinConexion && (
                <View style={{ marginTop: 10 }}>
                  <Aviso mensaje={`Sin conexión: se muestra lo último consultado (${horaRespaldo(datos.guardadoEn)}).`} />
                </View>
              )}
              {h.informes.length === 0 ? (
                <View style={{ marginTop: 14 }}>
                  <Aviso mensaje="Este equipo todavía no tiene informes anteriores." />
                </View>
              ) : (
                h.informes.map((i) => <TarjetaInforme key={i.idInforme} i={i} abierto={abierto === i.idInforme} onAlternar={() => setAbierto((v) => (v === i.idInforme ? null : i.idInforme))} />)
              )}
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function TarjetaInforme({ i, abierto, onAlternar }: { i: InformeHistorial; abierto: boolean; onAlternar: () => void }) {
  const estado = ESTADOS[i.estado] ?? { texto: i.estado.toUpperCase(), fondo: colores.grisFondo, color: colores.grisTexto };
  return (
    <View style={estilos.tarjeta} testID={`historial-informe-${i.idInforme}`}>
      <Pressable onPress={onAlternar} accessibilityRole="button" accessibilityState={{ expanded: abierto }}>
        <View style={estilos.fila}>
          <Text style={estilos.numero}>
            {i.numero}
            {i.version > 1 ? ` · v${i.version}` : ''}
          </Text>
          <View style={[estilos.pill, { backgroundColor: estado.fondo }]}>
            <Text style={[estilos.pillTexto, { color: estado.color }]}>{estado.texto}</Text>
          </View>
        </View>
        <Text style={estilos.linea}>
          {fechaCorta(i.fecha) || 'Sin fecha'} · {i.numeroOs ?? 'Sin orden'}
          {i.deEstaOrden ? ' (esta orden)' : ''}
        </Text>
        <Text style={estilos.linea}>{[i.tipoServicio, i.tecnico].filter(Boolean).join(' · ') || '—'}</Text>
        <View style={estilos.verDetalle}>
          <Text style={estilos.verDetalleTexto}>{abierto ? 'Ocultar informe' : 'Ver informe'}</Text>
          <Ionicons name={abierto ? 'chevron-up' : 'chevron-down'} size={18} color={colores.primario} />
        </View>
      </Pressable>

      {abierto && (
        <View>
          <Dato titulo="Estado del equipo" texto={textoEstadoEquipo(i.estadoEquipo)} />
          <Dato titulo="Severidad" texto={textoSeveridad(i.severidad)} />
          <Dato titulo="Diagnóstico final" texto={i.diagnostico ?? 'Sin diagnóstico registrado.'} />
          <Dato
            titulo="Ensayos"
            texto={i.ensayos === 0 ? 'Sin ensayos registrados.' : `${i.ensayos} lecturas · ${i.ensayosNoConformes === 0 ? 'todas conformes o sin resultado' : `${i.ensayosNoConformes} fuera de tolerancia`}`}
          />
          <Dato titulo="Fallas" texto={i.fallas.length === 0 ? 'Sin fallas registradas.' : i.fallas.map((f) => `• ${f.titulo}${f.detalle ? `: ${f.detalle}` : ''}`).join('\n')} />
          <Dato titulo="Recomendaciones" texto={i.recomendaciones.length === 0 ? 'Sin recomendaciones.' : i.recomendaciones.map((r) => `• ${r}`).join('\n')} />
        </View>
      )}
    </View>
  );
}

function Dato({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <View style={estilos.dato}>
      <Text style={estilos.datoTitulo}>{titulo}</Text>
      <Text style={estilos.datoTexto}>{texto}</Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  area: { flex: 1, backgroundColor: colores.fondo },
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  titulo: { flex: 1, fontSize: 21, fontWeight: '700', color: colores.titulo },
  contenido: { paddingBottom: 28, width: '100%', alignSelf: 'center' },
  equipo: { fontSize: 18, fontWeight: '800', color: colores.titulo },
  linea: { fontSize: 14.5, color: colores.textoSecundario, marginTop: 4, lineHeight: 20 },
  tarjeta: { marginTop: 12, backgroundColor: colores.blanco, borderWidth: 1, borderColor: colores.bordeSuave, borderRadius: radios.tarjeta, padding: 14 },
  fila: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  numero: { fontSize: 17, fontWeight: '800', color: colores.titulo, flexShrink: 1 },
  pill: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  pillTexto: { fontSize: 11.5, fontWeight: '800', letterSpacing: 0.3 },
  verDetalle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10 },
  verDetalleTexto: { color: colores.primario, fontWeight: '700', fontSize: 16 },
  dato: { paddingTop: 10, marginTop: 10, borderTopWidth: 1, borderTopColor: colores.bordeSuave },
  datoTitulo: { fontSize: 13, fontWeight: '800', color: colores.textoSecundario, letterSpacing: 0.4 },
  datoTexto: { fontSize: 15, color: colores.titulo, marginTop: 4, lineHeight: 21 },
});
