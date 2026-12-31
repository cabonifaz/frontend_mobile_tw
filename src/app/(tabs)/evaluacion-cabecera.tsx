import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { guardarCabeceraEvaluacionOEncolar } from '@/api/colaEvaluacionEquipo';
import {
  COMPONENTES_INDICADOR,
  COMPONENTES_PLATAFORMA,
  type CabeceraEvaluacion,
  type CeldaEvaluacion,
  type EstadoComponente,
} from '@/api/evaluacionEquipo';
import { Aviso } from '@/componentes/Aviso';
import { Boton } from '@/componentes/Boton';
import { CampoEvaluacion } from '@/componentes/CampoEvaluacion';
import { TipoEquipoEvaluacion } from '@/componentes/TipoEquipoEvaluacion';
import { TituloSeccion } from '@/componentes/EtiquetaEstado';
import { MarcoEvaluacionEquipo } from '@/componentes/MarcoEvaluacionEquipo';
import { useTrabajoEvaluacion } from '@/hooks/useTrabajoEvaluacion';
import { colores, radios } from '@/tema/colores';
import { tituloEquipoEvaluacion } from '@/utilidades/evaluaciones';
import {
  ESTADOS_COMPONENTE,
  MAX_CELDAS,
  MAX_TEXTO_LARGO,
  cabeceraVacia,
  cantidadCeldasEfectiva,
  celdasDelTipo,
  pendienteDeTipo,
  pendientesCabecera,
  tipoEquipoEfectivo,
} from '@/utilidades/evaluacionEquipo';
import type { TipoFormato } from '@/utilidades/formatoEquipo';
import { leerNumero } from '@/utilidades/trabajo';

/**
 * M18 — Etapa «Cabecera del informe» del Informe de Evaluación de un equipo (basada en la ficha «Evaluación de Equipos en Oficina» del sistema de escritorio):
 *  - Condiciones iniciales: CIE, fecha de evaluación, fuente / enciende / pesa (Sí-No) y detalle de la condición.
 *  - Estado de los componentes del indicador y de la plataforma: B bueno · R regular · M malo · N/A no aplica (por defecto N/A).
 *  - Tipo de equipo (la misma lista de Detalle Serv. de una OS) y celdas de carga (señal en vacío, balanceo, aislamiento) según el tipo: laboratorio, sobremesa y
 *    determinadora no tienen; unicelda 1, plataforma 4 y camiones las que se indiquen; «otros» libre. Tiempo de ejecución.
 *  - Resultado: detalle de la evaluación, resumen del resultado (visible en el presupuesto) y recomendaciones para la próxima intervención.
 * Sin señal se guarda en el teléfono y se envía sola. El servidor valida la etapa al finalizar el equipo.
 */
function PantallaEvaluacionCabeceraContenido() {
  const params = useLocalSearchParams<{ id?: string; equipo?: string }>();
  return <CabeceraDelEquipo key={`${params.id ?? ''}|${params.equipo ?? ''}`} idEvaluacion={Number(params.id)} idEquipo={Number(params.equipo)} />;
}

const FECHA_VALIDA = /^\d{4}-\d{2}-\d{2}$/;

