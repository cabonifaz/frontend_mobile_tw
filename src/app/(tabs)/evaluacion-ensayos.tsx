import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputInstance } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { guardarEnsayosEvaluacionOEncolar, guardarEspecificacionesEvaluacionOEncolar } from '@/api/colaEvaluacionEquipo';
import type { EnsayosEvaluacion, GuardarEnsayosEvaluacion, GuardarEspecificacionesEvaluacion } from '@/api/evaluacionEquipo';
import { Aviso } from '@/componentes/Aviso';
import { Boton } from '@/componentes/Boton';
import { EditarEspecificacionesModal } from '@/componentes/EditarEspecificacionesModal';
import { EspecificacionesEquipo } from '@/componentes/EspecificacionesEquipo';
import { TipoEquipoEvaluacion } from '@/componentes/TipoEquipoEvaluacion';
import { MarcoEvaluacionEquipo } from '@/componentes/MarcoEvaluacionEquipo';
import { EstadoValidacion, EtiquetaGrupo, FilaTabla, LeyendaEnsayo, Plato, TablaEncabezado } from '@/componentes/PiezasEnsayo';
import { useTrabajoEvaluacion } from '@/hooks/useTrabajoEvaluacion';
import { colores, radios } from '@/tema/colores';
import {
  FORMAS,
  admiteDecimales,
  avisoIndicacion,
  calcularGrupo,
  calcularPesaje,
  cargaExcentricidadSugerida,
  cargasPesajeSugeridas,
  decimalesMaximos,
  diferenciaMaxima,
  erroresCriticos,
  estadoGrupo,
  estadoValidacionPesaje,
  formatoDivision,
  formatoMiles,
  indicacionInvalida,
  leerLectura,
  limpiarIndicacion,
  motivoNoFinaliza,
  posicionesDe,
  textoErrorCritico,
  textoPosiciones,
  type FormaPlato,
} from '@/utilidades/ensayos';
import { tituloEquipoEvaluacion } from '@/utilidades/evaluaciones';
import { cantidadCeldasEfectiva, observacionesDeEnsayos, pendienteDeTipo, posicionesDelTipo, tipoEquipoEfectivo } from '@/utilidades/evaluacionEquipo';
import type { TipoFormato } from '@/utilidades/formatoEquipo';

/**
 * M18 — Etapa «Ensayos y Calibración» de un equipo de la evaluación (pesaje y excentricidad). Bloqueada hasta guardar las variables ambientales.
 * Mismo diseño que Ensayos y Calibración de una OS/OM (piezas compartidas en componentes/PiezasEnsayo.tsx): pestañas Pesaje / Excentricidad, celdas amarillas para lo que digita el técnico,
 * tabla con E, EMP y conformidad en vivo y cargas de excentricidad desplegables con el esquema de posiciones.
 * El técnico solo digita la carga (L) y la indicación (I): E y el EMP se calculan aquí solo para dar respuesta inmediata (con los d/e/clase vigentes de la evaluación); el servidor los vuelve a calcular al guardar
 * y es quien decide la conformidad y el error crítico (el teléfono nunca envía E ni EMP).
 * «Guardar» deja el ensayo en borrador; «Guardar y finalizar ensayos» lo da por terminado (todas las indicaciones completas). Sin señal se guarda en el teléfono y se envía solo.
 */
interface FilaPesajeEdit {
  carga: string;
  indicacion: string;
}
interface GrupoEdit {
  carga: string;
  lecturas: string[];
}

const texto = (n: number | null | undefined): string => (n === null || n === undefined ? '' : String(n));

function desdeServidor(e: EnsayosEvaluacion | null, cap: number | null, posiciones: number) {
  const pesaje: FilaPesajeEdit[] = e?.pesaje.length
    ? e.pesaje.map((f) => ({ carga: texto(f.carga), indicacion: texto(f.indicacion) }))
    : cargasPesajeSugeridas(cap).map((c) => ({ carga: String(c), indicacion: '' }));
  const grupos: GrupoEdit[] = e?.excentricidad.length
    ? e.excentricidad.map((g) => ({ carga: texto(g.carga), lecturas: Array.from({ length: posiciones }, (_, i) => texto(g.lecturas[i])) }))
    : [{ carga: texto(cargaExcentricidadSugerida(cap, 1)), lecturas: Array.from({ length: posiciones }, () => '') }];
  return { pesaje: pesaje.length ? pesaje : [{ carga: '', indicacion: '' }], grupos };
}

