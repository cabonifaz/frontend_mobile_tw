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
import { useDescargaDelDia } from '@/hooks/useDescargaDelDia';
import { usePendientesTotales } from '@/hooks/usePendientesTotales';
import { useSesion } from '@/sesion/SesionContext';
import { colores, radios } from '@/tema/colores';

/**
 * Configuraciones (Perfil › Configuraciones). Por ahora tiene un solo bloque: «Trabajar sin señal» (contingencia).
 *  - «Descargar para trabajar sin señal» vuelve a bajar AHORA, sin esperar a que cambie la agenda, todo lo que la app necesita sin conexión (la misma descarga del día que corre sola:
 *    `prepararSinSenal` en api/descargaDelDia.ts) y muestra el avance y qué quedó descargado.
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

  const [descargando, setDescargando] = useState(false);
  const [progreso, setProgreso] = useState<ProgresoDescarga | null>(null);
  const [resultado, setResultado] = useState<ResultadoPreparacion | null>(null);
  const [, setRefresco] = useState(0);

  async function descargar() {
    if (descargando || !token || idUsuario <= 0) return;
    setDescargando(true);
    setResultado(null);
    setProgreso({ hecho: 0, total: 1, texto: 'Preparando la descarga…' });
    try {
      setResultado(await prepararSinSenal(token, idUsuario, setProgreso));
    } catch {
      setResultado({ estado: 'sin_senal' });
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
        <View style={estilos.cabeceraTarjeta}>
          <View style={estilos.icono} accessibilityElementsHidden>
            <Ionicons name="cloud-download-outline" size={24} color={colores.primario} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={estilos.tituloTarjeta}>Trabajar sin señal</Text>
            <Text style={estilos.detalle}>Descarga lo necesario para seguir trabajando en planta aunque no haya internet.</Text>
          </View>
        </View>

        <Fila etiqueta="Conexión" valor={enLinea ? 'En línea' : 'Sin conexión'} tono={enLinea ? 'ok' : 'alerta'} />
        <Fila
          etiqueta="Última descarga de hoy"
          valor={descarga ? `${descarga.hora} · ${descarga.ordenes} órdenes · ${descarga.equipos} equipos` : 'Aún no se descargó hoy'}
          tono={descarga ? (descarga.omitidos > 0 ? 'alerta' : 'ok') : 'alerta'}
        />
        <Fila etiqueta="Guardado en el teléfono por enviar" valor={porEnviar === 0 ? 'Nada pendiente' : `${porEnviar} registro${porEnviar === 1 ? '' : 's'}`} tono={porEnviar === 0 ? 'ok' : 'alerta'} ultima />

        <View style={{ gap: 10, marginTop: 14 }}>
          <Boton
            titulo={descarga ? 'Volver a descargar para trabajar sin señal' : 'Descargar para trabajar sin señal'}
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

          {resultado && <Resultado resultado={resultado} />}
        </View>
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
          La app también lo descarga sola al abrirla con señal y cuando cambia tu agenda; este botón sirve para asegurarte antes de salir. Lo descargado se borra al cerrar sesión.
        </Text>
      </View>
    </Pantalla>
  );
}

function Resultado({ resultado }: { resultado: ResultadoPreparacion }) {
  switch (resultado.estado) {
    case 'completa':
      return (
        <Aviso
          tipo="info"
          mensaje={`Listo a las ${resultado.marcador.hora}: ${resultado.marcador.ordenes} órdenes y ${resultado.marcador.equipos} equipos quedaron en el teléfono. Ya puedes trabajar sin señal.`}
        />
      );
    case 'parcial':
      return (
        <Aviso
          tipo="error"
          mensaje={`Se descargó casi todo (${resultado.marcador.ordenes} órdenes, ${resultado.marcador.equipos} equipos), pero ${resultado.marcador.omitidos} dato${resultado.marcador.omitidos === 1 ? '' : 's'} no se pudo bajar. Vuelve a intentarlo con mejor señal.`}
        />
      );
    case 'no_disponible':
      return <Aviso tipo="info" mensaje="La descarga no está disponible en el modo demo ni en la versión web." />;
    default:
      return <Aviso tipo="error" mensaje="No se pudo completar la descarga: se perdió la señal o no hay datos que bajar. Intenta de nuevo con conexión." />;
  }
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
  cabeceraTarjeta: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  icono: { width: 44, height: 44, borderRadius: 22, backgroundColor: colores.primarioSuave, alignItems: 'center', justifyContent: 'center' },
  tituloTarjeta: { fontSize: 18, fontWeight: '700', color: colores.titulo },
  detalle: { fontSize: 14, color: colores.textoSecundario, marginTop: 2, lineHeight: 20 },
  fila: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colores.bordeSuave },
  filaEtiqueta: { fontSize: 12, color: colores.textoTenue, letterSpacing: 0.4, textTransform: 'uppercase' },
  filaValor: { fontSize: 15, fontWeight: '600', marginTop: 2 },
  barra: { height: 10, borderRadius: 5, backgroundColor: colores.grisFondo, overflow: 'hidden' },
  barraRelleno: { height: 10, borderRadius: 5, backgroundColor: colores.primario },
  progresoTexto: { fontSize: 13, color: colores.textoSecundario },
  subtitulo: { fontSize: 16, fontWeight: '700', color: colores.titulo, marginBottom: 6 },
  nota: { fontSize: 13, lineHeight: 19, color: colores.textoSecundario, marginTop: 6, marginBottom: 6 },
  lista: { marginTop: 20, gap: 8 },
  item: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  itemTexto: { flex: 1, fontSize: 14, lineHeight: 20, color: colores.texto },
});
