import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ErrorApi } from '@/api/cliente';
import {
  leerInformeFisico,
  obtenerLecturaInformeFisico,
  tieneAntes,
  tieneEnsayos,
  tieneVariables,
  variablesPropuestas,
  type ContenidoInformeFisico,
  type LecturaInformeFisico,
  type Medicion,
} from '@/api/informeFisico';
import { useSesion } from '@/sesion/SesionContext';
import { colores, radios } from '@/tema/colores';
import { horaDe } from '@/utilidades/formato';

interface Props {
  idOs: number;
  idOsEquipo: number;
  /** Qué parte del informe se propone en esta pantalla. */
  modo: 'variables' | 'ensayos';
  /** El técnico puede editar (equipo en ejecución). Sin esto la tarjeta solo informa. */
  habilitado: boolean;
  /** Pone los valores leídos en el formulario (NO guarda: el técnico revisa y guarda). */
  onUsar: (c: ContenidoInformeFisico, medicion: Medicion) => void;
}

const num = (n: number | null | undefined) => (n === null || n === undefined ? '—' : String(n));

/**
 * «Datos del informe a mano»: la IA lee la foto del informe a mano (Registro fotográfico) y PROPONE los valores de esta pantalla. El técnico los revisa, corrige y guarda
 * como siempre. Muestra lo leído, los avisos (valores dudosos o descartados) y, si la hoja trae pesaje «Antes» y «Después», deja elegir cuál usar. Si se volvió a tomar la
 * foto, la lectura vieja no se puede usar hasta leer de nuevo. Se vuelve a consultar cada vez que se entra a la pantalla. Leer exige conexión; llenar a mano, no.
 */
