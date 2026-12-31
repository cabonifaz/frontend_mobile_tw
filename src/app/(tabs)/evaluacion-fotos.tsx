import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { guardarFotoEvaluacionOEncolar } from '@/api/colaEvaluacionEquipo';
import type { FotoEvaluacion } from '@/api/evaluacionEquipo';
import { Aviso } from '@/componentes/Aviso';
import { CamaraApp } from '@/componentes/CamaraApp';
import { TituloSeccion } from '@/componentes/EtiquetaEstado';
import { MarcoEvaluacionEquipo } from '@/componentes/MarcoEvaluacionEquipo';
import { useTrabajoEvaluacion } from '@/hooks/useTrabajoEvaluacion';
import { colores, radios } from '@/tema/colores';
import { tituloEquipoEvaluacion } from '@/utilidades/evaluaciones';
import { posicionReciente } from '@/utilidades/posicionActual';

/**
 * M18 — Etapa «Registro fotográfico» de un equipo de la evaluación. Fotos con la cámara de la app (sin galería); NO existe la foto del informe a mano: el informe de la evaluación se
 * genera en la app. Las marcadas con (*) son obligatorias; además se pueden tomar fotos adicionales. Sin señal la foto se guarda en el teléfono («EN COLA») y se sube sola;
 * una foto en cola cuenta para la etapa en el teléfono, y el servidor la valida al recibirla.
 */
function PantallaEvaluacionFotosContenido() {
  const params = useLocalSearchParams<{ id?: string; equipo?: string }>();
  return <FotosDelEquipo key={`${params.id ?? ''}|${params.equipo ?? ''}`} idEvaluacion={Number(params.id)} idEquipo={Number(params.equipo)} />;
}

