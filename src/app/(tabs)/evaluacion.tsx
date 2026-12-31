import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { nombreDeCodigo, obtenerCatalogo } from '@/api/catalogos';
import { ErrorApi, fechaDesdeApi } from '@/api/cliente';
import { accionEvaluacionOEncolar } from '@/api/colaEvaluaciones';
import { sincronizarCierresEvaluacion, sincronizarEvaluacionEquipo } from '@/api/colaEvaluacionEquipo';
import { MAX_OBSERVACION_EVALUACION, obtenerEvaluaciones, type AccionEvaluacion } from '@/api/evaluaciones';
import { Aviso } from '@/componentes/Aviso';
import { Boton } from '@/componentes/Boton';
import { EncabezadoApp } from '@/componentes/EncabezadoApp';
import { TituloSeccion } from '@/componentes/EtiquetaEstado';
import { useAccionesEvaluaciones } from '@/hooks/useAccionesEvaluaciones';
import { useEvaluacionEquipoPendiente } from '@/hooks/useEvaluacionEquipoPendiente';
import { useConsulta } from '@/hooks/useConsulta';
import { useDiseno } from '@/hooks/useDiseno';
import { useSesion } from '@/sesion/SesionContext';
import { colores, radios } from '@/tema/colores';
import { confirmar } from '@/utilidades/dialogos';
import { ETIQUETA_ESTADO_EVALUACION, aplicarAccionesPendientes, textoRecojoEquipos, tituloEquipoEvaluacion } from '@/utilidades/evaluaciones';
import { equiposConInforme } from '@/utilidades/evaluacionEquipo';
import { abrirInformeEvaluacion } from '@/api/evaluacionEquipo';
import { fechaHora, horaDe } from '@/utilidades/formato';

/**
 * M18 — Detalle de una evaluación de Servicio Técnico (se abre desde Servicios Programados).
 *  - Datos de la ficha (cliente, RQ, sede, fecha, modalidad, responsable y apoyo), equipos a evaluar y observaciones internas.
 *  - «Iniciar evaluación» (programada → en ejecución) y «Finalizar evaluación» (en ejecución → finalizada, con una observación opcional y confirmación).
 *  - Sin señal funciona igual: la acción se guarda en el teléfono con la hora en que se tocó el botón y se envía sola al volver la señal (api/colaEvaluaciones.ts);
 *    mientras tanto la evaluación se ve ya en su estado nuevo con la marca «POR ENVIAR».
 *  - Con la evaluación en ejecución cada equipo abre su trabajo (`evaluacion-equipo`: variables, fotos, ensayos y cabecera) y genera su propio Informe de Evaluación. «Finalizar evaluación»
 *    se bloquea mientras algún equipo no tenga su informe (o su cierre provisional guardado en el teléfono): el servidor también lo valida.
 */
