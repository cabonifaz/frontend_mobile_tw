import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { guardarEnsayosEvaluacionOEncolar, guardarEspecificacionesEvaluacionOEncolar } from '@/api/colaEvaluacionEquipo';
import type { EnsayosEvaluacion, GuardarEnsayosEvaluacion, GuardarEspecificacionesEvaluacion } from '@/api/evaluacionEquipo';
import { Aviso } from '@/componentes/Aviso';
import { Boton } from '@/componentes/Boton';
import { CampoEvaluacion } from '@/componentes/CampoEvaluacion';
import { EditarEspecificacionesModal } from '@/componentes/EditarEspecificacionesModal';
import { EspecificacionesEquipo } from '@/componentes/EspecificacionesEquipo';
import { TipoEquipoEvaluacion } from '@/componentes/TipoEquipoEvaluacion';
import { TituloSeccion } from '@/componentes/EtiquetaEstado';
import { MarcoEvaluacionEquipo } from '@/componentes/MarcoEvaluacionEquipo';
import { useTrabajoEvaluacion } from '@/hooks/useTrabajoEvaluacion';
import { colores, radios } from '@/tema/colores';
import {
  FORMAS,
  avisoIndicacion,
  cargaExcentricidadSugerida,
  cargasPesajeSugeridas,
  decimalesMaximos,
  formatoError,
  indicacionInvalida,
  leerLectura,
  limpiarIndicacion,
  posicionesDe,
  textoPosiciones,
  type FormaPlato,
} from '@/utilidades/ensayos';
import { tituloEquipoEvaluacion } from '@/utilidades/evaluaciones';
import { cantidadCeldasEfectiva, pendienteDeTipo, posicionesDelTipo, tipoEquipoEfectivo } from '@/utilidades/evaluacionEquipo';
import type { TipoFormato } from '@/utilidades/formatoEquipo';

