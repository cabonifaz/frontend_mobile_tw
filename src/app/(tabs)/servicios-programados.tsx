import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { nombreDeCodigo, obtenerCatalogo } from '@/api/catalogos';
import { obtenerEvaluaciones, type Evaluacion } from '@/api/evaluaciones';
import { fijarVisita } from '@/api/visita';
import { obtenerServiciosProgramadosConRespaldo, type FiltroServicios, type ServicioProgramado } from '@/api/servicios';
import { Aviso } from '@/componentes/Aviso';
import { EncabezadoApp } from '@/componentes/EncabezadoApp';
import { TarjetaEvaluacion } from '@/componentes/TarjetaEvaluacion';
import { TarjetaServicio } from '@/componentes/TarjetaServicio';
import { useAccionesEvaluaciones } from '@/hooks/useAccionesEvaluaciones';
import { useConsulta } from '@/hooks/useConsulta';
import { useDiseno } from '@/hooks/useDiseno';
import { useSesion } from '@/sesion/SesionContext';
import { colores, radios } from '@/tema/colores';
import { contarServicios, etiquetaDia, fechaLimaHoy, filtrarServicios, textoServicios } from '@/utilidades/agenda';
import { aplicarAccionesPendientes, buscarEvaluaciones, contarEvaluaciones, filtrarEvaluaciones, ordenarEvaluaciones, sumarContadores } from '@/utilidades/evaluaciones';

/**
 * HU-03 — Agenda de Servicios Programados.
 *  - Buscador por N° de RQ, OS, OM o cliente (lo resuelve el back, 400 ms después de dejar de escribir).
 *  - Filtros Todos, Hoy y Pendientes con su contador. Se pide la lista completa una vez y los filtros y contadores salen de
 *    ella (src/utilidades/agenda.ts): cambiar de filtro es instantáneo y el número siempre coincide con lo que se ve.
 *    Si hay un servicio en campo (en ruta, en ejecución o pausado) aparece además el filtro "En curso".
 *  - Tarjetas con cliente, fecha/hora, RQ y OS, objetivos, responsable/lugar, estado LISTO / PENDIENTE / BLOQUEADO e
 *    indicadores (cliente confirmado, SSOMA, alerta predictiva). El detalle de un servicio BLOQUEADO queda deshabilitado.
 *  - El estado sale de la confirmación del cliente y de la fecha programada en la intranet (HU-36/38): PENDIENTE hasta que el cliente acepta (o si es de una
 *    fecha posterior), LISTO cuando aceptó y llegó el día del servicio, y BLOQUEADO si hay un bloqueo. Si se reprograma la fecha, cambia solo.
 *  - «Todos» ordena del servicio más reciente al más antiguo.
 * M18: las evaluaciones de Servicio Técnico del técnico (responsable o apoyo) salen arriba como tarjetas moradas (en curso primero, luego por fecha), respetan los filtros
 *    y la búsqueda (por N° de evaluación, RQ o cliente, local) y suman a los contadores. Se abren en `/evaluacion`; iniciar y finalizar funcionan sin señal.
 *    Si solo falla la carga de evaluaciones, la lista de OS no se cae.
 * Se abre desde el menú: "Servicios Programados", "Ruta del Día" (filtro Hoy) o el banner "Próximo Hit".
 */
const filtrosBase: { id: FiltroServicios; texto: string }[] = [
  { id: 'todos', texto: 'Todos' },
  { id: 'hoy', texto: 'Hoy' },
  { id: 'pendientes', texto: 'Pendientes' },
];
const filtroEnCurso = { id: 'en_ejecucion' as const, texto: 'En curso' };

const esFiltro = (v: unknown): v is FiltroServicios =>
  v === 'todos' || v === 'hoy' || v === 'pendientes' || v === 'en_ejecucion';

const vacios: Record<FiltroServicios, { titulo: string; texto: string }> = {
  todos: { titulo: 'No tienes servicios aquí', texto: 'Cuando te asignen un servicio aparecerá en esta lista.' },
  hoy: { titulo: 'No tienes servicios para hoy', texto: 'Los servicios programados para hoy aparecerán aquí.' },
  pendientes: {
    titulo: 'No tienes servicios pendientes',
    texto: 'Aquí verás los servicios que esperan la confirmación del cliente o que son de una fecha posterior a hoy.',
  },
  en_ejecucion: { titulo: 'No tienes servicios en curso', texto: 'Cuando salgas a un servicio aparecerá aquí.' },
};

