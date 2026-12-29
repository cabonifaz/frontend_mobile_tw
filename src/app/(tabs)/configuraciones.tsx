import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { DIAS_ADELANTE, TOPE_EQUIPOS, TOPE_ORDENES, prepararSinSenal, type ProgresoDescarga, type ResultadoPreparacion } from '@/api/descargaDelDia';
import { Aviso } from '@/componentes/Aviso';
import { BotonEnviarAhora } from '@/componentes/BotonEnviarAhora';
import { Boton } from '@/componentes/Boton';
import { Pantalla } from '@/componentes/Pantalla';
import { useEstadoConexion } from '@/conexion/estadoConexion';
import { type EstadoDescarga } from '@/api/estadoDescarga';
import { useDescargaDelDia } from '@/hooks/useDescargaDelDia';
import { useEstadoDescarga } from '@/hooks/useEstadoDescarga';
import { usePendientesTotales } from '@/hooks/usePendientesTotales';
import { useSesion } from '@/sesion/SesionContext';
import { colores, radios } from '@/tema/colores';

/**
 * Configuraciones (Perfil › Configuraciones). Por ahora tiene un solo bloque: «Trabajar sin señal» (contingencia).
 *  - La descarga es AUTOMÁTICA (la app baja todo sola al abrirla con señal, al volver la señal y cuando cambia la agenda: `descargarDelDia`). Esta pantalla no la reemplaza:
 *  - La barra muestra qué porcentaje de lo necesario ya está guardado en el teléfono (`medirDescarga`, lee el respaldo local, sin consultar al servidor) y qué falta.
 *  - El botón es una ayuda extra: vuelve a bajar y VERIFICA que todo esté listo para trabajar sin señal (`prepararSinSenal`), con su avance, y dice si falta algo.
 *  - Muestra si hay conexión, cuándo fue la última descarga de hoy y cuántos registros siguen guardados en el teléfono por enviar («Enviar ahora»).
 */
const LO_QUE_SE_DESCARGA = [
  `Tu agenda: las órdenes de hoy, las que están en curso y las de los próximos ${DIAS_ADELANTE} días (hasta ${TOPE_ORDENES})`,
  `Objetivos y equipos de cada orden (hasta ${TOPE_EQUIPOS} equipos): trabajo, ensayos, cabecera del informe, fotos y correlativos`,
  'Checklist de salida, formatos, contactos y datos de llegada y demoras',
  'Procedimientos del Asistente IA y evaluaciones de Servicio Técnico',
  'Viáticos, conceptos de gasto y órdenes para rendir',
  'Tu jornada, el resumen del menú y los catálogos',
];