/**
 * M18 — Etapa «Ensayos y Calibración» de un equipo de la evaluación (pesaje y excentricidad). Bloqueada hasta guardar las variables ambientales.
 * El técnico solo digita la carga (L) y la indicación (I): el error E = I − L, el EMP, la conformidad y el error crítico los calcula el servidor al guardar; aquí se muestra E como ayuda.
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

export default function PantallaEvaluacionEnsayos() {
  const params = useLocalSearchParams<{ id?: string; equipo?: string }>();
  return <EnsayosDelEquipo key={`${params.id ?? ''}|${params.equipo ?? ''}`} idEvaluacion={Number(params.id)} idEquipo={Number(params.equipo)} />;
}

function EnsayosDelEquipo({ idEvaluacion, idEquipo }: { idEvaluacion: number; idEquipo: number }) {
  const w = useTrabajoEvaluacion(idEvaluacion, idEquipo);
  const t = w.trabajo;
  const maxDec = decimalesMaximos(t?.equipo.d, t?.equipo.e);

  const [editForma, setForma] = useState<FormaPlato | null>(null);
  const [editado, setEditado] = useState<{ pesaje: FilaPesajeEdit[]; grupos: GrupoEdit[] } | null>(null);
  const [motivo, setMotivo] = useState<string | null>(null);
  const [intento, setIntento] = useState(false);
  const [guardando, setGuardando] = useState<'borrador' | 'final' | null>(null);
  const [mensaje, setMensaje] = useState<{ tipo: 'error' | 'info'; texto: string } | null>(null);
  const [editarEspec, setEditarEspec] = useState(false);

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
  const motivoTexto = motivo ?? t?.ensayos?.motivoCritico ?? '';
  const enTelefono = pendienteDeTipo(w.pendientes, 'ensayos') !== null;
  const bloqueada = t?.etapas.find((e) => e.codigo === 'ensayos')?.estado === 'bloqueado';
  const editable = w.puedeRegistrar && !bloqueada;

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
      if (critico && (motivoTexto.trim().length < 3 || motivoTexto.trim().length > 300)) return { error: 'Hay un error crítico: escribe el motivo (3 a 300 caracteres).' };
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
        ...(motivoTexto.trim() ? { motivoErrorCritico: motivoTexto.trim() } : {}),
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
    setIntento(true);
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

  const resultadoServidor = (i: number, carga: string) => {
    const s = t?.ensayos?.pesaje[i];
    return s && !editado && leerLectura(carga) === s.carga ? s : null;
  };

  return (
    <MarcoEvaluacionEquipo titulo="Ensayos y Calibración" subtitulo={t ? `${tituloEquipoEvaluacion(t.equipo)} · ${t.evaluacion.numeroEvaluacion}` : null}>
      {w.cargando ? (
        <ActivityIndicator color={colores.primario} style={{ marginTop: 40 }} />
      ) : w.error || !t ? (
        <Aviso tipo="error" mensaje={w.error ?? 'No se encontró el equipo.'} />
      ) : (
        <>
          <View style={estilos.info}>
            <Ionicons name="information-circle-outline" size={20} color={colores.primario} />
            <Text style={estilos.infoTexto}>
              Digita la carga L y la indicación I. El error E, el EMP y la conformidad los calcula el servidor al guardar.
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
              <Aviso tipo="error" mensaje="El servidor detectó un error crítico en los ensayos. Para finalizar escribe el motivo al final de la pantalla." />
            </View>
          )}

          <TituloSeccion texto="PESAJE (CARGA L · INDICACIÓN I)" />
          <View style={estilos.tarjeta}>
            {pesaje.map((f, i) => {
              const carga = leerLectura(f.carga);
              const ind = leerLectura(f.indicacion);
              const srv = resultadoServidor(i, f.carga);
              return (
                <View key={i} style={[estilos.fila, i > 0 && estilos.separador]}>
                  <Celda rotulo="L" valor={f.carga} onCambio={(v) => cambiarPesaje(i, 'carga', v)} editable={editable} testID={`pesaje-carga-${i}`} />
                  <Celda rotulo="I" valor={f.indicacion} onCambio={(v) => cambiarPesaje(i, 'indicacion', v)} editable={editable} error={intento && indicacionInvalida(f.indicacion, maxDec)} testID={`pesaje-ind-${i}`} />
                  <View style={estilos.resultado}>
                    <Text style={estilos.resultadoK}>E</Text>
                    <Text style={estilos.resultadoV}>{carga !== null && ind !== null ? formatoError(Math.round((ind - carga) * 10_000) / 10_000) : '—'}</Text>
                    {!!srv?.resultado && <Text style={[estilos.badge, { color: srv.resultado === 'conforme' ? colores.verdeEtiquetaTexto : colores.error }]}>{srv.resultado === 'conforme' ? 'OK' : 'FUERA'}</Text>}
                  </View>
                  {editable && pesaje.length > 1 && (
                    <Pressable onPress={() => setEditado({ pesaje: pesaje.filter((_, j) => j !== i), grupos })} hitSlop={10} accessibilityLabel="Quitar carga">
                      <Ionicons name="trash-outline" size={20} color={colores.textoTenue} />
                    </Pressable>
                  )}
                </View>
              );
            })}
          </View>
          {editable && (
            <Pressable onPress={() => setEditado({ pesaje: [...pesaje, { carga: '', indicacion: '' }], grupos })} style={estilos.agregar} accessibilityRole="button" testID="agregar-carga">
              <Ionicons name="add-circle-outline" size={20} color={colores.primario} />
              <Text style={estilos.agregarTexto}>Agregar carga</Text>
            </Pressable>
          )}
          {maxDec !== null && <Text style={estilos.ayuda}>{avisoIndicacion(maxDec)}</Text>}

          <TituloSeccion texto="EXCENTRICIDAD" />
          <Text style={estilos.ayuda}>{posicionesTipo === null ? `Forma del plato: ${textoPosiciones(forma)}.` : textoPosiciones(forma, posicionesTipo)}.</Text>
          {posicionesTipo === null && <View style={estilos.chips}>
            {FORMAS.map((f) => (
              <Pressable key={f.valor} onPress={() => editable && setForma(f.valor)} style={[estilos.chip, forma === f.valor && estilos.chipActivo]} accessibilityRole="button" accessibilityState={{ selected: forma === f.valor }}>
                <Text style={[estilos.chipTexto, forma === f.valor && { color: colores.blanco }]}>{f.texto}</Text>
              </Pressable>
            ))}
          </View>}
          {grupos.map((g, i) => (
            <View key={i} style={[estilos.tarjeta, { marginTop: 10 }]}>
              <View style={estilos.fila}>
                <Celda rotulo="Carga" valor={g.carga} onCambio={(v) => cambiarGrupo(i, { carga: v })} editable={editable} ancha testID={`ecc-carga-${i}`} />
                {editable && grupos.length > 1 && (
                  <Pressable onPress={() => setEditado({ pesaje, grupos: grupos.filter((_, j) => j !== i) })} hitSlop={10} accessibilityLabel="Quitar prueba">
                    <Ionicons name="trash-outline" size={20} color={colores.textoTenue} />
                  </Pressable>
                )}
              </View>
              <View style={estilos.posiciones}>
                {g.lecturas.map((l, k) => (
                  <Celda key={k} rotulo={`P${k + 1}`} valor={l} onCambio={(v) => cambiarLectura(i, k, v)} editable={editable} error={intento && indicacionInvalida(l, maxDec)} testID={`ecc-${i}-p${k + 1}`} />
                ))}
              </View>
            </View>
          ))}
          {editable && grupos.length < 3 && (
            <Pressable onPress={() => setEditado({ pesaje, grupos: [...grupos, { carga: texto(cargaExcentricidadSugerida(t.equipo.capacidadMax, grupos.length + 1)), lecturas: Array.from({ length: posiciones }, () => '') }] })} style={estilos.agregar} accessibilityRole="button" testID="agregar-excentricidad">
              <Ionicons name="add-circle-outline" size={20} color={colores.primario} />
              <Text style={estilos.agregarTexto}>Agregar prueba de excentricidad</Text>
            </Pressable>
          )}

          {critico && <CampoEvaluacion etiqueta="Motivo del error crítico" valor={motivoTexto} onCambio={(v) => setMotivo(v.slice(0, 300))} largo contador={300} editable={editable} testID="ensayos-motivo" />}

          {!!mensaje && (
            <View style={{ marginTop: 12 }} testID="mensaje-ensayos-evaluacion">
              <Aviso tipo={mensaje.tipo} mensaje={mensaje.texto} />
            </View>
          )}
          <View style={{ marginTop: 18, gap: 12 }}>
            <Boton titulo="Guardar" variante="secundario" onPress={() => void guardar(false)} cargando={guardando === 'borrador'} deshabilitado={!editable || guardando !== null} />
            <Boton titulo="Guardar y finalizar ensayos" onPress={() => void guardar(true)} cargando={guardando === 'final'} deshabilitado={!editable || guardando !== null} />
          </View>
        </>
      )}
    </MarcoEvaluacionEquipo>
  );
}

function Celda(props: { rotulo: string; valor: string; onCambio: (t: string) => void; editable: boolean; error?: boolean; ancha?: boolean; testID: string }) {
  return (
    <View style={[estilos.celda, props.ancha && { flex: 1 }]}>
      <Text style={estilos.celdaK}>{props.rotulo}</Text>
      <TextInput
        value={props.valor}
        onChangeText={props.onCambio}
        editable={props.editable}
        keyboardType="decimal-pad"
        style={[estilos.celdaInput, !!props.error && { borderColor: colores.error }, !props.editable && { backgroundColor: '#F1F4F8' }]}
        autoCorrect={false}
        testID={props.testID}
      />
    </View>
  );
}

const estilos = StyleSheet.create({
  info: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: colores.primarioSuave, borderRadius: radios.tarjeta, padding: 14 },
  infoTexto: { flex: 1, color: colores.titulo, fontSize: 14 },
  tarjeta: { backgroundColor: colores.tarjeta, borderRadius: radios.tarjeta, borderWidth: 1, borderColor: colores.bordeSuave, padding: 12 },
  fila: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingVertical: 6 },
  separador: { borderTopWidth: 1, borderTopColor: '#EEF2F7' },
  celda: { width: 96 },
  celdaK: { fontSize: 12, fontWeight: '700', color: colores.textoSecundario, marginBottom: 4 },
  celdaInput: { borderWidth: 1, borderColor: colores.borde, borderRadius: radios.campo, backgroundColor: colores.blanco, paddingHorizontal: 10, paddingVertical: 8, fontSize: 16, color: colores.texto },
  resultado: { flex: 1, minWidth: 48, paddingBottom: 8 },
  resultadoK: { fontSize: 12, fontWeight: '700', color: colores.textoSecundario },
  resultadoV: { fontSize: 15, fontWeight: '800', color: colores.titulo },
  badge: { fontSize: 11, fontWeight: '800' },
  agregar: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, alignSelf: 'flex-start' },
  agregarTexto: { color: colores.primario, fontWeight: '700', fontSize: 14.5 },
  ayuda: { color: colores.textoSecundario, fontSize: 13, marginTop: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: { borderWidth: 1, borderColor: colores.borde, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: colores.blanco },
  chipActivo: { backgroundColor: colores.primario, borderColor: colores.primario },
  chipTexto: { fontSize: 14, fontWeight: '700', color: colores.titulo },
  posiciones: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 },
});
