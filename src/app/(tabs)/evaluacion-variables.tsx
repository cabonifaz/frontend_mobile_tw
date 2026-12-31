import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { guardarVariablesEvaluacionOEncolar } from '@/api/colaEvaluacionEquipo';
import { Aviso } from '@/componentes/Aviso';
import { Boton } from '@/componentes/Boton';
import { CampoEvaluacion } from '@/componentes/CampoEvaluacion';
import { MarcoEvaluacionEquipo } from '@/componentes/MarcoEvaluacionEquipo';
import { useTrabajoEvaluacion } from '@/hooks/useTrabajoEvaluacion';
import { colores, radios } from '@/tema/colores';
import { tituloEquipoEvaluacion } from '@/utilidades/evaluaciones';
import { pendienteDeTipo } from '@/utilidades/evaluacionEquipo';
import { fechaCorta, horaDe } from '@/utilidades/formato';
import { MAX_PROCEDENCIA, PROCEDENCIA_POR_DEFECTO, leerNumero, textoNumero, validarVariables } from '@/utilidades/trabajo';

/**
 * M18 — Etapa «Variables ambientales» de un equipo de la evaluación. Temperatura (°C) y humedad (%) obligatorias; procedencia con «N.I» por defecto. La fecha y la hora las toma
 * la app. Sin señal se guardan en el teléfono con la hora en que se tomaron y se envían solas (api/colaEvaluacionEquipo.ts). Ensayos y Calibración se habilita al guardarlas.
 */
function PantallaEvaluacionVariablesContenido() {
  const params = useLocalSearchParams<{ id?: string; equipo?: string }>();
  // La pantalla queda montada en la barra: una instancia por equipo para que lo escrito de un equipo no aparezca en otro
  return <VariablesDelEquipo key={`${params.id ?? ''}|${params.equipo ?? ''}`} idEvaluacion={Number(params.id)} idEquipo={Number(params.equipo)} />;
}