export function LecturaInformeTarjeta({ idOs, idOsEquipo, modo, habilitado, onUsar }: Props) {
  const { sesion } = useSesion();
  const [lectura, setLectura] = useState<LecturaInformeFisico | null>(null);
  const [cargando, setCargando] = useState(true);
  const [leyendo, setLeyendo] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: 'error' | 'info'; texto: string } | null>(null);

  const [medicion, setMedicion] = useState<Medicion>('despues');

  // Las pantallas de la barra quedan montadas: se vuelve a consultar al entrar (puede haber una lectura nueva tras tomar la foto)
  useFocusEffect(
    useCallback(() => {
      let vigente = true;
      if (!sesion) return;
      obtenerLecturaInformeFisico(sesion.token, idOs, idOsEquipo)
        .then((l) => vigente && setLectura(l))
        .catch(() => undefined) // sin señal o sin lectura: la tarjeta ofrece leer
        .finally(() => vigente && setCargando(false));
      return () => {
        vigente = false;
      };
    }, [sesion, idOs, idOsEquipo]),
  );

  async function leer() {
    if (!sesion) return;
    setLeyendo(true);
    setMensaje(null);
    try {
      const r = await leerInformeFisico(sesion.token, idOs, idOsEquipo);
      setLectura(r.datos);
      setMensaje({ tipo: 'info', texto: r.mensaje });
    } catch (e) {
      const sinSenal = e instanceof ErrorApi && e.estadoHttp === 0;
      setMensaje({ tipo: 'error', texto: sinSenal ? 'Leer el informe necesita conexión. Llena los datos a mano o inténtalo con señal.' : e instanceof Error ? e.message : 'No se pudo leer el informe.' });
    } finally {
      setLeyendo(false);
    }
  }

  if (cargando) return null;

  const c = lectura?.contenido ?? null;
  const hay = c ? (modo === 'variables' ? tieneVariables(c) : tieneEnsayos(c)) : false;
  const puedeUsar = habilitado && lectura?.vigente !== false;

  return (
    <View style={estilos.tarjeta} testID={`lectura-informe-${modo}`}>
      <View style={estilos.cabecera}>
        <Ionicons name="document-text-outline" size={22} color={colores.primario} />
        <Text style={estilos.titulo}>Datos del informe a mano</Text>
        {!!c && <Text style={[estilos.pill, c.legibilidad === 'MALA' ? estilos.pillMala : null]}>{c.legibilidad}</Text>}
      </View>

      {!c ? (
        <Text style={estilos.texto}>Lee con IA lo que escribiste en el informe a mano (foto del Registro fotográfico) y úsalo para llenar esta pantalla.</Text>
      ) : !hay ? (
        <Text style={estilos.texto}>
          {modo === 'variables'
            ? 'En la foto del informe no se encontró temperatura ni humedad. Llénalas aquí, o escríbelas en la hoja, p. ej. «T 21,5 °C · HR 58 %», vuelve a tomar la foto y léela.'
            : 'La foto del informe no trae lecturas de ensayos legibles. Llénalas a mano.'}
        </Text>
      ) : modo === 'variables' ? (
        <ResumenVariables c={c} />
      ) : (
        <ResumenEnsayos c={c} medicion={medicion} onMedicion={setMedicion} />
      )}

      {!!lectura && !lectura.vigente && <Text style={estilos.alerta}>Volviste a tomar la foto del informe: léela de nuevo para usar los datos nuevos.</Text>}
      {!!c && hay && c.avisos.length > 0 && (
        <View style={{ marginTop: 6 }}>
          {c.avisos.slice(0, 4).map((a) => (
            <Text key={a} style={estilos.aviso}>
              • {a}
            </Text>
          ))}
        </View>
      )}
      {!!lectura?.leidoEn && <Text style={estilos.pie}>Leído {horaDe(lectura.leidoEn)} · revisa cada valor antes de guardar.</Text>}
      {!!mensaje && <Text style={mensaje.tipo === 'error' ? estilos.error : estilos.pie}>{mensaje.texto}</Text>}

      <View style={estilos.acciones}>
        {!!c && hay && (
          <Pressable
            onPress={() => onUsar(c, medicion)}
            disabled={!puedeUsar}
            style={[estilos.boton, !puedeUsar && { opacity: 0.5 }]}
            accessibilityRole="button"
            testID={`usar-informe-${modo}`}
          >
            <Ionicons name="download-outline" size={18} color={colores.blanco} />
            <Text style={estilos.botonTexto}>Usar estos datos</Text>
          </Pressable>
        )}
        <Pressable onPress={() => void leer()} disabled={leyendo} style={estilos.enlace} accessibilityRole="button" testID={`leer-informe-${modo}`}>
          {leyendo ? <ActivityIndicator color={colores.primario} /> : <Ionicons name="scan-outline" size={18} color={colores.primario} />}
          <Text style={estilos.enlaceTexto}>{leyendo ? 'Leyendo el informe…' : c ? 'Volver a leer' : 'Leer del informe'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function ResumenVariables({ c }: { c: ContenidoInformeFisico }) {
  const v = c.variables;
  const p = variablesPropuestas(c);
  return (
    <View style={{ marginTop: 6, gap: 2 }}>
      <Text style={estilos.texto}>
        Temperatura: <Text style={estilos.valor}>{num(v.temperaturaInicial)}</Text> inicial · <Text style={estilos.valor}>{num(v.temperaturaFinal)}</Text> final °C
      </Text>
      <Text style={estilos.texto}>
        Humedad: <Text style={estilos.valor}>{num(v.humedadInicial)}</Text> inicial · <Text style={estilos.valor}>{num(v.humedadFinal)}</Text> final %
      </Text>
      {!!v.procedencia && <Text style={estilos.texto}>Procedencia: {v.procedencia}</Text>}
      <Text style={estilos.nota}>
        Se usará {num(p.temperatura)} °C y {num(p.humedad)} % (la medición inicial; la final si la inicial no se leyó).
      </Text>
    </View>
  );
}

function ResumenEnsayos({ c, medicion, onMedicion }: { c: ContenidoInformeFisico; medicion: Medicion; onMedicion: (m: Medicion) => void }) {
  const e = c.ensayos;
  const conAntes = tieneAntes(c);
  const u = e.unidad ? ` ${e.unidad}` : '';
  return (
    <View style={{ marginTop: 6, gap: 2 }}>
      {!!e.patron && <Text style={estilos.texto}>Patrón: {e.patron}</Text>}
      <Text style={estilos.texto}>
        Pesaje: <Text style={estilos.valor}>{e.pesaje.length}</Text> {e.pesaje.length === 1 ? 'carga' : 'cargas'} · Excentricidad:{' '}
        <Text style={estilos.valor}>{e.excentricidad.length}</Text> {e.excentricidad.length === 1 ? 'carga' : 'cargas'}
        {e.formaPlato ? ` · plato ${e.formaPlato}` : ''}
      </Text>
      {e.pesaje.map((p, i) => (
        <Text key={`p${i}`} style={estilos.nota}>
          {i + 1}. L {num(p.carga)}
          {u} → {conAntes ? `antes ${num(p.indicacionAntes)} · después ${num(p.indicacion)}` : `I ${num(p.indicacion)}`}
        </Text>
      ))}
      {e.excentricidad.map((g, i) => (
        <Text key={`e${i}`} style={estilos.nota}>
          Excentricidad {num(g.carga)}
          {u}: {g.lecturas.map((l, j) => `${j + 1}) ${num(l)}`).join('  ')}
        </Text>
      ))}
      {conAntes && (
        <>
          <Text style={estilos.texto}>Indicación del pesaje que se usará:</Text>
          <View style={estilos.opciones}>
            {(['despues', 'antes'] as const).map((m) => (
              <Pressable
                key={m}
                onPress={() => onMedicion(m)}
                style={[estilos.opcion, medicion === m && estilos.opcionActiva]}
                accessibilityRole="radio"
                accessibilityState={{ selected: medicion === m }}
                testID={`informe-medicion-${m}`}
              >
                <Text style={[estilos.opcionTexto, medicion === m && { color: colores.blanco }]}>{m === 'despues' ? 'Después del ajuste' : 'Antes del ajuste'}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  tarjeta: { borderWidth: 1.5, borderColor: colores.primario, backgroundColor: colores.primarioSuave, borderRadius: radios.tarjeta, padding: 14, marginTop: 14 },
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  titulo: { flex: 1, fontSize: 16, fontWeight: '800', color: colores.titulo },
  pill: { fontSize: 11, fontWeight: '800', color: colores.verdeEtiquetaTexto, backgroundColor: colores.verdeEtiquetaFondo, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
  pillMala: { color: colores.rojoEtiquetaTexto, backgroundColor: colores.rojoEtiquetaFondo },
  texto: { fontSize: 14.5, color: colores.texto, lineHeight: 20, marginTop: 4 },
  valor: { fontWeight: '800', color: colores.titulo },
  nota: { fontSize: 13, color: colores.textoSecundario, lineHeight: 18 },
  alerta: { fontSize: 13.5, color: colores.amarilloTexto, fontWeight: '700', marginTop: 8 },
  aviso: { fontSize: 13, color: colores.amarilloTexto, lineHeight: 18 },
  pie: { fontSize: 12.5, color: colores.textoSecundario, marginTop: 8 },
  error: { fontSize: 13.5, color: colores.error, marginTop: 8, fontWeight: '600' },
  acciones: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, gap: 10, flexWrap: 'wrap' },
  boton: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colores.primario, borderRadius: radios.campo, paddingHorizontal: 14, paddingVertical: 10 },
  botonTexto: { color: colores.blanco, fontWeight: '800', fontSize: 15 },
  enlace: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 },
  enlaceTexto: { color: colores.primario, fontWeight: '700', fontSize: 15 },
  opciones: { flexDirection: 'row', gap: 8, marginTop: 6, flexWrap: 'wrap' },
  opcion: { borderWidth: 1.5, borderColor: colores.primario, borderRadius: radios.campo, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colores.blanco },
  opcionActiva: { backgroundColor: colores.primario },
  opcionTexto: { color: colores.primario, fontWeight: '700', fontSize: 13.5 },
});