function CabeceraDelEquipo({ idEvaluacion, idEquipo }: { idEvaluacion: number; idEquipo: number }) {
  const w = useTrabajoEvaluacion(idEvaluacion, idEquipo);
  const t = w.trabajo;
  const [editada, setEditada] = useState<CabeceraEvaluacion | null>(null);
  const [intento, setIntento] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: 'error' | 'info'; texto: string } | null>(null);

  const c: CabeceraEvaluacion = editada ?? t?.cabecera ?? cabeceraVacia();
  // El tipo de equipo: lo que eligió el técnico aquí, lo guardado o lo que sugiere la clasificación del equipo
  const tipo: TipoFormato = (editada?.tipoEquipo as TipoFormato | null | undefined) ?? (t ? tipoEquipoEfectivo(t) : 'otros');
  const cantidadCeldas = cantidadCeldasEfectiva(tipo, editada?.cantidadCeldas ?? t?.cantidadCeldas);
  const reglaCeldas = celdasDelTipo(tipo, cantidadCeldas);
  const filasCelda: CeldaEvaluacion[] =
    reglaCeldas.modo === 'fija' ? Array.from({ length: reglaCeldas.n }, (_, i) => c.celdas[i] ?? { celda: '', senalEnVacio: '', balanceo: '', aislamiento: '' }) : c.celdas;
  const editable = w.puedeRegistrar;
  const enTelefono = pendienteDeTipo(w.pendientes, 'cabecera') !== null;
  const faltan = pendientesCabecera(c);
  const cambiar = (parcial: Partial<CabeceraEvaluacion>) => setEditada({ ...c, ...parcial });
  const cambiarCondiciones = (p: Partial<CabeceraEvaluacion['condiciones']>) => cambiar({ condiciones: { ...c.condiciones, ...p } });

  function cambiarComponente(grupo: 'indicador' | 'plataforma', clave: string, valor: EstadoComponente) {
    cambiar({ estadoComponentes: { ...c.estadoComponentes, [grupo]: { ...c.estadoComponentes[grupo], [clave]: valor } } });
  }
  const cambiarCelda = (i: number, p: Partial<CeldaEvaluacion>) => cambiar({ celdas: filasCelda.map((x, j) => (j === i ? { ...x, ...p } : x)) });

  async function guardar() {
    setIntento(true);
    setMensaje(null);
    if (!w.sesion || !w.datosCola || !editable) return;
    const fecha = c.condiciones.fechaEvaluacion?.trim() ?? '';
    if (fecha && !FECHA_VALIDA.test(fecha)) return setMensaje({ tipo: 'error', texto: 'La fecha de evaluación debe ser aaaa-mm-dd (por ejemplo 2026-12-29).' });
    const minutos = c.tiempoEjecucionMin;
    if (minutos !== null && (!Number.isFinite(minutos) || minutos < 0 || minutos > 10_000)) return setMensaje({ tipo: 'error', texto: 'El tiempo de ejecución debe estar entre 0 y 10 000 minutos.' });
    setGuardando(true);
    try {
      // Los componentes sin marcar se guardan como N/A (el estado por defecto de la ficha)
      const completar = <K extends string>(lista: readonly (readonly [K, string])[], actuales: Partial<Record<K, EstadoComponente>>) =>
        Object.fromEntries(lista.map(([k]) => [k, actuales[k] ?? 'NA'])) as Record<K, EstadoComponente>;
      const cuerpo: CabeceraEvaluacion = {
        ...c,
        condiciones: { ...c.condiciones, cie: c.condiciones.cie?.trim() || null, fechaEvaluacion: fecha || null, detalleCondicion: c.condiciones.detalleCondicion?.trim() || null },
        estadoComponentes: { indicador: completar(COMPONENTES_INDICADOR, c.estadoComponentes.indicador), plataforma: completar(COMPONENTES_PLATAFORMA, c.estadoComponentes.plataforma) },
        celdas:
          reglaCeldas.modo === 'ninguna'
            ? []
            : filasCelda
                .slice(0, reglaCeldas.n)
                .map((x, i) => (reglaCeldas.modo === 'fija' && !x.celda.trim() ? { ...x, celda: String(i + 1) } : x))
                .filter((x) => x.senalEnVacio.trim() || x.balanceo.trim() || x.aislamiento.trim() || (reglaCeldas.modo === 'libre' && x.celda.trim())),
        tipoEquipo: tipo,
        cantidadCeldas,
        detalleResultado: c.detalleResultado?.trim() || null,
        resumenResultado: c.resumenResultado?.trim() || null,
        recomendaciones: c.recomendaciones?.trim() || null,
      };
      const r = await guardarCabeceraEvaluacionOEncolar(w.sesion.token, w.datosCola, cuerpo);
      if (r.estado === 'en_telefono') setMensaje({ tipo: 'info', texto: r.mensaje });
      router.back();
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e instanceof Error ? e.message : 'No se pudo guardar la cabecera del informe.' });
    } finally {
      setGuardando(false);
    }
  }

  return (
    <MarcoEvaluacionEquipo titulo="Cabecera del Informe" subtitulo={t ? `${tituloEquipoEvaluacion(t.equipo)} · ${t.evaluacion.numeroEvaluacion}` : null}>
      {w.cargando ? (
        <ActivityIndicator color={colores.primario} style={{ marginTop: 40 }} />
      ) : w.error || !t ? (
        <Aviso tipo="error" mensaje={w.error ?? 'No se encontró el equipo.'} />
      ) : (
        <>
          <View style={estilos.info}>
            <Ionicons name="document-text-outline" size={20} color={colores.primario} />
            <Text style={estilos.infoTexto}>Informe de Evaluación del equipo. Para que la etapa quede conforme completa las condiciones iniciales, el detalle y el resumen del resultado.</Text>
          </View>
          {!editable && (
            <View style={{ marginTop: 12 }}>
              <Aviso mensaje="Para editar la cabecera la evaluación debe estar en ejecución y el equipo sin informe generado." />
            </View>
          )}
          {enTelefono && (
            <View style={{ marginTop: 12 }} testID="cabecera-en-telefono">
              <Aviso mensaje="Guardado en el teléfono · por enviar. Se envía solo cuando vuelva la señal." />
            </View>
          )}

          <TituloSeccion texto="CONDICIONES INICIALES" />
          <CampoEvaluacion etiqueta="CIE" valor={c.condiciones.cie ?? ''} onCambio={(v) => cambiarCondiciones({ cie: v.slice(0, 40) })} editable={editable} autoCapitalize="characters" testID="cabecera-cie" />
          <CampoEvaluacion etiqueta="Fecha de evaluación (aaaa-mm-dd) *" valor={c.condiciones.fechaEvaluacion ?? ''} onCambio={(v) => cambiarCondiciones({ fechaEvaluacion: v.slice(0, 10) })} editable={editable} keyboardType="numbers-and-punctuation" error={intento && !c.condiciones.fechaEvaluacion ? 'Indica la fecha.' : null} testID="cabecera-fecha" />
          <View style={estilos.siNo}>
            <SiNo rotulo="Fuente" valor={c.condiciones.fuente} onCambio={(v) => cambiarCondiciones({ fuente: v })} editable={editable} />
            <SiNo rotulo="Enciende" valor={c.condiciones.enciende} onCambio={(v) => cambiarCondiciones({ enciende: v })} editable={editable} />
            <SiNo rotulo="Pesa" valor={c.condiciones.pesa} onCambio={(v) => cambiarCondiciones({ pesa: v })} editable={editable} />
          </View>
          <CampoEvaluacion etiqueta="Detalle de la condición" valor={c.condiciones.detalleCondicion ?? ''} onCambio={(v) => cambiarCondiciones({ detalleCondicion: v.slice(0, MAX_TEXTO_LARGO) })} largo editable={editable} testID="cabecera-condicion" />

          <TituloSeccion texto="INDICADOR · B BUENO · R REGULAR · M MALO" />
          <View style={estilos.tarjeta}>
            {COMPONENTES_INDICADOR.map(([clave, nombre], i) => (
              <FilaComponente key={clave} nombre={nombre} valor={c.estadoComponentes.indicador[clave] ?? 'NA'} onCambio={(v) => cambiarComponente('indicador', clave, v)} editable={editable} separador={i > 0} />
            ))}
          </View>

          <TituloSeccion texto="PLATAFORMA" />
          <View style={estilos.tarjeta}>
            {COMPONENTES_PLATAFORMA.map(([clave, nombre], i) => (
              <FilaComponente key={clave} nombre={nombre} valor={c.estadoComponentes.plataforma[clave] ?? 'NA'} onCambio={(v) => cambiarComponente('plataforma', clave, v)} editable={editable} separador={i > 0} />
            ))}
          </View>

          <TituloSeccion texto="TIPO DE EQUIPO" />
          <TipoEquipoEvaluacion
            tipo={tipo}
            cantidadCeldas={cantidadCeldas}
            onTipo={(v) => cambiar({ tipoEquipo: v, cantidadCeldas: cantidadCeldasEfectiva(v, cantidadCeldas) })}
            onCantidadCeldas={(n) => cambiar({ tipoEquipo: tipo, cantidadCeldas: n })}
            editable={editable}
            ayuda="Según el tipo se piden más o menos celdas de carga."
          />

          {reglaCeldas.modo !== 'ninguna' && <TituloSeccion texto="CELDAS" />}
          {reglaCeldas.modo === 'ninguna' && <Text style={estilos.sinCeldas}>Este tipo de equipo no lleva celdas de carga.</Text>}
          {filasCelda.map((x, i) => (
            <View key={i} style={[estilos.tarjeta, { marginBottom: 10 }]}>
              <View style={estilos.celdaCabecera}>
                <Text style={estilos.celdaTitulo}>Celda {i + 1}</Text>
                {editable && reglaCeldas.modo === 'libre' && (
                  <Pressable onPress={() => cambiar({ celdas: c.celdas.filter((_, j) => j !== i) })} hitSlop={10} accessibilityLabel="Quitar celda">
                    <Ionicons name="remove-circle-outline" size={22} color={colores.error} />
                  </Pressable>
                )}
              </View>
              <CampoEvaluacion etiqueta="Celda" valor={x.celda} onCambio={(v) => cambiarCelda(i, { celda: v.slice(0, 40) })} editable={editable} testID={`celda-${i}`} />
              <CampoEvaluacion etiqueta="Señal en vacío" valor={x.senalEnVacio} onCambio={(v) => cambiarCelda(i, { senalEnVacio: v.slice(0, 40) })} editable={editable} />
              <CampoEvaluacion etiqueta="Balanceo" valor={x.balanceo} onCambio={(v) => cambiarCelda(i, { balanceo: v.slice(0, 40) })} editable={editable} />
              <CampoEvaluacion etiqueta="Aislamiento" valor={x.aislamiento} onCambio={(v) => cambiarCelda(i, { aislamiento: v.slice(0, 40) })} editable={editable} />
            </View>
          ))}
          {editable && reglaCeldas.modo === 'libre' && c.celdas.length < MAX_CELDAS && (
            <Pressable onPress={() => cambiar({ celdas: [...c.celdas, { celda: '', senalEnVacio: '', balanceo: '', aislamiento: '' }] })} style={estilos.agregar} accessibilityRole="button" testID="agregar-celda">
              <Ionicons name="add-circle-outline" size={20} color={colores.primario} />
              <Text style={estilos.agregarTexto}>Agregar celda</Text>
            </Pressable>
          )}

          {(t?.ensayos?.observaciones?.length ?? 0) > 0 && (
            <View style={estilos.observaciones} testID="observaciones-automaticas">
              <Text style={estilos.observacionesTitulo}>OBSERVACIONES AUTOMÁTICAS DE LOS ENSAYOS</Text>
              <Text style={estilos.observacionesAyuda}>Quedan en el informe solas; no hace falta repetirlas en el detalle ni en el resumen.</Text>
              {t?.ensayos?.observaciones?.map((o) => (
                <Text key={o} style={estilos.observacionesTexto}>
                  • {o}
                </Text>
              ))}
            </View>
          )}

          <TituloSeccion texto="RESULTADO" />
          <CampoEvaluacion
            etiqueta="Tiempo de ejecución (minutos)"
            valor={c.tiempoEjecucionMin === null ? '' : String(c.tiempoEjecucionMin)}
            onCambio={(v) => cambiar({ tiempoEjecucionMin: v.trim() === '' ? null : leerNumero(v) })}
            keyboardType="number-pad"
            editable={editable}
            testID="cabecera-tiempo"
          />
          <CampoEvaluacion
            etiqueta="Detalle del resultado de la evaluación realizada"
            valor={c.detalleResultado ?? ''}
            onCambio={(v) => cambiar({ detalleResultado: v.slice(0, MAX_TEXTO_LARGO) })}
            largo
            contador={MAX_TEXTO_LARGO}
            editable={editable}
            testID="cabecera-detalle"
          />
          <CampoEvaluacion
            etiqueta="Resumen del resultado (visible en el presupuesto)"
            valor={c.resumenResultado ?? ''}
            onCambio={(v) => cambiar({ resumenResultado: v.slice(0, MAX_TEXTO_LARGO) })}
            largo
            contador={MAX_TEXTO_LARGO}
            editable={editable}
            testID="cabecera-resumen"
          />
          <CampoEvaluacion etiqueta="Recomendaciones para la próxima intervención" valor={c.recomendaciones ?? ''} onCambio={(v) => cambiar({ recomendaciones: v.slice(0, MAX_TEXTO_LARGO) })} largo contador={MAX_TEXTO_LARGO} editable={editable} testID="cabecera-recomendaciones" />

          {intento && faltan.length > 0 && (
            <View style={{ marginTop: 12 }}>
              <Aviso mensaje={`Se guarda como borrador. Para dejar la etapa conforme falta: ${faltan.join(', ')}.`} />
            </View>
          )}
          {!!mensaje && (
            <View style={{ marginTop: 12 }} testID="mensaje-cabecera-evaluacion">
              <Aviso tipo={mensaje.tipo} mensaje={mensaje.texto} />
            </View>
          )}
          <View style={{ marginTop: 18, gap: 12 }}>
            <Boton titulo="Guardar" onPress={() => void guardar()} cargando={guardando} deshabilitado={!editable} />
            <Boton titulo="Cancelar" variante="secundario" onPress={() => router.back()} />
          </View>
        </>
      )}
    </MarcoEvaluacionEquipo>
  );
}