function PantallaEvaluacionEnsayosContenido() {
  const params = useLocalSearchParams<{ id?: string; equipo?: string }>();
  return <EnsayosDelEquipo key={`${params.id ?? ''}|${params.equipo ?? ''}`} idEvaluacion={Number(params.id)} idEquipo={Number(params.equipo)} />;
}

function EnsayosDelEquipo({ idEvaluacion, idEquipo }: { idEvaluacion: number; idEquipo: number }) {
  const w = useTrabajoEvaluacion(idEvaluacion, idEquipo);
  const t = w.trabajo;
  const maxDec = decimalesMaximos(t?.equipo.d, t?.equipo.e);

  const [editForma, setForma] = useState<FormaPlato | null>(null);
  const [editado, setEditado] = useState<{ pesaje: FilaPesajeEdit[]; grupos: GrupoEdit[] } | null>(null);
  const [guardando, setGuardando] = useState<'borrador' | 'final' | null>(null);
  const [mensaje, setMensaje] = useState<{ tipo: 'error' | 'info'; texto: string } | null>(null);
  const [editarEspec, setEditarEspec] = useState(false);
  const [tab, setTab] = useState<'pesaje' | 'excentricidad'>('pesaje');
  const [abierto, setAbierto] = useState<number | null>(0);
  const refs = useRef<Record<string, TextInputInstance | null>>({});

  // Tipo de equipo (el guardado, el sugerido por la clasificación o el que elija el técnico): define las posiciones de la excentricidad (una por celda de carga)
  const [editTipo, setEditTipo] = useState<TipoFormato | null>(null);
  const [editCantidad, setEditCantidad] = useState<number | null>(null);
  const tipo: TipoFormato = editTipo ?? (t ? tipoEquipoEfectivo(t) : 'otros');
  const cantidadCeldas = cantidadCeldasEfectiva(tipo, editCantidad ?? t?.cantidadCeldas);
  const posicionesTipo = posicionesDelTipo(tipo, cantidadCeldas);

  const forma = editForma ?? ((t?.ensayos?.formaPlato as FormaPlato | null) ?? 'rectangular');
  const posiciones = posicionesDe(forma, posicionesTipo);
  const base = desdeServidor(t?.ensayos ?? null, t?.equipo.capacidadMax ?? null, posiciones);
  const pesaje = editado?.pesaje ?? base.pesaje;
  // Al cambiar la forma del plato cambia el número de posiciones: se ajusta cada grupo
  const grupos = (editado?.grupos ?? base.grupos).map((g) => ({ ...g, lecturas: Array.from({ length: posiciones }, (_, i) => g.lecturas[i] ?? '') }));
  const critico = t?.ensayos?.critico ?? false;
  const enTelefono = pendienteDeTipo(w.pendientes, 'ensayos') !== null;
  const bloqueada = t?.etapas.find((e) => e.codigo === 'ensayos')?.estado === 'bloqueado';
  const editable = w.puedeRegistrar && !bloqueada;
  const clase = t?.equipo.clase ?? null;
  const e = t?.equipo.e ?? null;
  const unidad = 'kg';
  const sinClaseOE = !!t && (!clase || !e);
  const pCalc = calcularPesaje(clase, e, pesaje);
  const criticosLocales = erroresCriticos(clase, e, pesaje, grupos);
  const hayCritico = critico || criticosLocales.length > 0;
  // Observaciones automáticas (sin motivo escrito): en vivo con lo que hay en pantalla; si no se pueden calcular aquí, las del servidor
  const observaciones = criticosLocales.length > 0 || (clase && e) ? observacionesDeEnsayos(clase, e, pesaje, grupos, unidad) : (t?.ensayos?.observaciones ?? []);
  const bloqueo = motivoNoFinaliza(clase, e, pesaje, grupos, forma, true, posicionesTipo, maxDec);

  const cambiarPesaje = (i: number, campo: keyof FilaPesajeEdit, valor: string) =>
    setEditado({ pesaje: pesaje.map((f, j) => (j === i ? { ...f, [campo]: campo === 'indicacion' ? limpiarIndicacion(valor, f.indicacion, maxDec) : valor } : f)), grupos });
  const cambiarGrupo = (i: number, valor: Partial<GrupoEdit>) => setEditado({ pesaje, grupos: grupos.map((g, j) => (j === i ? { ...g, ...valor } : g)) });
  const cambiarLectura = (i: number, k: number, valor: string) =>
    cambiarGrupo(i, { lecturas: grupos[i].lecturas.map((l, j) => (j === k ? limpiarIndicacion(valor, l, maxDec) : l)) });

  function armar(finalizar: boolean): { cuerpo: GuardarEnsayosEvaluacion } | { error: string } {
    const filas = pesaje.filter((f) => f.carga.trim() || f.indicacion.trim());
    if (filas.length === 0) return { error: 'Agrega al menos una carga de pesaje.' };
    const pes: GuardarEnsayosEvaluacion['pesaje'] = [];
    for (const f of filas) {
      const carga = leerLectura(f.carga);
      if (carga === null || carga <= 0) return { error: 'Cada fila de pesaje necesita una carga L válida (mayor que 0).' };
      if (indicacionInvalida(f.indicacion, maxDec)) return { error: avisoIndicacion(maxDec) };
      pes.push({ carga, indicacion: leerLectura(f.indicacion) });
    }
    const ecc: GuardarEnsayosEvaluacion['excentricidad'] = [];
    for (const g of grupos.filter((x) => x.carga.trim() || x.lecturas.some((l) => l.trim()))) {
      const carga = leerLectura(g.carga);
      if (carga === null || carga <= 0) return { error: 'Cada prueba de excentricidad necesita una carga válida (mayor que 0).' };
      if (g.lecturas.some((l) => indicacionInvalida(l, maxDec))) return { error: avisoIndicacion(maxDec) };
      ecc.push({ carga, lecturas: g.lecturas.map((l) => leerLectura(l)) });
    }
    if (finalizar) {
      if (pes.some((f) => f.indicacion === null)) return { error: 'Para finalizar los ensayos completa la indicación I de todas las cargas de pesaje.' };
      if (ecc.length === 0) return { error: 'Para finalizar los ensayos agrega una prueba de excentricidad.' };
      if (ecc.some((g) => g.lecturas.some((l) => l === null))) return { error: 'Para finalizar los ensayos completa todas las posiciones de la excentricidad.' };
    }
    return {
      cuerpo: {
        pesaje: pes,
        excentricidad: ecc,
        forma,
        finalizar,
        tipoEquipo: tipo,
        ...(cantidadCeldas !== null ? { cantidadCeldas } : {}),
        ...(posicionesTipo !== null ? { posiciones: posicionesTipo } : {}),
      },
    };
  }

  // Cap. máx, d y e: se ajustan solo para esta evaluación (con motivo) y se avisa a Jefatura; sin señal queda en el teléfono y se envía antes que los ensayos
  async function ajustarEspecificaciones(g: GuardarEspecificacionesEvaluacion) {
    if (!w.sesion || !w.datosCola) return;
    const r = await guardarEspecificacionesEvaluacionOEncolar(w.sesion.token, w.datosCola, g);
    const recalcular = !!t?.ensayos ? ' Vuelve a guardar los ensayos para recalcular el error y el EMP.' : '';
    setMensaje({
      tipo: 'info',
      texto: r.estado === 'enviado' ? `Datos del equipo actualizados. Se avisó a Jefatura.${recalcular}` : `${r.mensaje}${recalcular}`,
    });
    void w.recargar();
  }

  async function guardar(finalizar: boolean) {
    setMensaje(null);
    if (!w.sesion || !w.datosCola || !editable) return;
    const r = armar(finalizar);
    if ('error' in r) return setMensaje({ tipo: 'error', texto: r.error });
    setGuardando(finalizar ? 'final' : 'borrador');
    try {
      await guardarEnsayosEvaluacionOEncolar(w.sesion.token, w.datosCola, r.cuerpo);
      if (finalizar) router.back();
      else {
        setMensaje({ tipo: 'info', texto: 'Ensayos guardados (borrador).' });
        void w.recargar();
      }
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e instanceof Error ? e.message : 'No se pudieron guardar los ensayos.' });
    } finally {
      setGuardando(null);
    }
  }

  return (
    <MarcoEvaluacionEquipo titulo="Ensayos y Calibración" subtitulo={t ? `${tituloEquipoEvaluacion(t.equipo)} · ${t.evaluacion.numeroEvaluacion}` : null}
      flotante={
        t && editable ? (
          <Pressable onPress={() => void guardar(false)} disabled={guardando !== null} style={estilos.fab} accessibilityRole="button" accessibilityLabel="Guardar ensayos" testID="guardar-borrador-evaluacion">
            {guardando === 'borrador' ? <ActivityIndicator color={colores.primario} /> : <Ionicons name="save-outline" size={26} color={colores.primario} />}
          </Pressable>
        ) : undefined
      }
    >
      {w.cargando ? (
        <ActivityIndicator color={colores.primario} style={{ marginTop: 40 }} />
      ) : w.error || !t ? (
        <Aviso tipo="error" mensaje={w.error ?? 'No se encontró el equipo.'} />
      ) : (
        <>
          <View style={estilos.info}>
            <Ionicons name="information-circle-outline" size={20} color={colores.primario} />
            <Text style={estilos.infoTexto}>
              Digita la carga L y la indicación I. El error E y el EMP se calculan solos; el servidor los confirma al guardar.
            </Text>
          </View>
          <TipoEquipoEvaluacion
            tipo={tipo}
            cantidadCeldas={cantidadCeldas}
            onTipo={setEditTipo}
            onCantidadCeldas={setEditCantidad}
            editable={editable}
            ayuda="Según el tipo cambian las celdas de carga y las posiciones de la excentricidad."
          />
          <EspecificacionesEquipo
            clase={t.equipo.clase}
            capacidadMax={t.equipo.capacidadMax}
            d={t.equipo.d}
            e={t.equipo.e}
            onEditar={w.puedeRegistrar ? () => setEditarEspec(true) : undefined}
            originales={t.equipo.especificacionesOriginales}
            porEnviar={t.especificacionesPorEnviar}
          />
          {!!t.equipo.ajuste && !!t.equipo.especificacionesOriginales && (
            <Text style={estilos.ayuda} testID="nota-ajuste-especificaciones">
              Ajustado en esta evaluación{t.equipo.ajuste.por ? ` por ${t.equipo.ajuste.por}` : ''}
              {t.equipo.ajuste.motivo ? ` · Motivo: ${t.equipo.ajuste.motivo}` : ''}.{' '}
              {t.especificacionesPorEnviar ? 'Se avisará a Jefatura cuando se envíe.' : 'Jefatura fue notificada.'}
            </Text>
          )}
          {!!t.ensayos?.porRecalcular && (
            <View style={{ marginTop: 12 }}>
              <Aviso mensaje="Cambiaste la capacidad, d o e: vuelve a guardar y finalizar los ensayos para recalcular el error y el EMP con los valores nuevos." />
            </View>
          )}
          <EditarEspecificacionesModal
            visible={editarEspec}
            onCerrar={() => setEditarEspec(false)}
            actuales={{ capacidadMax: t.equipo.capacidadMax, d: t.equipo.d, e: t.equipo.e }}
            originales={t.equipo.especificacionesOriginales ?? null}
            onGuardar={ajustarEspecificaciones}
          />
          {bloqueada && (
            <View style={{ marginTop: 12 }}>
              <Aviso mensaje="Primero guarda las variables ambientales para habilitar los ensayos." />
            </View>
          )}
          {!w.puedeRegistrar && !bloqueada && (
            <View style={{ marginTop: 12 }}>
              <Aviso mensaje="Para registrar ensayos la evaluación debe estar en ejecución y el equipo sin informe generado." />
            </View>
          )}
          {enTelefono && (
            <View style={{ marginTop: 12 }}>
              <Aviso mensaje="Guardado en el teléfono · por enviar. Se envía solo cuando vuelva la señal." />
            </View>
          )}
          {critico && (
            <View style={{ marginTop: 12 }}>
              <Aviso tipo="error" mensaje="El servidor detectó lecturas fuera del margen de error (EMP). Quedarán registradas en las observaciones del informe." />
            </View>
          )}

          {sinClaseOE && (
            <View style={{ marginTop: 12 }} testID="aviso-sin-clase">
              <Aviso
                tipo="error"
                mensaje={`El equipo no tiene ${!clase ? 'clase de exactitud' : ''}${!clase && !e ? ' ni ' : ''}${!e ? 'división e' : ''} registrada${!clase && !e ? 's' : ''}: ${!e ? 'toca «e» para ajustarla. ' : ''}${!clase ? 'La clase se completa en la ficha del equipo. ' : ''}Sin eso no se puede evaluar el ensayo.`}
              />
            </View>
          )}

          {/* Con una posición por celda (según el tipo de equipo) la forma del plato no interviene */}
          {posicionesTipo === null && <Text style={estilos.etiquetaSeccion}>FORMA DE PLATO</Text>}
          {posicionesTipo === null && (
            <View style={estilos.formas}>
              {FORMAS.map((f) => (
                <Pressable
                  key={f.valor}
                  onPress={() => editable && setForma(f.valor)}
                  disabled={!editable}
                  style={[estilos.forma, forma === f.valor && estilos.formaActiva]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: forma === f.valor }}
                  testID={`forma-${f.valor}`}
                >
                  <Text style={[estilos.formaTexto, forma === f.valor && { color: colores.primario }]}>{f.texto}</Text>
                </Pressable>
              ))}
            </View>
          )}

          <View style={estilos.tabs}>
            <Pressable onPress={() => setTab('pesaje')} style={[estilos.tab, tab === 'pesaje' && estilos.tabActiva]} accessibilityRole="tab" testID="tab-pesaje">
              <Text style={[estilos.tabTexto, tab === 'pesaje' && estilos.tabTextoActivo]}>Pesaje</Text>
              {pCalc.length > 0 && pCalc.every((f) => f.completa) && <Ionicons name="checkmark-circle" size={18} color={colores.verde} />}
            </Pressable>
            <Pressable onPress={() => setTab('excentricidad')} style={[estilos.tab, tab === 'excentricidad' && estilos.tabActiva]} accessibilityRole="tab" testID="tab-excentricidad">
              <Text style={[estilos.tabTexto, tab === 'excentricidad' && estilos.tabTextoActivo]}>Excentricidad</Text>
            </Pressable>
          </View>

          <LeyendaEnsayo />

          {tab === 'pesaje' ? (
            <>
              <TablaEncabezado columnas={[`Carga L (${unidad})`, 'Indicación I', 'Error E', 'EMP']} />
              {pesaje.map((f, i) => (
                <FilaTabla
                  key={i}
                  carga={{ valor: f.carga, onCambio: (v) => cambiarPesaje(i, 'carga', v), clave: `p-${i}-l` }}
                  indicacion={{ valor: f.indicacion, entero: !admiteDecimales(maxDec), onCambio: (v) => cambiarPesaje(i, 'indicacion', v), clave: `p-${i}-i` }}
                  calc={pCalc[i]}
                  editable={editable}
                  refs={refs}
                />
              ))}
              <View style={estilos.acciones}>
                {editable && pesaje.length < 12 && (
                  <Pressable onPress={() => setEditado({ pesaje: [...pesaje, { carga: '', indicacion: '' }], grupos })} style={estilos.enlace} accessibilityRole="button" testID="agregar-carga">
                    <Ionicons name="add-circle-outline" size={20} color={colores.primario} />
                    <Text style={estilos.enlaceTexto}>Agregar carga</Text>
                  </Pressable>
                )}
                {editable && pesaje.length > 1 && (
                  <Pressable onPress={() => setEditado({ pesaje: pesaje.slice(0, -1), grupos })} style={estilos.enlace} accessibilityRole="button" testID="quitar-carga">
                    <Ionicons name="trash-outline" size={18} color={colores.rojo} />
                    <Text style={[estilos.enlaceTexto, { color: colores.rojo }]}>Quitar última</Text>
                  </Pressable>
                )}
              </View>
              <Text style={estilos.formula}>
                E = I − L · EMP según clase {clase ?? '—'} y e = {formatoDivision(e, unidad)}.
              </Text>
              {maxDec !== null && <Text style={estilos.formula}>{avisoIndicacion(maxDec)}</Text>}
              <EstadoValidacion {...estadoValidacionPesaje(clase, e, pesaje)} />
              <View style={{ marginTop: 14 }}>
                <Boton titulo="Continuar con excentricidad  →" variante="secundario" onPress={() => setTab('excentricidad')} />
              </View>
            </>
          ) : (
            <>
              <Text style={estilos.sugerida}>
                {grupos.length === 1 && !grupos[0].lecturas.some(Boolean) ? 'Sugerida: 1/3 de la capacidad máxima' : `${grupos.length} ${grupos.length === 1 ? 'carga' : 'cargas'} · toca una carga para desplegarla`}
              </Text>
              {grupos.map((g, gi) => {
                const filas = calcularGrupo(clase, e, g);
                const estado = estadoGrupo(filas);
                const abiertaG = abierto === gi;
                const dif = diferenciaMaxima(g);
                return (
                  <View key={gi} style={[estilos.grupo, abiertaG && estilos.grupoAbierto]} testID={`grupo-${gi + 1}`}>
                    <Pressable onPress={() => setAbierto(abiertaG ? null : gi)} style={estilos.grupoCabecera} accessibilityRole="button" accessibilityState={{ expanded: abiertaG }}>
                      <View style={[estilos.numeroGrupo, { backgroundColor: estado === 'conforme' ? colores.verde : estado === 'error' ? colores.rojo : colores.primario }]}>
                        <Text style={estilos.numeroGrupoTexto}>{gi + 1}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={estilos.grupoTitulo}>
                          Carga {gi + 1} · {formatoMiles(leerLectura(g.carga))} {unidad}
                        </Text>
                        <Text style={estilos.grupoSub}>
                          {estado === 'conforme' ? `${g.lecturas.length} posiciones · diferencia máx. ${formatoMiles(dif)} ${unidad}` : estado === 'error' ? 'Lectura fuera del EMP' : 'Registrando lecturas'}
                        </Text>
                      </View>
                      <EtiquetaGrupo estado={estado} />
                      <Ionicons name={abiertaG ? 'chevron-up' : 'chevron-down'} size={22} color={colores.textoSecundario} />
                    </Pressable>
                    {abiertaG && (
                      <View>
                        <View style={estilos.separadorLinea} />
                        <View style={estilos.cargaPrueba}>
                          <Text style={estilos.cargaPruebaK}>Carga de prueba</Text>
                          <TextInput
                            ref={(r) => {
                              refs.current[`e-${gi}-l`] = r;
                            }}
                            value={g.carga}
                            // Una carga de prueba nueva invalida las indicaciones de la anterior (las lecturas ya no corresponden a esa carga)
                            onChangeText={(v) => cambiarGrupo(gi, { carga: v, lecturas: v === g.carga ? g.lecturas : g.lecturas.map(() => '') })}
                            editable={editable}
                            keyboardType="decimal-pad"
                            style={estilos.cargaPruebaEntrada}
                            testID={`ecc-carga-${gi}`}
                          />
                          <Text style={estilos.cargaPruebaK}>{unidad}</Text>
                        </View>
                        <Plato forma={forma} porCelda={posicionesTipo} />
                        <Text style={estilos.platoTexto}>{textoPosiciones(forma, posicionesTipo)}</Text>
                        <TablaEncabezado columnas={['Pos.', 'Indicación I', 'Error E', 'EMP']} posicion />
                        {g.lecturas.map((l, pi) => (
                          <FilaTabla
                            key={pi}
                            posicion={pi + 1}
                            indicacion={{ valor: l, entero: !admiteDecimales(maxDec), onCambio: (v) => cambiarLectura(gi, pi, v), clave: `e-${gi}-${pi + 1}` }}
                            calc={filas[pi]}
                            editable={editable}
                            refs={refs}
                          />
                        ))}
                        {editable && grupos.length > 1 && (
                          <Pressable
                            onPress={() => {
                              setEditado({ pesaje, grupos: grupos.filter((_, j) => j !== gi) });
                              setAbierto(null);
                            }}
                            style={[estilos.enlace, { alignSelf: 'center', marginTop: 10 }]}
                            accessibilityRole="button"
                            testID={`quitar-carga-${gi + 1}`}
                          >
                            <Ionicons name="trash-outline" size={18} color={colores.rojo} />
                            <Text style={[estilos.enlaceTexto, { color: colores.rojo }]}>Quitar esta carga</Text>
                          </Pressable>
                        )}
                      </View>
                    )}
                  </View>
                );
              })}
              {editable && grupos.length < 10 && (
                <Pressable
                  onPress={() => {
                    setEditado({ pesaje, grupos: [...grupos, { carga: texto(cargaExcentricidadSugerida(t.equipo.capacidadMax, grupos.length + 1)), lecturas: Array.from({ length: posiciones }, () => '') }] });
                    setAbierto(grupos.length);
                  }}
                  style={estilos.agregarGrupo}
                  accessibilityRole="button"
                  testID="agregar-excentricidad"
                >
                  <Ionicons name="add-circle-outline" size={22} color={colores.primario} />
                  <Text style={estilos.agregarGrupoTexto}>Agregar otra carga</Text>
                </Pressable>
              )}
            </>
          )}

          {hayCritico && (
            <View style={estilos.critico} testID="error-critico-evaluacion">
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="alert-circle-outline" size={20} color={colores.rojoEtiquetaTexto} />
                <Text style={estilos.criticoTitulo}>ERROR CRÍTICO</Text>
              </View>
              <Text style={estilos.criticoTexto}>
                {criticosLocales[0] ? textoErrorCritico(criticosLocales[0], unidad) : 'El servidor detectó lecturas fuera del EMP en los ensayos.'}
              </Text>
              <Text style={estilos.criticoAyuda}>Quedará registrado en las observaciones del informe. Puedes corregir la lectura o finalizar los ensayos así.</Text>
              {observaciones.length > 0 && (
                <View style={{ gap: 4 }} testID="observaciones-ensayos">
                  <Text style={estilos.criticoTitulo}>OBSERVACIONES AUTOMÁTICAS</Text>
                  {observaciones.map((o) => (
                    <Text key={o} style={estilos.criticoTexto}>
                      • {o}
                    </Text>
                  ))}
                </View>
              )}
            </View>
          )}

          {!!mensaje && (
            <View style={{ marginTop: 12 }} testID="mensaje-ensayos-evaluacion">
              <Aviso tipo={mensaje.tipo} mensaje={mensaje.texto} />
            </View>
          )}
          <Pressable
            onPress={() => void guardar(true)}
            disabled={bloqueo !== null || guardando !== null || !editable}
            style={[estilos.finalizar, bloqueo === null && editable ? estilos.finalizarActivo : estilos.finalizarBloqueado]}
            accessibilityRole="button"
            accessibilityState={{ disabled: bloqueo !== null || !editable }}
            testID="finalizar-ensayos-evaluacion"
          >
            {guardando === 'final' ? <ActivityIndicator color={colores.blanco} /> : <Ionicons name={bloqueo === null ? 'checkmark-done' : 'lock-closed-outline'} size={22} color={colores.blanco} />}
            <Text style={estilos.finalizarTexto}>Guardar y finalizar ensayos</Text>
          </Pressable>
          {bloqueo !== null && <Text style={estilos.ayudaCentro}>{bloqueo}</Text>}
          <View style={{ height: 80 }} />
        </>
      )}
    </MarcoEvaluacionEquipo>
  );
}