export default function PantallaConfiguraciones() {
  const { sesion } = useSesion();
  const idUsuario = sesion?.usuario.idUsuario ?? 0;
  const token = sesion?.token ?? '';
  const { enLinea } = useEstadoConexion();
  const descarga = useDescargaDelDia(idUsuario);
  const porEnviar = usePendientesTotales(idUsuario);
  const { estado, medir } = useEstadoDescarga(idUsuario);

  const [descargando, setDescargando] = useState(false);
  const [progreso, setProgreso] = useState<ProgresoDescarga | null>(null);
  const [resultado, setResultado] = useState<ResultadoPreparacion | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [verificado, setVerificado] = useState<EstadoDescarga | null>(null);
  const [, setRefresco] = useState(0);

  async function descargar() {
    if (descargando || !token || idUsuario <= 0) return;
    setDescargando(true);
    setResultado(null);
    setProgreso({ hecho: 0, total: 1, texto: 'Preparando la descarga…' });
    try {
      const r = await prepararSinSenal(token, idUsuario, setProgreso);
      setResultado(r);
      setVerificado(r.estado === 'completa' || r.estado === 'parcial' ? await medir() : null);
    } catch {
      setResultado({ estado: 'sin_senal' });
      setVerificado(null);
    } finally {
      setDescargando(false);
      setProgreso(null);
    }
  }

  const avance = progreso && progreso.total > 0 ? Math.round((progreso.hecho / progreso.total) * 100) : 0;

  return (
    <Pantalla conPestanas>
      <View style={estilos.barraTitulo}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.navigate('/perfil'))}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Volver"
        >
          <Ionicons name="arrow-back" size={24} color={colores.titulo} />
        </Pressable>
        <Text style={estilos.tituloPantalla} accessibilityRole="header">
          Configuraciones
        </Text>
      </View>

      <View style={estilos.tarjeta} testID="config-sin-senal">
        <Pressable
          onPress={() => setAbierto((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded: abierto }}
          accessibilityLabel={`Trabajar sin señal, ${estado ? `${estado.porcentaje}% listo` : 'revisando'}. ${abierto ? 'Toca para cerrar' : 'Toca para ver'}`}
          testID="config-sin-senal-cabecera"
          style={({ pressed }) => [estilos.cabeceraTarjeta, pressed && { opacity: 0.8 }]}
        >
          <View style={estilos.icono} accessibilityElementsHidden>
            <Ionicons name="cloud-download-outline" size={24} color={colores.primario} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={estilos.tituloTarjeta}>Trabajar sin señal</Text>
            <Text style={estilos.detalle}>
              {estado ? (estado.porcentaje >= 100 ? 'Todo listo en tu teléfono' : `${estado.porcentaje}% listo · falta ${estado.faltantes.length}`) : 'Revisando lo guardado…'}
            </Text>
          </View>
          {estado && <Text style={[estilos.porcentajeCabecera, { color: estado.porcentaje >= 100 ? colores.verde : estado.porcentaje >= 60 ? colores.primario : colores.naranja }]}>{estado.porcentaje}%</Text>}
          <Ionicons name={abierto ? 'chevron-up' : 'chevron-down'} size={22} color={colores.textoTenue} />
        </Pressable>

        {abierto && (
          <View style={{ marginTop: 4 }}>
            <Text style={estilos.nota}>La app baja sola lo necesario para trabajar en planta sin internet. Aquí ves cuánto ya está en tu teléfono.</Text>

            <BarraListo estado={estado} />

            <Fila etiqueta="Conexión" valor={enLinea ? 'En línea' : 'Sin conexión'} tono={enLinea ? 'ok' : 'alerta'} />
            <Fila
              etiqueta="Última descarga de hoy"
              valor={descarga ? `${descarga.hora} · ${descarga.ordenes} órdenes · ${descarga.equipos} equipos` : 'Aún no se descargó hoy'}
              tono={descarga ? (descarga.omitidos > 0 ? 'alerta' : 'ok') : 'alerta'}
            />
            <Fila etiqueta="Guardado en el teléfono por enviar" valor={porEnviar === 0 ? 'Nada pendiente' : `${porEnviar} registro${porEnviar === 1 ? '' : 's'}`} tono={porEnviar === 0 ? 'ok' : 'alerta'} ultima />

            <View style={{ gap: 10, marginTop: 14 }}>
              <Boton
                titulo={estado && estado.porcentaje >= 100 ? 'Verificar y actualizar' : 'Completar descarga'}
                onPress={() => void descargar()}
                cargando={descargando}
                deshabilitado={!enLinea}
              />
              {!enLinea && !descargando && <Aviso tipo="error" mensaje="Sin conexión: necesitas señal para descargar. Hazlo antes de salir a planta, con buena señal." />}

              {descargando && progreso && (
                <View style={{ gap: 6 }} accessibilityLiveRegion="polite" testID="config-progreso">
                  <View style={estilos.barra}>
                    <View style={[estilos.barraRelleno, { width: `${avance}%` }]} />
                  </View>
                  <Text style={estilos.progresoTexto}>
                    {avance}% · {progreso.texto}
                  </Text>
                </View>
              )}

              {resultado && <Resultado resultado={resultado} verificado={verificado} />}
            </View>

          {enLinea && porEnviar > 0 && (
            <View style={{ marginTop: 16 }}>
              <Text style={estilos.subtitulo}>Lo guardado en el teléfono</Text>
              <Text style={estilos.nota}>Lo que registraste sin señal se envía solo; también puedes enviarlo ahora.</Text>
              {token ? <BotonEnviarAhora token={token} idUsuario={idUsuario} onTerminado={() => setRefresco((n) => n + 1)} /> : null}
            </View>
          )}

          <View style={estilos.lista}>
            <Text style={estilos.subtitulo}>Qué se descarga</Text>
            {LO_QUE_SE_DESCARGA.map((t) => (
              <View key={t} style={estilos.item}>
                <Ionicons name="checkmark-circle-outline" size={18} color={colores.primario} style={{ marginTop: 1 }} />
                <Text style={estilos.itemTexto}>{t}</Text>
              </View>
            ))}
            <Text style={estilos.nota}>
              La descarga es automática: se hace sola al abrir la app con señal, al volver la señal y cuando cambia tu agenda. El botón es una ayuda extra para comprobar que todo esté listo antes de salir a planta. Lo descargado se borra al cerrar sesión.
            </Text>
          </View>
          </View>
        )}
      </View>

    </Pantalla>
  );
}

function Resultado({ resultado, verificado }: { resultado: ResultadoPreparacion; verificado: EstadoDescarga | null }) {
  switch (resultado.estado) {
    case 'completa':
    case 'parcial': {
      const m = resultado.marcador;
      // La verificación es lo que cuenta: lo que de verdad quedó guardado en el teléfono, no solo lo que el servidor respondió
      if (verificado && verificado.faltantes.length === 0) {
        return <Aviso tipo="info" mensaje={`Todo listo para trabajar sin señal (100%): ${m.ordenes} órdenes y ${m.equipos} equipos guardados en el teléfono a las ${m.hora}.`} />;
      }
      const faltan = verificado?.faltantes ?? [];
      const lista = faltan.slice(0, 4).join(', ');
      return (
        <Aviso
          tipo="error"
          mensaje={
            faltan.length > 0
              ? `Aún falta ${faltan.length === 1 ? '1 dato' : `${faltan.length} datos`} por guardar: ${lista}${faltan.length > 4 ? '…' : ''}. Intenta de nuevo con mejor señal; si sigue faltando, el servidor aún no lo entrega (por ejemplo, un equipo sin datos o bloqueado).`
              : `Se descargó casi todo, pero ${m.omitidos} dato${m.omitidos === 1 ? '' : 's'} no se pudo bajar. Vuelve a intentarlo con mejor señal.`
          }
        />
      );
    }
    case 'no_disponible':
      return <Aviso tipo="info" mensaje="La descarga no está disponible en el modo demo ni en la versión web." />;
    default:
      return <Aviso tipo="error" mensaje="No se pudo completar la descarga: se perdió la señal o no hay datos que bajar. Intenta de nuevo con conexión." />;
  }
}

