import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ErrorApi } from '@/api/cliente';
import { cerrarEquipoEvaluacionProvisional, sincronizarEvaluacionEquipo } from '@/api/colaEvaluacionEquipo';
import { abrirInformeEvaluacion, finalizarEquipoEvaluacion, guardarCopiaPdfEvaluacion } from '@/api/evaluacionEquipo';
import { Aviso } from '@/componentes/Aviso';
import { Boton } from '@/componentes/Boton';
import { MarcoEvaluacionEquipo } from '@/componentes/MarcoEvaluacionEquipo';
import { TituloSeccion } from '@/componentes/EtiquetaEstado';
import { useTrabajoEvaluacion } from '@/hooks/useTrabajoEvaluacion';
import { colores, radios } from '@/tema/colores';
import { confirmar } from '@/utilidades/dialogos';
import { tituloEquipoEvaluacion } from '@/utilidades/evaluaciones';
import { equipoListoParaCerrar, etapasConformes, rutaDeEtapaEvaluacion, textoEstadoEtapaEvaluacion, type EtapaVista } from '@/utilidades/evaluacionEquipo';

/**
 * M18 — Trabajo de un equipo de la evaluación (Informe de Evaluación por equipo). Se abre desde el detalle de la evaluación en ejecución.
 *  - 4 etapas: Variables ambientales, Registro fotográfico (sin la foto del informe), Ensayos y Calibración (bloqueada hasta guardar las variables) y Cabecera del informe.
 *  - «Finalizar equipo» genera el Informe de Evaluación del equipo: con señal el servidor valida las 4 etapas (Hard Stop); sin señal, si el teléfono tiene las 4 conformes, queda
 *    un CIERRE PROVISIONAL que se envía solo al volver la señal.
 *  - Todo lo que se guarda sin señal queda «en el teléfono» y se envía solo (api/colaEvaluacionEquipo.ts).
 */