function SiNo(props: { rotulo: string; valor: boolean | null; onCambio: (v: boolean) => void; editable: boolean }) {
  return (
    <View style={estilos.siNoCaja}>
      <Text style={estilos.siNoRotulo}>{props.rotulo} *</Text>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {[true, false].map((v) => (
          <Pressable
            key={String(v)}
            onPress={() => props.editable && props.onCambio(v)}
            style={[estilos.chip, props.valor === v && estilos.chipActivo]}
            accessibilityRole="radio"
            accessibilityState={{ selected: props.valor === v }}
            accessibilityLabel={`${props.rotulo}: ${v ? 'Sí' : 'No'}`}
          >
            <Text style={[estilos.chipTexto, props.valor === v && { color: colores.blanco }]}>{v ? 'Sí' : 'No'}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function FilaComponente(props: { nombre: string; valor: EstadoComponente; onCambio: (v: EstadoComponente) => void; editable: boolean; separador: boolean }) {
  return (
    <View style={[estilos.filaComp, props.separador && { borderTopWidth: 1, borderTopColor: '#EEF2F7' }]}>
      <Text style={estilos.compNombre}>{props.nombre}</Text>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {ESTADOS_COMPONENTE.map((o) => (
          <Pressable
            key={o.valor}
            onPress={() => props.editable && props.onCambio(o.valor)}
            style={[estilos.chip, props.valor === o.valor && estilos.chipActivo]}
            accessibilityRole="radio"
            accessibilityState={{ selected: props.valor === o.valor }}
            accessibilityLabel={`${props.nombre}: ${o.texto}`}
          >
            <Text style={[estilos.chipTexto, props.valor === o.valor && { color: colores.blanco }]}>{o.texto}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  observaciones: { marginTop: 16, backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FCA5A5', borderRadius: radios.tarjeta, padding: 14, gap: 6 },
  observacionesTitulo: { color: colores.rojoEtiquetaTexto, fontWeight: '800', fontSize: 13, letterSpacing: 0.4 },
  observacionesAyuda: { color: colores.rojoEtiquetaTexto, fontSize: 13, lineHeight: 18 },
  observacionesTexto: { color: colores.titulo, fontSize: 14, lineHeight: 20 },
  info: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: colores.primarioSuave, borderRadius: radios.tarjeta, padding: 14 },
  infoTexto: { flex: 1, color: colores.titulo, fontSize: 14 },
  tarjeta: { backgroundColor: colores.tarjeta, borderRadius: radios.tarjeta, borderWidth: 1, borderColor: colores.bordeSuave, paddingHorizontal: 12, paddingVertical: 4 },
  siNo: { marginTop: 16, gap: 10 },
  siNoCaja: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  siNoRotulo: { fontSize: 16, fontWeight: '700', color: colores.titulo },
  filaComp: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, gap: 8 },
  compNombre: { flex: 1, fontSize: 15, color: colores.texto },
  chip: { minWidth: 40, alignItems: 'center', borderWidth: 1, borderColor: colores.borde, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: colores.blanco },
  chipActivo: { backgroundColor: colores.primario, borderColor: colores.primario },
  chipTexto: { fontSize: 13.5, fontWeight: '700', color: colores.titulo },
  celdaCabecera: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8 },
  celdaTitulo: { fontSize: 14, fontWeight: '800', color: colores.textoSecundario },
  sinCeldas: { color: colores.textoSecundario, fontSize: 13.5, marginTop: 14 },
  agregar: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  agregarTexto: { color: colores.primario, fontWeight: '700', fontSize: 14.5 },
});

/**
 * Las pantallas de (tabs) quedan montadas: al abrir otro equipo de la misma evaluación el componente se reutiliza con otros parámetros. La `key` por evaluación y
 * equipo lo remonta y descarta lo que el técnico tenía a medio editar del equipo anterior (cada equipo se evalúa por separado).
 */
export default function PantallaEvaluacionCabecera() {
  const params = useLocalSearchParams<{ id?: string; equipo?: string }>();
  return <PantallaEvaluacionCabeceraContenido key={`${params.id ?? ''}|${params.equipo ?? ''}`} />;
}