function FotosDelEquipo({ idEvaluacion, idEquipo }: { idEvaluacion: number; idEquipo: number }) {
  const w = useTrabajoEvaluacion(idEvaluacion, idEquipo);
  const [captura, setCaptura] = useState<FotoEvaluacion | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: 'error' | 'info'; texto: string } | null>(null);

  const t = w.trabajo;
  const fotos = t?.fotos?.evidencias ?? [];
  const enCola = (codigo: string) => (t?.fotosEnCola ?? []).filter((c) => c === codigo).length;

  async function alTomar(uri: string) {
    const f = captura;
    setCaptura(null);
    if (!f || !w.sesion || !w.datosCola) return;
    setSubiendo(true);
    setMensaje(null);
    try {
      const r = await guardarFotoEvaluacionOEncolar(w.sesion.token, w.datosCola, { codigo: f.codigo, nombre: f.nombre, archivoUri: uri, ubicacion: posicionReciente(10 * 60_000) });
      if (r.estado === 'en_telefono') setMensaje({ tipo: 'info', texto: r.mensaje });
      else if (r.rechazada) setMensaje({ tipo: 'error', texto: `La foto «${f.nombre}» fue rechazada: ${r.motivo ?? 'no se pudo validar'}. Vuelve a tomarla.` });
      else setMensaje({ tipo: 'info', texto: `Foto «${f.nombre}» guardada.` });
      void w.recargar();
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e instanceof Error ? e.message : 'No se pudo guardar la foto.' });
    } finally {
      setSubiendo(false);
    }
  }

  const adicional: FotoEvaluacion = { codigo: 'adicional', nombre: 'Foto adicional', descripcion: 'Extra opcional', obligatoria: false, estado: 'omitida', idEvidencia: null, capturadaEn: null };

  return (
    <MarcoEvaluacionEquipo titulo="Registro Fotográfico" subtitulo={t ? `${tituloEquipoEvaluacion(t.equipo)} · ${t.evaluacion.numeroEvaluacion}` : null} onRecargar={w.recargar} recargando={w.recargando}>
      {w.cargando ? (
        <ActivityIndicator color={colores.primario} style={{ marginTop: 40 }} />
      ) : w.error || !t ? (
        <Aviso tipo="error" mensaje={w.error ?? 'No se encontró el equipo.'} />
      ) : (
        <>
          <View style={estilos.info}>
            <Ionicons name="camera-outline" size={20} color={colores.primario} />
            <Text style={estilos.infoTexto}>Toma las fotos con la cámara de la app. Las marcadas con (*) son obligatorias. La foto del informe no se pide en la evaluación.</Text>
          </View>
          {!w.puedeRegistrar && (
            <View style={{ marginTop: 12 }}>
              <Aviso mensaje="Para tomar fotos la evaluación debe estar en ejecución y el equipo sin informe generado." />
            </View>
          )}
          {!!mensaje && (
            <View style={{ marginTop: 12 }} testID="mensaje-fotos-evaluacion">
              <Aviso tipo={mensaje.tipo} mensaje={mensaje.texto} />
            </View>
          )}
          {subiendo && <ActivityIndicator color={colores.primario} style={{ marginTop: 12 }} />}

          <TituloSeccion texto="FOTOS DEL EQUIPO" />
          <View style={estilos.lista}>
            {fotos.map((f, i) => {
              const cola = enCola(f.codigo) > 0;
              const cubierta = ['aprobada', 'forzada', 'omitida'].includes(f.estado);
              return (
                <View key={f.codigo} style={[estilos.fila, i > 0 && estilos.separador]} testID={`foto-${f.codigo}`}>
                  <View style={{ flex: 1 }}>
                    <Text style={estilos.nombre}>
                      {f.nombre}
                      {f.obligatoria ? ' *' : ''}
                    </Text>
                    <Text style={estilos.descripcion}>{f.descripcion}</Text>
                    <Text style={[estilos.estado, cola && { color: colores.amarilloTexto }, cubierta && !cola && { color: colores.verdeEtiquetaTexto }, f.estado === 'rechazada' && !cola && { color: colores.error }]}>
                      {cola ? 'EN COLA · se sube sola con señal' : cubierta ? 'Validada' : f.estado === 'rechazada' ? `Rechazada${f.motivoRechazo ? `: ${f.motivoRechazo}` : ''}` : 'Pendiente'}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => setCaptura(f)}
                    disabled={!w.puedeRegistrar || subiendo}
                    style={[estilos.boton, (!w.puedeRegistrar || subiendo) && { opacity: 0.45 }]}
                    accessibilityRole="button"
                    accessibilityLabel={`${cubierta || cola ? 'Repetir' : 'Tomar'} foto ${f.nombre}`}
                    testID={`tomar-${f.codigo}`}
                  >
                    <Ionicons name="camera" size={18} color={colores.blanco} />
                    <Text style={estilos.botonTexto}>{cubierta || cola ? 'Repetir' : 'Tomar'}</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>

          <TituloSeccion texto="ADICIONALES" />
          <View style={estilos.lista}>
            <View style={estilos.fila}>
              <View style={{ flex: 1 }}>
                <Text style={estilos.nombre}>Foto adicional</Text>
                <Text style={estilos.descripcion}>
                  {t.fotos?.adicionales ?? 0} subida{(t.fotos?.adicionales ?? 0) === 1 ? '' : 's'}
                  {enCola('adicional') > 0 ? ` · ${enCola('adicional')} en cola` : ''}
                </Text>
              </View>
              <Pressable
                onPress={() => setCaptura(adicional)}
                disabled={!w.puedeRegistrar || subiendo}
                style={[estilos.boton, (!w.puedeRegistrar || subiendo) && { opacity: 0.45 }]}
                accessibilityRole="button"
                accessibilityLabel="Tomar foto adicional"
                testID="tomar-adicional"
              >
                <Ionicons name="add" size={18} color={colores.blanco} />
                <Text style={estilos.botonTexto}>Agregar</Text>
              </Pressable>
            </View>
          </View>
        </>
      )}
      <CamaraApp visible={!!captura} modo="foto" onCerrar={() => setCaptura(null)} onFoto={(uri) => void alTomar(uri)} />
    </MarcoEvaluacionEquipo>
  );
}

const estilos = StyleSheet.create({
  info: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: colores.primarioSuave, borderRadius: radios.tarjeta, padding: 14 },
  infoTexto: { flex: 1, color: colores.titulo, fontSize: 14 },
  lista: { backgroundColor: colores.tarjeta, borderRadius: radios.tarjeta, borderWidth: 1, borderColor: colores.bordeSuave, paddingHorizontal: 14 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  separador: { borderTopWidth: 1, borderTopColor: '#EEF2F7' },
  nombre: { fontSize: 15.5, fontWeight: '700', color: colores.texto },
  descripcion: { fontSize: 13, color: colores.textoSecundario, marginTop: 2 },
  estado: { fontSize: 12.5, fontWeight: '700', color: colores.textoTenue, marginTop: 4 },
  boton: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colores.primario, borderRadius: radios.campo, paddingHorizontal: 14, paddingVertical: 10 },
  botonTexto: { color: colores.blanco, fontWeight: '700', fontSize: 14 },
});

/**
 * Las pantallas de (tabs) quedan montadas: al abrir otro equipo de la misma evaluación el componente se reutiliza con otros parámetros. La `key` por evaluación y
 * equipo lo remonta y descarta lo que el técnico tenía a medio editar del equipo anterior (cada equipo se evalúa por separado).
 */
export default function PantallaEvaluacionFotos() {
  const params = useLocalSearchParams<{ id?: string; equipo?: string }>();
  return <PantallaEvaluacionFotosContenido key={`${params.id ?? ''}|${params.equipo ?? ''}`} />;
}