export default function PantallaEvaluacion() {
  const { sesion } = useSesion();
  const usuario = sesion?.usuario;
  const d = useDiseno();
  const params = useLocalSearchParams<{ id?: string }>();
  const idEvaluacion = Number(params.id);
  const idValido = Number.isInteger(idEvaluacion) && idEvaluacion > 0;

  const { datos, cargando, recargando, error, recargar } = useConsulta(async (token) => {
    const [lista, cargos] = await Promise.all([
      obtenerEvaluaciones(token, usuario?.idUsuario ?? 0),
      obtenerCatalogo(token, 'CARGO_USUARIO').catch(() => undefined), // el cargo del encabezado no debe impedir ver la evaluación
    ]);
    return { lista, cargos };
  }, String(idEvaluacion));
  const cargo = nombreDeCodigo(datos?.cargos, usuario?.cargo) ?? usuario?.cargo ?? 'Técnico de Campo';

  // Al volver a la pantalla se relee (otra persona pudo reprogramarla o anularla)
  const primeraVez = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (primeraVez.current) {
        primeraVez.current = false;
        return;
      }
      void recargar();
    }, [recargar]),
  );

  const pendientes = useAccionesEvaluaciones(usuario?.idUsuario);
  // Trabajo de los equipos guardado en el teléfono (cierres provisionales incluidos); al terminar un envío se vuelve a leer la lista
  const trabajoEquipos = useEvaluacionEquipoPendiente(usuario?.idUsuario ?? 0, idEvaluacion);
  const enviadasEquipos = trabajoEquipos.enviadas;
  useEffect(() => {
    if (enviadasEquipos > 0) void recargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enviadasEquipos]);
  const evaluacion = useMemo(() => {
    const base = datos?.lista.find((e) => e.idEvaluacion === idEvaluacion);
    return base ? aplicarAccionesPendientes([base], pendientes.filter((p) => p.idEvaluacion === idEvaluacion))[0] : null;
  }, [datos, pendientes, idEvaluacion]);

  const informesCompletos = !!evaluacion && evaluacion.equipos.length > 0 && equiposConInforme(evaluacion.equipos, trabajoEquipos.pendientes) === evaluacion.equipos.length;
  const [ocupado, setOcupado] = useState(false);
  const [observacion, setObservacion] = useState('');
  const [mensaje, setMensaje] = useState<{ tipo: 'info' | 'error'; texto: string } | null>(null);

  async function verInforme(idEquipo: number) {
    if (!sesion) return;
    setMensaje(null);
    try {
      await abrirInformeEvaluacion(sesion.token, idEvaluacion, idEquipo);
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e instanceof Error ? e.message : 'No se pudo abrir el informe.' });
    }
  }

  async function ejecutar(accion: AccionEvaluacion) {
    if (!evaluacion || !sesion || !usuario) return;
    if (accion === 'finalizar') {
      if (!informesCompletos) {
        return setMensaje({ tipo: 'error', texto: 'Falta el Informe de Evaluación de algún equipo. Finaliza cada equipo antes de finalizar la evaluación.' });
      }
      const acepta = await confirmar('Finalizar evaluación', `¿Confirmas que terminaste la evaluación ${evaluacion.numeroEvaluacion}?`, 'Finalizar', false);
      if (!acepta) return;
    }
    setOcupado(true);
    setMensaje(null);
    try {
      // Con señal, primero se envía el trabajo de los equipos y sus cierres: el servidor exige el informe de cada equipo para finalizar
      if (accion === 'finalizar' && trabajoEquipos.pendientes.length > 0) {
        await sincronizarEvaluacionEquipo(sesion.token, usuario.idUsuario).catch(() => undefined);
        await sincronizarCierresEvaluacion(sesion.token, usuario.idUsuario).catch(() => undefined);
      }
      const r = await accionEvaluacionOEncolar(
        sesion.token,
        { idUsuario: usuario.idUsuario, idEvaluacion: evaluacion.idEvaluacion, numeroEvaluacion: evaluacion.numeroEvaluacion },
        evaluacion.estado,
        accion,
        observacion,
      );
      if (accion === 'finalizar') setObservacion('');
      if (r.estado === 'en_cola') {
        setMensaje({
          tipo: 'info',
          texto: r.conConexion
            ? 'No se pudo enviar ahora: quedó guardada en tu teléfono y se reintenta sola.'
            : 'Sin conexión · se guardó en el teléfono y se envía sola al volver la señal.',
        });
      } else {
        setMensaje({ tipo: 'info', texto: accion === 'iniciar' ? 'Evaluación iniciada.' : 'Evaluación finalizada.' });
        void recargar();
      }
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e instanceof ErrorApi ? e.message : 'No se pudo completar la acción. Inténtalo de nuevo.' });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <SafeAreaView style={estilos.area} edges={['top']}>
      <EncabezadoApp nombre={usuario?.nombre ?? ''} apellido={usuario?.apellido} subtitulo={`${usuario?.nombre ?? ''} · ${cargo}`} />
      <ScrollView
        contentContainerStyle={[estilos.contenido, { paddingHorizontal: d.margen, maxWidth: d.anchoMaximo }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={recargando} onRefresh={recargar} colors={[colores.primario]} />}
      >
        <View style={estilos.tituloFila}>
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Volver a Servicios Programados">
            <Ionicons name="arrow-back" size={24} color={colores.titulo} />
          </Pressable>
          <Text style={estilos.titulo} accessibilityRole="header">
            {evaluacion ? `Evaluación ${evaluacion.numeroEvaluacion}` : 'Evaluación'}
          </Text>
        </View>

        {cargando ? (
          <ActivityIndicator color={colores.primario} style={{ marginTop: 32 }} />
        ) : error || !idValido ? (
          <Aviso tipo="error" mensaje={error ?? 'Evaluación no válida.'} />
        ) : !evaluacion ? (
          <View style={estilos.vacio}>
            <Ionicons name="checkmark-done-circle-outline" size={44} color={colores.textoTenue} />
            <Text style={estilos.vacioTitulo}>Esta evaluación ya no está en tu lista</Text>
            <Text style={estilos.vacioTexto}>Pudo finalizarse, reprogramarse a otro técnico o anularse. Desliza hacia abajo para actualizar.</Text>
            <View style={{ height: 16 }} />
            <Boton titulo="Volver a Servicios Programados" variante="secundario" onPress={() => router.back()} />
          </View>
        ) : (
          <>
            <View style={estilos.estadoFila}>
              <View style={estilos.etiquetaTipo}>
                <Ionicons name="clipboard-outline" size={14} color={MORADO} />
                <Text style={estilos.etiquetaTipoTexto}>EVALUACIÓN</Text>
              </View>
              <Text style={estilos.estado}>{ETIQUETA_ESTADO_EVALUACION[evaluacion.estado]}</Text>
              {evaluacion.porEnviar && (
                <View style={estilos.porEnviar}>
                  <Ionicons name="cloud-upload-outline" size={13} color={colores.amarilloTexto} />
                  <Text style={estilos.porEnviarTexto}>POR ENVIAR</Text>
                </View>
              )}
            </View>

            {!!mensaje && (
              <View style={{ marginBottom: 12 }}>
                <Aviso tipo={mensaje.tipo} mensaje={mensaje.texto} />
              </View>
            )}

            <View style={estilos.tarjeta}>
              <Text style={estilos.cliente}>{evaluacion.cliente ?? 'Cliente sin nombre'}</Text>
              <Fila rotulo="RQ" valor={evaluacion.numeroRq} />
              <Fila rotulo="SEDE" valor={evaluacion.sede} />
              <Fila rotulo="DIRECCIÓN" valor={evaluacion.direccion} />
              <Fila rotulo="FECHA" valor={fechaHora(evaluacion.fechaEvaluacion, null)} />
              <Fila rotulo="MODALIDAD" valor={textoRecojoEquipos(evaluacion.recojoEquipos)} />
              <Fila rotulo="TU ROL" valor={evaluacion.rol === 'responsable' ? 'Responsable' : 'Apoyo'} />
              <Fila rotulo="RESPONSABLE" valor={evaluacion.responsable} />
              <Fila rotulo="APOYO" valor={evaluacion.apoyo} />
              {!!evaluacion.iniciadaEn && <Fila rotulo="INICIADA" valor={`${horaDe(evaluacion.iniciadaEn)} (${fechaDesdeApi(evaluacion.iniciadaEn).toLocaleDateString('es-PE')})`} />}
            </View>

            <TituloSeccion texto={`EQUIPOS A EVALUAR (${evaluacion.equipos.length})`} />
            {evaluacion.equipos.length === 0 ? (
              <Text style={estilos.sinEquipos}>La ficha no tiene equipos registrados.</Text>
            ) : (
              <View style={estilos.tarjeta}>
                {evaluacion.equipos.map((eq, i) => {
                  const cierre = trabajoEquipos.pendientes.some((p) => p.idEquipo === eq.idEquipo && p.tipo === 'cierre');
                  const enTelefono = trabajoEquipos.pendientes.some((p) => p.idEquipo === eq.idEquipo && p.tipo !== 'cierre');
                  const abre = evaluacion.estado === 'en_ejecucion';
                  return (
                    <Pressable
                      key={eq.idEquipo}
                      onPress={() => abre && router.push(`/evaluacion-equipo?id=${evaluacion.idEvaluacion}&equipo=${eq.idEquipo}` as Href)}
                      disabled={!abre}
                      style={[estilos.equipo, i > 0 && estilos.separador]}
                      accessibilityRole={abre ? 'button' : undefined}
                      accessibilityLabel={`Equipo ${tituloEquipoEvaluacion(eq)}`}
                      testID={`equipo-evaluacion-${eq.idEquipo}`}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={{ flex: 1 }}>
                          <Text style={estilos.equipoTitulo}>{tituloEquipoEvaluacion(eq)}</Text>
                          {!!(eq.marca || eq.modelo || eq.numSerie) && (
                            <Text style={estilos.equipoDetalle}>
                              {[eq.marca, eq.modelo, eq.numSerie ? `S/N ${eq.numSerie}` : null].filter(Boolean).join(' · ')}
                            </Text>
                          )}
                          {!!eq.codigoCliente && !!eq.codigoTw && <Text style={estilos.equipoDetalle}>Código del cliente: {eq.codigoCliente}</Text>}
                          {abre && (
                            <Text style={[estilos.equipoAvance, (eq.informeGenerado || cierre) && { color: colores.verdeEtiquetaTexto }, enTelefono && !cierre && !eq.informeGenerado && { color: colores.amarilloTexto }]}>
                              {eq.informeGenerado
                                ? 'Informe de Evaluación generado'
                                : cierre
                                  ? 'Cierre guardado en el teléfono · informe por generar'
                                  : `${eq.etapasConformes ?? 0} de 4 etapas conformes${enTelefono ? ' · cambios por enviar' : ''}`}
                            </Text>
                          )}
                          {!!eq.informeGenerado && (
                            <Pressable
                              onPress={() => void verInforme(eq.idEquipo)}
                              hitSlop={8}
                              style={estilos.verInforme}
                              accessibilityRole="button"
                              accessibilityLabel={`Ver informe PDF ${eq.numeroInforme ?? ''}`}
                              testID={`ver-informe-${eq.idEquipo}`}
                            >
                              <Ionicons name="document-text-outline" size={16} color={colores.primarioOscuro} />
                              <Text style={estilos.verInformeTexto}>Ver informe PDF{eq.numeroInforme ? ` · ${eq.numeroInforme}` : ''}</Text>
                            </Pressable>
                          )}
                          {!eq.informeGenerado && cierre && <Text style={estilos.equipoDetalle}>El informe se generará al volver la señal</Text>}
                        </View>
                        {abre && <Ionicons name="chevron-forward" size={20} color={colores.textoTenue} />}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}

            {!!evaluacion.observaciones?.trim() && (
              <>
                <TituloSeccion texto="OBSERVACIONES" />
                <View style={estilos.tarjeta}>
                  <Text style={estilos.observaciones}>{evaluacion.observaciones.trim()}</Text>
                </View>
              </>
            )}

            {evaluacion.estado === 'en_ejecucion' && (
              <>
                <TituloSeccion texto="AL TERMINAR" />
                <Text style={estilos.ayuda}>Puedes dejar una observación de lo evaluado (opcional).</Text>
                <TextInput
                  value={observacion}
                  onChangeText={setObservacion}
                  placeholder="Observación (opcional)"
                  placeholderTextColor={colores.placeholder}
                  style={estilos.campo}
                  multiline
                  maxLength={MAX_OBSERVACION_EVALUACION}
                  textAlignVertical="top"
                  testID="observacion-evaluacion"
                />
                <Text style={estilos.contador}>
                  {observacion.length}/{MAX_OBSERVACION_EVALUACION}
                </Text>
              </>
            )}

            <View style={{ height: 18 }} />
            {evaluacion.estado === 'programada' && <Boton titulo="Iniciar evaluación" cargando={ocupado} onPress={() => void ejecutar('iniciar')} />}
            {evaluacion.estado === 'en_ejecucion' && (
              <>
                {!informesCompletos && evaluacion.equipos.length > 0 && (
                  <View style={{ marginBottom: 12 }}>
                    <Aviso mensaje={`Para finalizar la evaluación cada equipo debe tener su Informe de Evaluación (${equiposConInforme(evaluacion.equipos, trabajoEquipos.pendientes)} de ${evaluacion.equipos.length}).`} />
                  </View>
                )}
                <Boton titulo="Finalizar evaluación" cargando={ocupado} deshabilitado={!informesCompletos && evaluacion.equipos.length > 0} onPress={() => void ejecutar('finalizar')} />
              </>
            )}
            {evaluacion.estado === 'finalizada' && (
              <Aviso mensaje="Evaluación finalizada. Se enviará al servidor en cuanto vuelva la señal." />
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Fila({ rotulo, valor }: { rotulo: string; valor: string | null | undefined }) {
  if (!valor?.trim()) return null;
  return (
    <View style={estilos.fila}>
      <Text style={estilos.rotulo}>{rotulo}</Text>
      <Text style={estilos.valor}>{valor}</Text>
    </View>
  );
}

const MORADO = '#6D28D9';

const estilos = StyleSheet.create({
  area: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 16, paddingBottom: 28, maxWidth: 520, width: '100%', alignSelf: 'center' },
  tituloFila: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4, marginBottom: 14 },
  titulo: { fontSize: 22, fontWeight: '700', color: colores.titulo, flexShrink: 1 },
  estadoFila: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  etiquetaTipo: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#EDE9FE', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  etiquetaTipoTexto: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6, color: MORADO },
  estado: { fontSize: 13, fontWeight: '800', letterSpacing: 0.4, color: colores.primarioOscuro },
  porEnviar: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colores.amarilloFondo, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  porEnviarTexto: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.4, color: colores.amarilloTexto },
  tarjeta: { backgroundColor: colores.tarjeta, borderRadius: radios.tarjeta, borderWidth: 1, borderColor: '#DDD6FE', padding: 16 },
  cliente: { fontSize: 18, fontWeight: '700', color: colores.primarioOscuro, marginBottom: 6 },
  fila: { marginTop: 10 },
  rotulo: { fontSize: 11, fontWeight: '700', letterSpacing: 1, color: colores.textoSecundario },
  valor: { fontSize: 15, color: colores.texto, marginTop: 2 },
  equipo: { paddingVertical: 2 },
  separador: { borderTopWidth: 1, borderTopColor: '#EEF2F7', marginTop: 10, paddingTop: 12 },
  equipoTitulo: { fontSize: 15, fontWeight: '700', color: colores.texto },
  verInforme: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, alignSelf: 'flex-start', paddingVertical: 4 },
  verInformeTexto: { fontSize: 13.5, fontWeight: '700', color: colores.primarioOscuro },
  equipoDetalle: { fontSize: 13, color: colores.textoSecundario, marginTop: 2 },
  equipoAvance: { fontSize: 12.5, fontWeight: '700', color: colores.primarioOscuro, marginTop: 4 },
  sinEquipos: { fontSize: 14, color: colores.textoSecundario },
  observaciones: { fontSize: 15, lineHeight: 22, color: colores.texto },
  ayuda: { fontSize: 14, color: colores.textoSecundario, marginBottom: 8 },
  campo: {
    minHeight: 88,
    backgroundColor: colores.tarjeta,
    borderWidth: 1,
    borderColor: colores.borde,
    borderRadius: radios.campo,
    padding: 12,
    fontSize: 15,
    color: colores.texto,
  },
  contador: { alignSelf: 'flex-end', fontSize: 12, color: colores.textoTenue, marginTop: 4 },
  vacio: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 20 },
  vacioTitulo: { fontSize: 17, fontWeight: '700', color: colores.titulo, marginTop: 12, textAlign: 'center' },
  vacioTexto: { fontSize: 14, color: colores.textoSecundario, textAlign: 'center', marginTop: 6, lineHeight: 20 },
});