function PantallaEvaluacionEquipoContenido() {
  const params = useLocalSearchParams<{ id?: string; equipo?: string }>();
  const idEvaluacion = Number(params.id);
  const idEquipo = Number(params.equipo);
  const w = useTrabajoEvaluacion(idEvaluacion, idEquipo);
  const [mensaje, setMensaje] = useState<{ tipo: 'error' | 'info'; texto: string } | null>(null);
  const [finalizando, setFinalizando] = useState(false);

  // Al volver de una etapa se relee (el servidor pudo cambiar su estado)
  const primeraVez = useRef(true);
  const { recargar } = w;
  useFocusEffect(
    useCallback(() => {
      if (primeraVez.current) primeraVez.current = false;
      else void recargar();
    }, [recargar]),
  );

  const t = w.trabajo;
  const conformes = t ? etapasConformes(t.etapas) : 0;
  const total = t?.etapas.length ?? 4;

  function abrir(e: EtapaVista) {
    setMensaje(null);
    if (e.estado === 'bloqueado') return setMensaje({ tipo: 'info', texto: `${e.nombre}: ${e.detalle ?? 'etapa bloqueada.'}` });
    const ruta = rutaDeEtapaEvaluacion(e.codigo);
    // Las rutas nuevas entran al tipado de Expo Router cuando arranca el servidor de desarrollo
    if (ruta) router.push(`${ruta}?id=${idEvaluacion}&equipo=${idEquipo}` as Href);
  }

  const [abriendoPdf, setAbriendoPdf] = useState(false);
  async function verPdf() {
    if (!w.sesion) return;
    setMensaje(null);
    setAbriendoPdf(true);
    try {
      await abrirInformeEvaluacion(w.sesion.token, idEvaluacion, idEquipo);
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e instanceof Error ? e.message : 'No se pudo abrir el informe.' });
    } finally {
      setAbriendoPdf(false);
    }
  }

  async function finalizar() {
    if (!t || !w.datosCola || !w.sesion) return;
    setMensaje(null);
    if (!equipoListoParaCerrar(t)) {
      const faltan = t.etapas.filter((e) => e.estado !== 'conforme').map((e) => e.nombre);
      return setMensaje({ tipo: 'error', texto: `No es posible finalizar el equipo. Pendientes: ${faltan.join(', ')}.` });
    }
    const acepta = await confirmar('Finalizar equipo', `Se generará el Informe de Evaluación de ${tituloEquipoEvaluacion(t.equipo)}. Después ya no podrás editar sus etapas.`, 'Finalizar', false);
    if (!acepta) return;
    setFinalizando(true);
    try {
      // Con señal, primero se envía lo guardado en el teléfono (el servidor valida las etapas con lo que tiene)
      if (w.pendientes.length > 0) await sincronizarEvaluacionEquipo(w.sesion.token, w.idUsuario).catch(() => undefined);
      const r = await finalizarEquipoEvaluacion(w.sesion.token, idEvaluacion, idEquipo);
      setMensaje({ tipo: 'info', texto: `Informe de Evaluación generado${r.numero ? ` · ${r.numero}` : ''}.` });
      void guardarCopiaPdfEvaluacion(w.sesion.token, idEvaluacion, idEquipo); // copia del PDF para verlo sin señal
      void w.recargar();
    } catch (e) {
      if (e instanceof ErrorApi && e.estadoHttp === 0) {
        try {
          const r = await cerrarEquipoEvaluacionProvisional(w.datosCola);
          setMensaje({ tipo: 'info', texto: r.estado === 'en_telefono' ? r.mensaje : '' });
        } catch (e2) {
          setMensaje({ tipo: 'error', texto: e2 instanceof Error ? e2.message : 'No se pudo guardar el cierre en el teléfono.' });
        }
      } else {
        setMensaje({ tipo: 'error', texto: e instanceof Error ? e.message : 'No se pudo finalizar el equipo.' });
        void w.recargar();
      }
    } finally {
      setFinalizando(false);
    }
  }

  return (
    <MarcoEvaluacionEquipo titulo="Equipo a evaluar" subtitulo={t ? `${t.evaluacion.numeroEvaluacion} · ${tituloEquipoEvaluacion(t.equipo)}` : null} onRecargar={w.recargar} recargando={w.recargando}>
      {w.cargando ? (
        <ActivityIndicator color={colores.primario} style={{ marginTop: 40 }} />
      ) : w.error || !t ? (
        <Aviso tipo="error" mensaje={w.error ?? 'No se encontró el equipo de la evaluación.'} />
      ) : (
        <>
          {w.sinConexion && <Aviso mensaje="Sin conexión · se muestra lo último descargado." />}
          {!!(t.equipo.marca || t.equipo.modelo || t.equipo.numSerie) && (
            <Text style={estilos.detalleEquipo}>{[t.equipo.marca, t.equipo.modelo, t.equipo.numSerie ? `S/N ${t.equipo.numSerie}` : null].filter(Boolean).join(' · ')}</Text>
          )}

          {t.informe?.generado ? (
            <View style={estilos.generado} testID="informe-generado">
              <Ionicons name="checkmark-circle" size={22} color={colores.verdeEtiquetaTexto} />
              <Text style={estilos.generadoTexto}>Informe de Evaluación generado{t.informe.numero ? ` · ${t.informe.numero}` : ''}</Text>
            </View>
          ) : null}
          {t.informe?.generado ? (
            <View style={{ marginBottom: 12 }}>
              <Boton titulo="Ver informe PDF" cargando={abriendoPdf} onPress={() => void verPdf()} />
            </View>
          ) : t.cierreProvisional ? (
            <View style={{ marginBottom: 12 }}>
              <Aviso mensaje="Cierre provisional guardado en el teléfono. El Informe de Evaluación se genera solo cuando vuelva la señal." />
              <View style={{ height: 8 }} />
              <Boton titulo="El informe se generará al volver la señal" variante="secundario" deshabilitado onPress={() => undefined} />
            </View>
          ) : !w.puedeRegistrar ? (
            <View style={{ marginBottom: 12 }}>
              <Aviso mensaje="Para trabajar el equipo la evaluación debe estar en ejecución. Inícialo desde el detalle de la evaluación." />
            </View>
          ) : null}

          <View style={estilos.avanceFila}>
            <Text style={estilos.avanceTexto}>
              {conformes} de {total} etapas conformes
            </Text>
          </View>
          <View style={estilos.barra}>
            <View style={[estilos.barraLlena, { width: `${total ? Math.round((conformes / total) * 100) : 0}%` }]} />
          </View>

          <TituloSeccion texto="ETAPAS" />
          <View style={estilos.lista}>
            {t.etapas.map((e, i) => (
              <Pressable
                key={e.codigo}
                onPress={() => abrir(e)}
                style={({ pressed }) => [estilos.etapa, i > 0 && estilos.separador, pressed && { opacity: 0.8 }]}
                accessibilityRole="button"
                accessibilityLabel={`${e.nombre}: ${textoEstadoEtapaEvaluacion(e)}`}
                testID={`etapa-${e.codigo}`}
              >
                <View style={[estilos.numero, e.estado === 'conforme' && { backgroundColor: colores.verdeEtiquetaFondo }, e.estado === 'bloqueado' && { backgroundColor: colores.grisFondo }]}>
                  {e.estado === 'conforme' ? (
                    <Ionicons name="checkmark" size={18} color={colores.verdeEtiquetaTexto} />
                  ) : e.estado === 'bloqueado' ? (
                    <Ionicons name="lock-closed-outline" size={16} color={colores.grisTexto} />
                  ) : (
                    <Text style={estilos.numeroTexto}>{i + 1}</Text>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={estilos.etapaNombre}>{e.nombre}</Text>
                  <Text style={[estilos.etapaEstado, e.enTelefono && { color: colores.amarilloTexto }]}>{textoEstadoEtapaEvaluacion(e)}</Text>
                  {!!e.detalle && e.estado !== 'conforme' && <Text style={estilos.etapaDetalle}>{e.detalle}</Text>}
                </View>
                <Ionicons name="chevron-forward" size={20} color={colores.textoTenue} />
              </Pressable>
            ))}
          </View>

          {!!mensaje?.texto && (
            <View style={{ marginTop: 14 }} testID="mensaje-equipo-evaluacion">
              <Aviso tipo={mensaje.tipo} mensaje={mensaje.texto} />
            </View>
          )}

          {w.puedeRegistrar && (
            <View style={{ marginTop: 18 }}>
              <Boton titulo="Finalizar equipo" cargando={finalizando} onPress={() => void finalizar()} />
              <Text style={estilos.ayuda}>Genera el Informe de Evaluación de este equipo. Sin señal queda como cierre provisional y se envía solo.</Text>
            </View>
          )}
        </>
      )}
    </MarcoEvaluacionEquipo>
  );
}

const estilos = StyleSheet.create({
  detalleEquipo: { fontSize: 13.5, color: colores.textoSecundario, marginBottom: 12 },
  generado: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colores.verdeEtiquetaFondo, borderRadius: radios.tarjeta, padding: 14, marginBottom: 12 },
  generadoTexto: { flex: 1, fontSize: 15, fontWeight: '700', color: colores.verdeEtiquetaTexto },
  avanceFila: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  avanceTexto: { fontSize: 14, fontWeight: '700', color: colores.titulo },
  barra: { height: 8, borderRadius: 4, backgroundColor: '#E5E9F0', overflow: 'hidden' },
  barraLlena: { height: 8, borderRadius: 4, backgroundColor: colores.primario },
  lista: { backgroundColor: colores.tarjeta, borderRadius: radios.tarjeta, borderWidth: 1, borderColor: colores.bordeSuave, paddingHorizontal: 14 },
  etapa: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  separador: { borderTopWidth: 1, borderTopColor: '#EEF2F7' },
  numero: { width: 32, height: 32, borderRadius: 16, backgroundColor: colores.primarioSuave, alignItems: 'center', justifyContent: 'center' },
  numeroTexto: { fontSize: 14, fontWeight: '800', color: colores.primarioOscuro },
  etapaNombre: { fontSize: 16, fontWeight: '700', color: colores.texto },
  etapaEstado: { fontSize: 13, color: colores.textoSecundario, marginTop: 2 },
  etapaDetalle: { fontSize: 12.5, color: colores.textoTenue, marginTop: 2 },
  ayuda: { fontSize: 13, color: colores.textoSecundario, marginTop: 8, textAlign: 'center' },
});

/**
 * Las pantallas de (tabs) quedan montadas: al abrir otro equipo de la misma evaluación el componente se reutiliza con otros parámetros. La `key` por evaluación y
 * equipo lo remonta y descarta lo que el técnico tenía a medio editar del equipo anterior (cada equipo se evalúa por separado).
 */
export default function PantallaEvaluacionEquipo() {
  const params = useLocalSearchParams<{ id?: string; equipo?: string }>();
  return <PantallaEvaluacionEquipoContenido key={`${params.id ?? ''}|${params.equipo ?? ''}`} />;
}