function VariablesDelEquipo({ idEvaluacion, idEquipo }: { idEvaluacion: number; idEquipo: number }) {
  const w = useTrabajoEvaluacion(idEvaluacion, idEquipo);
  const [editTemperatura, setTemperatura] = useState<string | null>(null);
  const [editHumedad, setHumedad] = useState<string | null>(null);
  const [editProcedencia, setProcedencia] = useState<string | null>(null);
  const [intento, setIntento] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: 'error' | 'info'; texto: string } | null>(null);

  const t = w.trabajo;
  const registradas = t?.variables ?? null;
  const temperatura = editTemperatura ?? (registradas ? textoNumero(registradas.temperatura) : '');
  const humedad = editHumedad ?? (registradas ? textoNumero(registradas.humedad) : '');
  const procedencia = editProcedencia ?? registradas?.procedencia ?? PROCEDENCIA_POR_DEFECTO;
  const enTelefono = pendienteDeTipo(w.pendientes, 'variables') !== null;
  const errores = useMemo(() => validarVariables(temperatura, humedad, procedencia), [temperatura, humedad, procedencia]);
  // Fecha y hora que muestra la tarjeta: se refrescan mientras la pantalla está abierta
  const [reloj, setReloj] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setReloj(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  const ahora = new Date(reloj.getTime() - 5 * 3_600_000).toISOString().slice(0, 19);

  async function guardar() {
    setIntento(true);
    setMensaje(null);
    if (!w.sesion || !w.datosCola || !w.puedeRegistrar) return;
    const temp = leerNumero(temperatura);
    const hum = leerNumero(humedad);
    if (Object.keys(errores).length > 0 || temp === null || hum === null) return;
    setGuardando(true);
    try {
      await guardarVariablesEvaluacionOEncolar(w.sesion.token, w.datosCola, { temperatura: temp, humedad: hum, procedencia: procedencia.trim() || PROCEDENCIA_POR_DEFECTO });
      router.back();
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e instanceof Error ? e.message : 'No se pudieron guardar las variables ambientales.' });
    } finally {
      setGuardando(false);
    }
  }

  const err = (k: keyof typeof errores) => (intento ? errores[k] : undefined);

  return (
    <MarcoEvaluacionEquipo titulo="Variables Ambientales" subtitulo={t ? `${tituloEquipoEvaluacion(t.equipo)} · ${t.evaluacion.numeroEvaluacion}` : null}>
      {w.cargando ? (
        <ActivityIndicator color={colores.primario} style={{ marginTop: 40 }} />
      ) : w.error || !t ? (
        <Aviso tipo="error" mensaje={w.error ?? 'No se encontró el equipo.'} />
      ) : (
        <>
          <View style={estilos.info}>
            <Ionicons name="information-circle-outline" size={20} color={colores.primario} />
            <Text style={estilos.infoTexto}>Los campos marcados con (*) son obligatorios para habilitar Ensayos y Calibración.</Text>
          </View>
          {!w.puedeRegistrar && (
            <View style={{ marginTop: 12 }}>
              <Aviso mensaje="Para registrar las variables la evaluación debe estar en ejecución y el equipo sin informe generado." />
            </View>
          )}
          {enTelefono && (
            <View style={{ marginTop: 12 }} testID="variables-en-telefono">
              <Aviso mensaje="Guardado en el teléfono · por enviar. Se envía solo cuando vuelva la señal." />
            </View>
          )}

          <CampoEvaluacion etiqueta="Temperatura *" valor={temperatura} onCambio={setTemperatura} unidad="°C" keyboardType="numbers-and-punctuation" error={err('temperatura')} editable={w.puedeRegistrar} testID="evaluacion-temperatura" />
          <CampoEvaluacion etiqueta="Humedad relativa *" valor={humedad} onCambio={setHumedad} unidad="%" keyboardType="decimal-pad" error={err('humedad')} editable={w.puedeRegistrar} testID="evaluacion-humedad" />
          <CampoEvaluacion etiqueta="Procedencia" valor={procedencia} onCambio={(x) => setProcedencia(x.slice(0, MAX_PROCEDENCIA))} error={err('procedencia')} editable={w.puedeRegistrar} testID="evaluacion-procedencia" />
          <Text style={estilos.ayuda}>Por defecto «{PROCEDENCIA_POR_DEFECTO}» (no indicado).</Text>

          <Text style={estilos.seccion}>METADATOS AUTOMÁTICOS</Text>
          <View style={estilos.meta}>
            <View style={estilos.metaCaja}>
              <Text style={estilos.metaK}>Fecha</Text>
              <Text style={estilos.metaV}>{fechaCorta(ahora)}</Text>
            </View>
            <View style={estilos.metaCaja}>
              <Text style={estilos.metaK}>Hora</Text>
              <Text style={estilos.metaV}>{horaDe(ahora)}</Text>
            </View>
          </View>

          {!!mensaje && (
            <View style={{ marginTop: 12 }}>
              <Aviso tipo={mensaje.tipo} mensaje={mensaje.texto} />
            </View>
          )}
          <View style={{ marginTop: 18, gap: 12 }}>
            <Boton titulo="Guardar" onPress={() => void guardar()} cargando={guardando} deshabilitado={!w.puedeRegistrar} />
            <Boton titulo="Cancelar" variante="secundario" onPress={() => router.back()} />
          </View>
        </>
      )}
    </MarcoEvaluacionEquipo>
  );
}

const estilos = StyleSheet.create({
  info: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: colores.primarioSuave, borderRadius: radios.tarjeta, padding: 14 },
  infoTexto: { flex: 1, color: colores.titulo, fontSize: 14.5 },
  ayuda: { color: colores.textoSecundario, fontSize: 13.5, marginTop: 8 },
  seccion: { marginTop: 22, fontSize: 12.5, fontWeight: '700', letterSpacing: 1.4, color: colores.textoSecundario },
  meta: { flexDirection: 'row', gap: 10, marginTop: 10 },
  metaCaja: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: colores.bordeSuave, borderRadius: radios.tarjeta, backgroundColor: colores.blanco, paddingHorizontal: 14, paddingVertical: 14 },
  metaK: { color: colores.textoSecundario, fontSize: 14 },
  metaV: { color: colores.titulo, fontSize: 18, fontWeight: '800' },
});

/**
 * Las pantallas de (tabs) quedan montadas: al abrir otro equipo de la misma evaluación el componente se reutiliza con otros parámetros. La `key` por evaluación y
 * equipo lo remonta y descarta lo que el técnico tenía a medio editar del equipo anterior (cada equipo se evalúa por separado).
 */
export default function PantallaEvaluacionVariables() {
  const params = useLocalSearchParams<{ id?: string; equipo?: string }>();
  return <PantallaEvaluacionVariablesContenido key={`${params.id ?? ''}|${params.equipo ?? ''}`} />;
}