export default function PantallaServiciosProgramados() {
  const { sesion } = useSesion();
  const usuario = sesion?.usuario;
  const d = useDiseno();

  // El filtro inicial puede venir del menú (?filtro=hoy). Si la persona elige otro, se respeta
  // mientras no vuelva a entrar con otro filtro desde el menú.
  const params = useLocalSearchParams<{ filtro?: string }>();
  const filtroDelMenu: FiltroServicios = esFiltro(params.filtro) ? params.filtro : 'todos';
  const [eleccion, setEleccion] = useState<{ desde: FiltroServicios; filtro: FiltroServicios } | null>(null);
  const filtro = eleccion && eleccion.desde === filtroDelMenu ? eleccion.filtro : filtroDelMenu;

  // Búsqueda: se consulta 400 ms después de dejar de escribir
  const [texto, setTexto] = useState('');
  const [busqueda, setBusqueda] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setBusqueda(texto.trim()), 400);
    return () => clearTimeout(t);
  }, [texto]);

  // Siempre se pide "todos": los filtros y contadores se calculan aquí, sobre la misma lista.
  const { datos, cargando, recargando, error, recargar } = useConsulta(
    async (token) => {
      const [servicios, cargos] = await Promise.all([
        obtenerServiciosProgramadosConRespaldo(token, usuario?.idUsuario ?? 0, busqueda),
        obtenerCatalogo(token, 'CARGO_USUARIO'),
      ]);
      return { servicios, cargos };
    },
    busqueda,
  );

  // Evaluaciones (M18): se piden aparte y una sola vez (la búsqueda se resuelve aquí). Si falla su carga, la agenda de OS sigue igual.
  const evaluacionesConsulta = useConsulta(async (token): Promise<Evaluacion[]> => {
    try {
      return await obtenerEvaluaciones(token, usuario?.idUsuario ?? 0);
    } catch {
      return [];
    }
  });
  const recargarEvaluaciones = evaluacionesConsulta.recargar;
  const primeraVez = useRef(true);
  useFocusEffect(
    useCallback(() => {
      // Al volver del detalle de una evaluación se relee (iniciada, finalizada o reprogramada)
      if (primeraVez.current) {
        primeraVez.current = false;
        return;
      }
      void recargarEvaluaciones();
    }, [recargarEvaluaciones]),
  );
  const accionesPendientes = useAccionesEvaluaciones(usuario?.idUsuario);
  const recargarTodo = useCallback(async () => {
    await Promise.all([recargar(), recargarEvaluaciones()]);
  }, [recargar, recargarEvaluaciones]);

  const cargo = nombreDeCodigo(datos?.cargos, usuario?.cargo) ?? usuario?.cargo ?? 'Técnico de Campo';
  const hoy = fechaLimaHoy();
  const todos: ServicioProgramado[] = useMemo(() => datos?.servicios ?? [], [datos]);
  const evaluacionesTodas = useMemo(
    () => buscarEvaluaciones(aplicarAccionesPendientes(evaluacionesConsulta.datos ?? [], accionesPendientes), busqueda),
    [evaluacionesConsulta.datos, accionesPendientes, busqueda],
  );
  const contadores = useMemo(() => sumarContadores(contarServicios(todos, hoy), contarEvaluaciones(evaluacionesTodas, hoy)), [todos, evaluacionesTodas, hoy]);
  const servicios = useMemo(() => filtrarServicios(todos, filtro, hoy), [todos, filtro, hoy]);
  const evaluaciones = useMemo(() => ordenarEvaluaciones(filtrarEvaluaciones(evaluacionesTodas, filtro, hoy)), [evaluacionesTodas, filtro, hoy]);
  const totalVisible = servicios.length + evaluaciones.length;

  const mostrarEnCurso = contadores.enCurso > 0 || filtro === 'en_ejecucion';
  const filtros = mostrarEnCurso ? [...filtrosBase, filtroEnCurso] : filtrosBase;
  const cantidadDe = (id: FiltroServicios) =>
    id === 'todos' ? contadores.todos : id === 'hoy' ? contadores.hoy : id === 'pendientes' ? contadores.pendientes : contadores.enCurso;

  async function verDetalle(s: ServicioProgramado) {
    // Cada fila de una OS por visitas es una visita distinta: la app trabaja sobre la que se toca
    await fijarVisita(s.idOs, s.idProgramacion ?? null);
    router.push({ pathname: '/detalle-servicio', params: { id: String(s.idOs) } });
  }

  return (
    <SafeAreaView style={estilos.area} edges={['top']}>
      <EncabezadoApp nombre={usuario?.nombre ?? ''} apellido={usuario?.apellido} subtitulo={`${usuario?.nombre ?? ''} · ${cargo}`} />

      <ScrollView
        contentContainerStyle={[estilos.contenido, { paddingHorizontal: d.margen, maxWidth: d.anchoMaximo }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={recargando || evaluacionesConsulta.recargando} onRefresh={recargarTodo} colors={[colores.primario]} />}
      >
        <View style={estilos.tituloFila}>
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Volver al menú">
            <Ionicons name="arrow-back" size={24} color={colores.titulo} />
          </Pressable>
          <Text style={estilos.titulo} accessibilityRole="header">
            Servicios Programados
          </Text>
        </View>
        <Text style={estilos.subtitulo}>Agenda técnica asignada</Text>

        <View style={estilos.buscador}>
          <Ionicons name="search" size={20} color={colores.textoTenue} />
          <TextInput
            value={texto}
            onChangeText={setTexto}
            placeholder="Buscar por RQ, OS, OM o cliente"
            placeholderTextColor={colores.placeholder}
            style={estilos.buscadorTexto}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={100}
            returnKeyType="search"
            testID="buscador-servicios"
          />
          {!!texto && (
            <Pressable onPress={() => setTexto('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Limpiar búsqueda">
              <Ionicons name="close-circle" size={18} color={colores.textoTenue} />
            </Pressable>
          )}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={estilos.filtros}>
          {filtros.map((f) => {
            const activo = f.id === filtro;
            const cantidad = cargando ? null : cantidadDe(f.id);
            return (
              <Pressable
                key={f.id}
                onPress={() => setEleccion({ desde: filtroDelMenu, filtro: f.id })}
                accessibilityRole="tab"
                accessibilityLabel={cantidad === null ? f.texto : `${f.texto}, ${textoServicios(cantidad)}`}
                accessibilityState={{ selected: activo }}
                style={[estilos.filtro, activo && estilos.filtroActivo]}
                testID={`filtro-${f.id}`}
              >
                <Text style={[estilos.filtroTexto, activo && estilos.filtroTextoActivo]}>
                  {f.texto}
                  {cantidad !== null && <Text style={estilos.filtroCantidad}> {cantidad}</Text>}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {filtro === 'hoy' && !cargando && !error && (
          <Text style={estilos.diaHoy} testID="dia-hoy">
            {etiquetaDia(hoy)} · {textoServicios(totalVisible)}
          </Text>
        )}

        {cargando ? (
          <ActivityIndicator color={colores.primario} style={{ marginTop: 32 }} />
        ) : error ? (
          <Aviso tipo="error" mensaje={error} />
        ) : totalVisible === 0 ? (
          <View style={estilos.vacio}>
            <Ionicons name="calendar-clear-outline" size={40} color={colores.textoTenue} />
            <Text style={estilos.vacioTitulo}>{busqueda ? 'Sin resultados' : vacios[filtro].titulo}</Text>
            <Text style={estilos.vacioTexto}>
              {busqueda ? `No hay servicios que coincidan con "${busqueda}".` : vacios[filtro].texto}
            </Text>
          </View>
        ) : (
          <View style={{ gap: 16 }}>
            {evaluaciones.map((e) => (
              <TarjetaEvaluacion
                key={`ev-${e.idEvaluacion}`}
                evaluacion={e}
                onAbrir={() => router.push({ pathname: '/evaluacion', params: { id: String(e.idEvaluacion) } })}
              />
            ))}
            {servicios.map((s) => (
              <TarjetaServicio key={`${s.idOs}-${s.idProgramacion ?? ''}`} servicio={s} onVerDetalle={() => void verDetalle(s)} />
            ))}
            {filtro === 'pendientes' && (
              <View style={estilos.nota} testID="nota-pendientes">
                <Ionicons name="information-circle-outline" size={20} color={colores.azulTexto} />
                <Text style={estilos.notaTexto}>Pendiente: el servicio está programado para una fecha posterior. Desde su día pasa a Listo.</Text>
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const estilos = StyleSheet.create({
  area: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 16, paddingBottom: 28, maxWidth: 520, width: '100%', alignSelf: 'center' },
  tituloFila: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  titulo: { fontSize: 24, fontWeight: '700', color: colores.titulo, flexShrink: 1 },
  subtitulo: { fontSize: 15, color: colores.textoSecundario, marginTop: 4, marginBottom: 16, marginLeft: 34 },
  buscador: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colores.tarjeta,
    borderWidth: 1,
    borderColor: colores.borde,
    borderRadius: radios.campo,
    paddingHorizontal: 14,
    minHeight: 48,
  },
  buscadorTexto: { flex: 1, minWidth: 0, fontSize: 15, color: colores.texto, paddingVertical: 10 },
  filtros: { gap: 10, paddingVertical: 14 },
  filtro: {
    borderWidth: 1,
    borderColor: colores.borde,
    backgroundColor: colores.tarjeta,
    borderRadius: 22,
    paddingHorizontal: 20,
    paddingVertical: 9,
  },
  filtroActivo: { backgroundColor: colores.primarioOscuro, borderColor: colores.primarioOscuro },
  filtroTexto: { fontSize: 15, fontWeight: '500', color: colores.titulo },
  filtroCantidad: { fontWeight: '700' },
  filtroTextoActivo: { color: colores.blanco, fontWeight: '700' },
  diaHoy: { fontSize: 14, color: colores.textoSecundario, marginBottom: 12 },
  nota: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 14,
    borderRadius: radios.campo,
    backgroundColor: colores.azulFondo,
  },
  notaTexto: { flex: 1, fontSize: 14, lineHeight: 20, color: colores.azulTexto },
  vacio: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 20 },
  vacioTitulo: { fontSize: 17, fontWeight: '700', color: colores.titulo, marginTop: 12 },
  vacioTexto: { fontSize: 14, color: colores.textoSecundario, textAlign: 'center', marginTop: 6, lineHeight: 20 },
});