/** Barra permanente: qué porcentaje de lo necesario para trabajar sin señal ya está guardado en el teléfono. */
function BarraListo({ estado }: { estado: EstadoDescarga | null }) {
  if (!estado) {
    return (
      <View style={estilos.bloqueBarra}>
        <Text style={estilos.filaEtiqueta}>Listo para trabajar sin señal</Text>
        <Text style={estilos.progresoTexto}>Revisando lo guardado en el teléfono…</Text>
      </View>
    );
  }
  const completo = estado.porcentaje >= 100;
  const color = completo ? colores.verde : estado.porcentaje >= 60 ? colores.primario : colores.naranja;
  return (
    <View style={estilos.bloqueBarra} testID="config-listo">
      <View style={estilos.cabeceraBarra}>
        <Text style={estilos.filaEtiqueta}>Listo para trabajar sin señal</Text>
        <Text style={[estilos.porcentaje, { color }]}>{estado.porcentaje}%</Text>
      </View>
      <View style={estilos.barra} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: estado.porcentaje }}>
        <View style={[estilos.barraRelleno, { width: `${estado.porcentaje}%`, backgroundColor: color }]} />
      </View>
      <Text style={estilos.progresoTexto}>
        {estado.listos} de {estado.total} recursos guardados en el teléfono
        {estado.total > 0 ? ` · generales ${estado.general.listos}/${estado.general.total}` : ''}
        {estado.ordenes.total > 0 ? ` · órdenes ${estado.ordenes.listos}/${estado.ordenes.total}` : ''}
        {estado.equipos.total > 0 ? ` · equipos ${estado.equipos.listos}/${estado.equipos.total}` : ''}
      </Text>
      {!completo && estado.faltantes.length > 0 && (
        <Text style={estilos.faltan} numberOfLines={3}>
          Falta: {estado.faltantes.slice(0, 3).join(', ')}
          {estado.faltantes.length > 3 ? ` y ${estado.faltantes.length - 3} más` : ''}
        </Text>
      )}
    </View>
  );
}

function Fila({ etiqueta, valor, tono, ultima = false }: { etiqueta: string; valor: string; tono: 'ok' | 'alerta'; ultima?: boolean }) {
  return (
    <View style={[estilos.fila, ultima && { borderBottomWidth: 0 }]}>
      <Text style={estilos.filaEtiqueta}>{etiqueta}</Text>
      <Text style={[estilos.filaValor, { color: tono === 'ok' ? colores.verdeEtiquetaTexto : colores.amarilloTexto }]}>{valor}</Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  barraTitulo: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  tituloPantalla: { fontSize: 26, fontWeight: '700', color: colores.titulo },
  tarjeta: { backgroundColor: colores.tarjeta, borderRadius: radios.tarjeta, borderWidth: 1, borderColor: colores.bordeSuave, padding: 16 },
  cabeceraTarjeta: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  porcentajeCabecera: { fontSize: 18, fontWeight: '800' },
  icono: { width: 44, height: 44, borderRadius: 22, backgroundColor: colores.primarioSuave, alignItems: 'center', justifyContent: 'center' },
  tituloTarjeta: { fontSize: 18, fontWeight: '700', color: colores.titulo },
  detalle: { fontSize: 14, color: colores.textoSecundario, marginTop: 2, lineHeight: 20 },
  fila: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colores.bordeSuave },
  filaEtiqueta: { fontSize: 12, color: colores.textoTenue, letterSpacing: 0.4, textTransform: 'uppercase' },
  filaValor: { fontSize: 15, fontWeight: '600', marginTop: 2 },
  bloqueBarra: { gap: 6, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: colores.bordeSuave },
  cabeceraBarra: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  porcentaje: { fontSize: 22, fontWeight: '800' },
  faltan: { fontSize: 13, lineHeight: 18, color: colores.amarilloTexto },
  barra: { height: 10, borderRadius: 5, backgroundColor: colores.grisFondo, overflow: 'hidden' },
  barraRelleno: { height: 10, borderRadius: 5, backgroundColor: colores.primario },
  progresoTexto: { fontSize: 13, color: colores.textoSecundario },
  subtitulo: { fontSize: 16, fontWeight: '700', color: colores.titulo, marginBottom: 6 },
  nota: { fontSize: 13, lineHeight: 19, color: colores.textoSecundario, marginTop: 6, marginBottom: 6 },
  lista: { marginTop: 20, gap: 8 },
  item: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  itemTexto: { flex: 1, fontSize: 14, lineHeight: 20, color: colores.texto },
});