const estilos = StyleSheet.create({
  info: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: colores.primarioSuave, borderRadius: radios.tarjeta, padding: 14 },
  infoTexto: { flex: 1, color: colores.titulo, fontSize: 14 },
  ayuda: { color: colores.textoSecundario, fontSize: 13, marginTop: 8 },
  ayudaCentro: { textAlign: 'center', color: colores.textoSecundario, fontSize: 15, marginTop: 8 },
  etiquetaSeccion: { marginTop: 18, fontSize: 12.5, fontWeight: '700', letterSpacing: 1.2, color: colores.textoSecundario },
  formas: { flexDirection: 'row', gap: 10, marginTop: 8 },
  forma: { flex: 1, minHeight: 48, borderRadius: radios.boton, borderWidth: 1, borderColor: colores.borde, backgroundColor: colores.blanco, alignItems: 'center', justifyContent: 'center' },
  formaActiva: { borderColor: colores.primario, borderWidth: 2, backgroundColor: colores.primarioSuave },
  formaTexto: { fontSize: 15.5, fontWeight: '600', color: colores.texto },
  tabs: { flexDirection: 'row', gap: 22, marginTop: 20, borderBottomWidth: 1, borderBottomColor: colores.bordeSuave },
  tab: { paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 6, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  tabActiva: { borderBottomColor: colores.primario },
  tabTexto: { fontSize: 18, color: colores.textoSecundario },
  tabTextoActivo: { color: colores.primario, fontWeight: '700' },
  acciones: { flexDirection: 'row', justifyContent: 'center', gap: 22, marginTop: 12 },
  enlace: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
  enlaceTexto: { color: colores.primario, fontWeight: '600', fontSize: 16 },
  formula: { textAlign: 'center', color: colores.textoSecundario, fontSize: 14, marginTop: 6 },
  sugerida: { color: colores.textoSecundario, fontSize: 15, marginTop: 12 },
  grupo: { marginTop: 12, backgroundColor: colores.blanco, borderWidth: 1, borderColor: colores.bordeSuave, borderRadius: radios.tarjeta, padding: 14 },
  grupoAbierto: { borderColor: colores.primario, borderWidth: 1.5 },
  grupoCabecera: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  numeroGrupo: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  numeroGrupoTexto: { color: colores.blanco, fontWeight: '800', fontSize: 17 },
  grupoTitulo: { fontSize: 17.5, fontWeight: '700', color: colores.titulo },
  grupoSub: { fontSize: 14, color: colores.textoSecundario, marginTop: 2 },
  separadorLinea: { height: 1, backgroundColor: colores.bordeSuave, marginVertical: 12 },
  cargaPrueba: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  cargaPruebaK: { fontSize: 17, color: colores.titulo },
  cargaPruebaEntrada: { minWidth: 110, textAlign: 'center', fontSize: 17.5, fontWeight: '700', color: colores.titulo, backgroundColor: '#FEFBEA', borderWidth: 1, borderColor: colores.bordeSuave, paddingHorizontal: 8, paddingVertical: 8 },
  platoTexto: { textAlign: 'center', color: colores.textoSecundario, fontSize: 14, marginTop: 6, marginBottom: 2 },
  agregarGrupo: { marginTop: 12, minHeight: 52, borderRadius: radios.boton, borderWidth: 1.5, borderColor: colores.primario, backgroundColor: colores.blanco, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  agregarGrupoTexto: { color: colores.primario, fontWeight: '700', fontSize: 17 },
  critico: { marginTop: 16, backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FCA5A5', borderRadius: radios.tarjeta, padding: 14, gap: 10 },
  criticoTitulo: { color: colores.rojoEtiquetaTexto, fontWeight: '800', fontSize: 16 },
  criticoTexto: { color: colores.titulo, fontSize: 16, lineHeight: 23 },
  criticoAyuda: { color: colores.rojoEtiquetaTexto, fontSize: 14, lineHeight: 20 },
  finalizar: { marginTop: 16, minHeight: 56, borderRadius: radios.boton, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  finalizarActivo: { backgroundColor: colores.primario },
  finalizarBloqueado: { backgroundColor: '#CBD3DF' },
  finalizarTexto: { color: colores.blanco, fontSize: 18, fontWeight: '700' },
  fab: { position: 'absolute', right: 20, bottom: 18, width: 64, height: 64, borderRadius: 20, backgroundColor: colores.blanco, alignItems: 'center', justifyContent: 'center', elevation: 6, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
});

/**
 * Las pantallas de (tabs) quedan montadas: al abrir otro equipo de la misma evaluación el componente se reutiliza con otros parámetros. La `key` por evaluación y
 * equipo lo remonta y descarta lo que el técnico tenía a medio editar del equipo anterior (cada equipo se evalúa por separado).
 */
export default function PantallaEvaluacionEnsayos() {
  const params = useLocalSearchParams<{ id?: string; equipo?: string }>();
  return <PantallaEvaluacionEnsayosContenido key={`${params.id ?? ''}|${params.equipo ?? ''}`} />;
}
