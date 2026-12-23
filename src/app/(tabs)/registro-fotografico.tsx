import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ErrorApi } from '@/api/cliente';
import { nombreDeCodigo, obtenerCatalogo } from '@/api/catalogos';
import { leerInformeFisico } from '@/api/informeFisico';
import { capturarEvidencia, comentarEvidencia, forzarEvidencia, obtenerEvidenciasConRespaldo, quitarFotoAdicional, urlArchivoEvidencia, type Evidencia, type Evidencias, type FotoAdicional } from '@/api/evidencias';
import { comentarCapturaPendiente, descartarCapturaPendiente, guardarCapturaPendiente, programarBajaAdicional, puedeGuardarSinConexion, puedeProgramarBaja, sincronizarEvidencias, type CapturaPendiente } from '@/api/colaEvidencias';
import { evaluarQrLocal } from '@/utilidades/qrEquipo';
import { horaRespaldo } from '@/api/respaldo';
import { Aviso } from '@/componentes/Aviso';
import { CamaraApp } from '@/componentes/CamaraApp';
import { CapturaEvidencia } from '@/componentes/CapturaEvidencia';
import { EncabezadoApp } from '@/componentes/EncabezadoApp';
import { ModalComentario } from '@/componentes/ModalComentario';
import { ModalQrRechazado } from '@/componentes/ModalQrRechazado';
import { ReproductorVideo } from '@/componentes/ReproductorVideo';
import { useBajasAdicionales, useCapturasPendientes } from '@/hooks/useCapturasPendientes';
import { useConsulta } from '@/hooks/useConsulta';
import { useDiseno } from '@/hooks/useDiseno';
import { useSesion } from '@/sesion/SesionContext';
import { colores, radios } from '@/tema/colores';
import { fechaCorta, horaDe } from '@/utilidades/formato';
import { ETIQUETA_EN_COLA, EVIDENCIA_ADICIONAL, VIDEO_ADICIONAL, estaCompleta, etiquetaEvidencia, siguientePagina, textoAdicionales, textoAvanceConCola, evidenciasSinCubrir, textoDuracion, textoEnCola, textoFaltan, textoForzadas, textoRetraso, tituloServicio, faltaInicial } from '@/utilidades/evidencias';

/**
 * HU-11 — Registro fotográfico y validación IA (con HU-12 evidencia forzada y HU-13 microvideo de encendido).
 *  - Panel de las 9 evidencias con su estado y el avance "N de 9 completas"; las fotos se toman solo con la cámara de la app y cada una la valida la IA.
 *  - HU-12: una toma rechazada se puede aceptar a la fuerza con un motivo escrito: queda FORZADA y, con "Ver detalles", se ve el motivo, el rechazo de la IA,
 *    quién la aceptó, cuándo y los intentos previos.
 *  - HU-13: "Encendido" es un microvideo de 3 a 5 s; el QR se lee con la cámara (que además guarda la foto de la etiqueta), debe ser el del equipo y si no coincide se puede forzar; el informe a mano admite varias hojas.
 *  - Fotos y videos adicionales (video de hasta 5 s): opcionales, sin IA, con comentario; no cuentan en las 9.
 *  - "Guardar y volver" se habilita con las 9 completas. Capturar sube el archivo y espera a la IA; sin señal la toma queda EN COLA en el teléfono
 *    (`colaEvidencias`), se envía sola al volver la conexión y NO cuenta como completa hasta que la IA la valide.
 */
export default function PantallaRegistroFotografico() {
  const { sesion } = useSesion();
  const usuario = sesion?.usuario;
  const d = useDiseno();
  const params = useLocalSearchParams<{ id?: string; equipo?: string }>();
  const idOs = Number(params.id);
  const idOsEquipo = Number(params.equipo);
  const valido = Number.isInteger(idOs) && idOs > 0 && Number.isInteger(idOsEquipo) && idOsEquipo > 0;

  const [panel, setPanel] = useState<Evidencias | null>(null);
  const [captura, setCaptura] = useState<{ evidencia: Evidencia; pagina: number } | null>(null);
  const [escaner, setEscaner] = useState(false);
  const [verificandoQr, setVerificandoQr] = useState(false);
  /** QR que no coincide con el equipo: se puede leer de nuevo o forzar. */
  const [qrRechazado, setQrRechazado] = useState<{ idEvidencia: number; motivo: string | null; leido: string | null } | null>(null);
  const [abierta, setAbierta] = useState<string | null>(null);
  /** Foto cuyo comentario se está escribiendo: ya subida (idEvidencia) o aún en el teléfono (idLocal). */
  const [comentando, setComentando] = useState<Comentable | null>(null);
  const [mensaje, setMensaje] = useState<{ tipo: 'error' | 'info'; texto: string } | null>(null);
  /** Video adicional que se está reproduciendo. */
  const [viendo, setViendo] = useState<FotoAdicional | null>(null);

  const { datos, cargando, recargando, error, recargar } = useConsulta(async (token) => {
    if (!valido) throw new ErrorApi('Servicio o equipo no válido.', 400, 1);
    const [r, cargos] = await Promise.all([
      obtenerEvidenciasConRespaldo(token, usuario?.idUsuario ?? 0, idOs, idOsEquipo),
      obtenerCatalogo(token, 'CARGO_USUARIO').catch(() => undefined),
    ]);
    return { evidencias: r.datos, sinConexion: r.sinConexion, guardadoEn: r.guardadoEn, cargos };
  }, `${params.id ?? ''}|${params.equipo ?? ''}`);

  const primeraVez = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (primeraVez.current) primeraVez.current = false;
      else void recargar();
    }, [recargar]),
  );

  // Tomas guardadas en el teléfono sin señal: esperan a la IA y no cuentan como completas
  const pendientes = useCapturasPendientes(usuario?.idUsuario, idOs, idOsEquipo);
  const enCola = new Set(pendientes.map((p) => p.codigo as string));
  // Fotos adicionales que el técnico quitó sin señal: se ocultan y la baja se envía sola al volver la conexión
  const bajas = useBajasAdicionales(usuario?.idUsuario, idOs, idOsEquipo);
  const [enviando, setEnviando] = useState(false);
  const anteriores = useRef(0);
  useEffect(() => {
    // Cuando la cola se vacía (la envió el monitor o el botón) el panel se vuelve a leer con lo que dijo la IA
    const bajo = pendientes.length < anteriores.current;
    anteriores.current = pendientes.length;
    if (!bajo) return;
    void (async () => {
      await recargar();
      setPanel(null);
    })();
  }, [pendientes.length, recargar]);

  async function enviarAhora() {
    if (!sesion || enviando) return;
    setEnviando(true);
    setMensaje(null);
    try {
      const r = await sincronizarEvidencias(sesion.token, sesion.usuario.idUsuario);
      if (r.sinConexion) setMensaje({ tipo: 'error', texto: 'Sigue sin conexión con el servidor. Se enviarán solas cuando la haya.' });
      else if (r.avisos.length > 0) setMensaje({ tipo: 'error', texto: r.avisos.join('\n\n') });
      else if (r.enviadas > 0) setMensaje({ tipo: 'info', texto: 'Evidencias enviadas: la IA ya las validó.' });
      await recargar();
      setPanel(null);
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e instanceof Error ? e.message : 'No se pudieron enviar las evidencias.' });
    } finally {
      setEnviando(false);
    }
  }

  const cargo = nombreDeCodigo(datos?.cargos, usuario?.cargo) ?? usuario?.cargo ?? 'Técnico de Campo';
  const actual = panel && datos && panel.cabecera.idOsEquipo === datos.evidencias.cabecera.idOsEquipo && !recargando ? panel : (datos?.evidencias ?? null);
  // Sin señal basta con que cada evidencia esté completa o guardada en el teléfono para seguir: la IA las valida al volver la señal
  const sinCubrir = actual ? evidenciasSinCubrir(actual.evidencias, enCola) : [];
  const completoEnTelefono = !!actual && !actual.cabecera.puedeGuardar && sinCubrir.length === 0 && actual.cabecera.puedeRegistrar;
  const puedeVolver = !!actual && (actual.cabecera.puedeGuardar || completoEnTelefono);
  const porValidar = actual ? actual.evidencias.filter((e) => !estaCompleta(e) && enCola.has(e.codigo)).length : 0;
  const c = actual?.cabecera;
  const token = sesion?.token ?? '';

  function tocar(e: Evidencia) {
    setMensaje(null);
    if (!c?.puedeRegistrar) {
      return setMensaje({ tipo: 'info', texto: 'Para registrar evidencias el equipo debe estar en ejecución. Reanúdalo o inícialo desde los objetivos.' });
    }
    // El QR rechazado (también el que se envió después de estar sin señal) se puede forzar sin volver a leerlo
    if (e.medio === 'qr' && e.estado === 'rechazada' && e.idEvidencia !== null) {
      return setQrRechazado({ idEvidencia: e.idEvidencia, motivo: e.motivoRechazoIa, leido: e.resultadoIa?.qr ?? null });
    }
    // La IA verifica que sea la misma balanza comparando con la Inicial: se toma primero
    if (faltaInicial(e.codigo, actual?.evidencias ?? [], enCola)) {
      return setMensaje({ tipo: 'info', texto: 'Primero toma la foto «Inicial»: con ella se verifica que sea la misma balanza durante todo el trabajo.' });
    }
    const abrir = (pagina = 1) => (e.medio === 'qr' ? setEscaner(true) : setCaptura({ evidencia: e, pagina }));
    if (e.estado === 'pendiente' || e.estado === 'rechazada') return abrir(1);
    // Ya está completa: no se repite por accidente
    const opciones = [
      ...(e.codigo === 'informe' ? [{ text: 'Agregar página', onPress: () => abrir(siguientePagina(e.paginas)) }] : []),
      { text: e.medio === 'video' ? 'Grabar de nuevo' : e.medio === 'qr' ? 'Leer de nuevo' : 'Repetir foto', onPress: () => abrir(1) },
      { text: 'Cancelar', style: 'cancel' as const },
    ];
    Alert.alert(e.nombre, 'Esta evidencia ya está registrada. ¿Qué quieres hacer?', opciones);
  }

  /** Fotos y videos adicionales: extras opcionales, sin IA; no cuentan en las 9 ni en "Guardar y volver". */
  function agregarAdicional(tipo: 'foto' | 'video') {
    setMensaje(null);
    if (!c?.puedeRegistrar) {
      return setMensaje({ tipo: 'info', texto: `Para agregar ${tipo}s el equipo debe estar en ejecución. Reanúdalo o inícialo desde los objetivos.` });
    }
    setCaptura({ evidencia: tipo === 'video' ? VIDEO_ADICIONAL : EVIDENCIA_ADICIONAL, pagina: 1 });
  }

  function quitarAdicional(f: FotoAdicional, tipo: 'foto' | 'video') {
    const nombre = tipo === 'video' ? `Video adicional ${f.numero}` : `Foto adicional ${f.numero}`;
    const quitado = tipo === 'video' ? 'quitado' : 'quitada';
    Alert.alert(`Quitar ${nombre.toLowerCase()}`, `Dejará de formar parte del servicio. ¿Quieres ${tipo === 'video' ? 'quitarlo' : 'quitarla'}?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Quitar',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            if (!sesion || !c) return;
            setMensaje(null);
            const dejarPedida = async () => {
              await programarBajaAdicional({ idUsuario: sesion.usuario.idUsuario, idOs: c.idOs, idOsEquipo: c.idOsEquipo, idEvidencia: f.idEvidencia });
              setMensaje({ tipo: 'info', texto: `${nombre} ${quitado} en el teléfono. Se quita del servicio al volver la señal.` });
            };
            try {
              // Sin señal (se ve lo último guardado) no se intenta: la baja queda pedida y se envía sola
              if (datos?.sinConexion && puedeProgramarBaja()) return await dejarPedida();
              await quitarFotoAdicional(sesion.token, c.idOs, c.idOsEquipo, f.idEvidencia);
              await recargar();
              setPanel(null);
            } catch (e) {
              if (e instanceof ErrorApi && e.estadoHttp === 0 && puedeProgramarBaja()) return await dejarPedida();
              setMensaje({ tipo: 'error', texto: e instanceof Error ? e.message : `No se pudo quitar ${tipo === 'video' ? 'el video' : 'la foto'}.` });
            }
          })();
        },
      },
    ]);
  }

  async function guardarComentario(destino: Comentable, texto: string) {
    if (destino.idLocal) return comentarCapturaPendiente(destino.idLocal, texto);
    if (!sesion || !c || destino.idEvidencia === undefined) return;
    try {
      await comentarEvidencia(sesion.token, c.idOs, c.idOsEquipo, destino.idEvidencia, texto);
    } catch (e) {
      if (e instanceof ErrorApi && e.estadoHttp === 0) throw new Error('Sin conexión: el comentario de una foto ya enviada se guarda con señal.');
      throw e;
    }
    await recargar();
    setPanel(null);
  }

  async function leerInformeEnSegundoPlano() {
    if (!c) return;
    try {
      const r = await leerInformeFisico(token, c.idOs, c.idOsEquipo);
      if (r.datos) setMensaje({ tipo: 'info', texto: 'Se leyeron los datos del informe a mano: úsalos en Variables ambientales y Ensayos y Calibración (revísalos antes de guardar).' });
    } catch {
      // Sin IA, sin señal o la foto no se pudo leer: el técnico puede leerlo después desde Variables o Ensayos, o llenar a mano
    }
  }

  async function alLeerQr(contenido: string, fotoUri?: string) {
    setEscaner(false);
    if (!sesion || !c) return;
    setMensaje(null);
    const capturadoEn = new Date().toISOString();
    // Sin señal se guarda en el teléfono y se registra al volver la conexión
    if (datos?.sinConexion) return void (await leerQrSinSenal(contenido, capturadoEn, fotoUri));
    setVerificandoQr(true);
    try {
      const r = await capturarEvidencia(sesion.token, c.idOs, c.idOsEquipo, { codigo: 'qr', capturadoEn, qrTexto: contenido.slice(0, 300), archivoUri: fotoUri });
      if (r.estado === 'rechazada') setQrRechazado({ idEvidencia: r.idEvidencia, motivo: r.motivoRechazo, leido: contenido });
      else setMensaje({ tipo: 'info', texto: r.mensaje || 'QR del equipo leído.' });
      await recargar();
      setPanel(null);
    } catch (e) {
      if (e instanceof ErrorApi && e.estadoHttp === 0) return void (await leerQrSinSenal(contenido, capturadoEn, fotoUri));
      setMensaje({ tipo: 'error', texto: e instanceof Error ? e.message : 'No se pudo registrar el QR.' });
    } finally {
      setVerificandoQr(false);
    }
  }

  /** QR sin conexión: se avisa en el teléfono si parece de este equipo y se guarda; el servidor decide al volver la señal (si lo rechaza se puede forzar). */
  async function leerQrSinSenal(contenido: string, capturadoEn: string, fotoUri?: string) {
    if (!sesion || !c) return;
    const veredicto = evaluarQrLocal(contenido, c);
    if (veredicto === 'invalido') return setMensaje({ tipo: 'error', texto: 'El código leído no es válido.' });
    if (!puedeGuardarSinConexion()) return setMensaje({ tipo: 'error', texto: 'Sin conexión: esta versión de la app no puede guardar el QR en el teléfono.' });
    try {
      await guardarCapturaPendiente({
        idUsuario: sesion.usuario.idUsuario,
        idOs: c.idOs,
        idOsEquipo: c.idOsEquipo,
        numeroOs: c.numeroOs,
        equipo: `${c.nombre} #${String(c.numero).padStart(2, '0')}`,
        codigo: 'qr',
        nombreEvidencia: 'QR del equipo',
        pagina: 1,
        capturadoEn,
        qrTexto: contenido.slice(0, 300),
        archivoUri: fotoUri,
      });
      setMensaje({
        tipo: veredicto === 'no_coincide' ? 'error' : 'info',
        texto: veredicto === 'coincide'
          ? `QR verificado en el teléfono: corresponde a este equipo${c.codigoTw ? ` (${c.codigoTw})` : ''}. Se registra solo al volver la señal.`
          : veredicto === 'no_coincide'
            ? 'El QR no parece de este equipo. Queda en cola: si el servidor lo rechaza al volver la señal, podrás forzarlo desde la tarjeta del QR.'
            : 'Etiqueta QR leída. El servidor la confirma con este equipo al volver la señal.',
      });
    } catch {
      setMensaje({ tipo: 'error', texto: 'No se pudo guardar el QR en el teléfono. Inténtalo de nuevo.' });
    }
  }

  async function forzarQr(motivo: string) {
    if (!sesion || !c || !qrRechazado) return;
    const r = await forzarEvidencia(sesion.token, c.idOs, c.idOsEquipo, qrRechazado.idEvidencia, motivo);
    setQrRechazado(null);
    setMensaje({ tipo: 'info', texto: r.mensaje });
    await recargar();
    setPanel(null);
  }

  return (
    <SafeAreaView style={estilos.area} edges={['top']}>
      <EncabezadoApp nombre={usuario?.nombre ?? ''} apellido={usuario?.apellido} subtitulo={`${usuario?.nombre ?? ''} · ${cargo}`} />
      <ScrollView
        contentContainerStyle={[estilos.contenido, { paddingHorizontal: d.margen, maxWidth: d.anchoMaximo }]}
        refreshControl={<RefreshControl refreshing={recargando} onRefresh={() => void recargar()} colors={[colores.primario]} />}
      >
        <View style={estilos.tituloFila}>
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Volver">
            <Ionicons name="arrow-back" size={24} color={colores.titulo} />
          </Pressable>
          <Text style={[estilos.titulo, { fontSize: d.tituloPantalla }]} accessibilityRole="header">
            Registro fotográfico
          </Text>
        </View>

        {cargando ? (
          <ActivityIndicator color={colores.primario} style={{ marginTop: 40 }} />
        ) : error || !actual || !c ? (
          <Aviso tipo="error" mensaje={error ?? 'No se encontró el equipo.'} />
        ) : (
          <>
            <Text style={estilos.subtitulo}>
              {c.nombre} #{String(c.numero).padStart(2, '0')} · {c.numeroOs}
            </Text>
            {datos?.sinConexion && (
              <View style={{ marginBottom: 10 }}>
                <Aviso mensaje={`Sin conexión: se muestra lo último guardado (${horaRespaldo(datos.guardadoEn)}). ${puedeGuardarSinConexion() ? 'Las tomas se guardan en el teléfono y la IA las valida al volver la señal.' : 'Capturar evidencias exige conexión.'}`} />
              </View>
            )}

            <View style={estilos.tarjeta} testID="cabecera-evidencias">
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                <Text style={[estilos.servicio, { flex: 1 }]}>{tituloServicio(c)}</Text>
                <View style={[estilos.pill, { backgroundColor: c.estado === 'pausado' ? colores.amarilloFondo : colores.azulFondo }]}>
                  <Text style={[estilos.pillTexto, { color: c.estado === 'pausado' ? colores.amarilloTexto : colores.azulTexto }]}>{c.estado === 'pausado' ? 'PAUSADO' : 'EN EJECUCIÓN'}</Text>
                </View>
              </View>
              <Text style={estilos.linea}>
                NS: {c.numeroSerie ?? '—'} · COD: {c.codigoCliente ?? '—'} · COD TW: {c.codigoTw ?? '—'}
              </Text>
              <Text style={estilos.linea}>
                Marca: {c.marca ?? '—'} · Modelo: {c.modelo ?? '—'}
              </Text>
            </View>

            {c.puedeGuardar ? (
              <View style={[estilos.banner, estilos.bannerVerde]}>
                <Ionicons name="checkmark-circle" size={22} color={colores.verde} />
                <Text style={estilos.bannerTexto}>
                  <Text style={{ fontWeight: '800' }}>Registro fotográfico completo.</Text> Todas las evidencias fueron validadas por la IA.
                </Text>
              </View>
            ) : completoEnTelefono ? (
              <View style={[estilos.banner, estilos.bannerAzul]} testID="aviso-completo-en-telefono">
                <Ionicons name="phone-portrait-outline" size={22} color={colores.titulo} />
                <Text style={estilos.bannerTexto}>
                  <Text style={{ fontWeight: '800' }}>Registro fotográfico completo en el teléfono.</Text> La IA validará las tomas cuando haya señal; si rechaza alguna, se aceptará sola y Jefatura quedará avisada con una descripción de la foto.
                </Text>
              </View>
            ) : (
              <View style={[estilos.banner, estilos.bannerAzul]}>
                <Ionicons name="camera-outline" size={22} color={colores.titulo} />
                <Text style={estilos.bannerTexto}>Solo cámara de la app: la galería está deshabilitada. Cada evidencia la valida la IA.</Text>
              </View>
            )}
            {c.informeFisico === false && (
              <View style={[estilos.banner, estilos.bannerAzul]} testID="aviso-sin-informe-fisico">
                <Ionicons name="document-outline" size={22} color={colores.titulo} />
                <Text style={estilos.bannerTexto}>Este servicio no lleva informe físico: no se pide la foto del informe.</Text>
              </View>
            )}
            {c.forzadas > 0 && (
              <View style={[estilos.banner, estilos.bannerAmarillo]} testID="aviso-forzadas">
                <Ionicons name="alert-circle-outline" size={22} color={colores.titulo} />
                <Text style={estilos.bannerTexto}>{textoForzadas(c.forzadas)}</Text>
              </View>
            )}
            {pendientes.length > 0 && (
              <View style={[estilos.banner, estilos.bannerAzul, { flexDirection: 'column', alignItems: 'stretch' }]} testID="aviso-en-cola">
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <Ionicons name="cloud-upload-outline" size={22} color={colores.titulo} />
                  <Text style={estilos.bannerTexto}>{textoEnCola(pendientes.length)}</Text>
                </View>
                <Pressable
                  onPress={() => void enviarAhora()}
                  disabled={enviando}
                  style={[estilos.enviarAhora, enviando && { opacity: 0.6 }]}
                  accessibilityRole="button"
                  testID="enviar-ahora"
                >
                  {enviando ? <ActivityIndicator color={colores.blanco} /> : <Text style={estilos.enviarAhoraTexto}>Enviar ahora</Text>}
                </Pressable>
              </View>
            )}
            {verificandoQr && (
              <View style={[estilos.banner, estilos.bannerAzul]} testID="verificando-qr">
                <ActivityIndicator color={colores.primario} />
                <Text style={estilos.bannerTexto}>Verificando el QR del equipo…</Text>
              </View>
            )}
            {mensaje && (
              <View style={{ marginTop: 12 }} testID="mensaje-evidencias">
                <Aviso tipo={mensaje.tipo} mensaje={mensaje.texto} />
              </View>
            )}

            <View style={estilos.avanceFila}>
              <Text style={estilos.avanceK}>Evidencias</Text>
              <Text style={[estilos.avanceV, c.puedeGuardar && { color: colores.verde }]}>{textoAvanceConCola(c, porValidar)}</Text>
            </View>
            <View style={estilos.barra}>
              <View style={[estilos.barraRelleno, { width: `${c.total ? Math.round((c.completas / c.total) * 100) : 0}%` }, c.puedeGuardar && { backgroundColor: colores.verde }]} />
            </View>

            <View style={estilos.rejilla}>
              {actual.evidencias.map((e) => (
                <TarjetaEvidencia
                  key={e.codigo}
                  e={e}
                  enCola={enCola.has(e.codigo)}
                  abierta={abierta === e.codigo}
                  idOs={c.idOs}
                  idOsEquipo={c.idOsEquipo}
                  token={token}
                  onTocar={() => tocar(e)}
                  onDetalles={() => setAbierta((v) => (v === e.codigo ? null : e.codigo))}
                  pendiente={pendientes.find((p) => p.codigo === e.codigo && p.pagina === 1)}
                  puedeComentar={c.puedeRegistrar}
                  onComentar={setComentando}
                />
              ))}
            </View>

            {(['foto', 'video'] as const).map((tipo) => (
              <SeccionAdicionales
                key={tipo}
                tipo={tipo}
                fotos={((tipo === 'video' ? actual.videos : actual.adicionales) ?? []).filter((a) => !bajas.includes(a.idEvidencia))}
                cola={pendientes.filter((p) => p.codigo === (tipo === 'video' ? 'video_adicional' : 'adicional'))}
                onDescartarCola={(p) => void descartarCapturaPendiente(p.idLocal)}
                idOs={c.idOs}
                idOsEquipo={c.idOsEquipo}
                token={token}
                onAgregar={() => agregarAdicional(tipo)}
                onQuitar={(f) => quitarAdicional(f, tipo)}
                onVer={setViendo}
                puedeComentar={c.puedeRegistrar}
                onComentar={setComentando}
              />
            ))}

            <Pressable
              onPress={() => router.back()}
              disabled={!puedeVolver}
              style={[estilos.guardar, puedeVolver ? estilos.guardarActivo : estilos.guardarBloqueado]}
              accessibilityRole="button"
              accessibilityState={{ disabled: !puedeVolver }}
              testID="guardar-y-volver"
            >
              <Ionicons name={puedeVolver ? 'checkmark-done' : 'lock-closed-outline'} size={22} color={colores.blanco} />
              <Text style={estilos.guardarTexto}>{puedeVolver ? 'Guardar y volver a trabajo en el equipo' : 'Guardar y volver'}</Text>
            </Pressable>
            {!puedeVolver && <Text style={estilos.ayuda}>{textoFaltan({ completas: c.total - sinCubrir.length, total: c.total })}</Text>}
          </>
        )}
      </ScrollView>

      {c && (
        <CapturaEvidencia
          visible={!!captura}
          evidencia={captura?.evidencia ?? null}
          pagina={captura?.pagina ?? 1}
          cabecera={c}
          token={token}
          idUsuario={usuario?.idUsuario ?? 0}
          onPanel={(p) => setPanel(p)}
          onCerrar={(cambios) => {
            const eraInforme = captura?.evidencia.codigo === 'informe';
            setCaptura(null);
            if (cambios) {
              void recargar();
              setPanel(null);
              // Foto del informe a mano: la IA lee sus datos en segundo plano para proponerlos en Variables ambientales y Ensayos (no se guarda nada en esas etapas)
              if (eraInforme && token && !datos?.sinConexion) void leerInformeEnSegundoPlano();
            }
          }}
        />
      )}
      <CamaraApp visible={escaner} modo="qr" fotoAlLeer onCerrar={() => setEscaner(false)} onQr={(t, foto) => void alLeerQr(t, foto)} />
      {qrRechazado && (
        <ModalQrRechazado
          motivo={qrRechazado.motivo}
          leido={qrRechazado.leido}
          onLeerDeNuevo={() => {
            setQrRechazado(null);
            setEscaner(true);
          }}
          onForzar={forzarQr}
          onCerrar={() => setQrRechazado(null)}
        />
      )}
      {c && viendo && (
        <Modal visible transparent animationType="fade" onRequestClose={() => setViendo(null)}>
          <View style={estilos.velo}>
            <View style={estilos.visor} testID="visor-video-adicional">
              <View style={estilos.adicionalesCabecera}>
                <Text style={[estilos.nombre, { marginTop: 0, flex: 1 }]}>Video adicional {viendo.numero}</Text>
                <Pressable onPress={() => setViendo(null)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Cerrar el video">
                  <Ionicons name="close" size={26} color={colores.titulo} />
                </Pressable>
              </View>
              <ReproductorVideo key={viendo.idEvidencia} uri={urlArchivoEvidencia(c.idOs, c.idOsEquipo, viendo.idEvidencia)} token={token} alto={360} />
              {!!viendo.comentario && <Text style={estilos.descripcion}>{viendo.comentario}</Text>}
            </View>
          </View>
        </Modal>
      )}
      {comentando && (
        <ModalComentario
          titulo={comentando.titulo}
          inicial={comentando.texto}
          onGuardar={(texto) => guardarComentario(comentando, texto)}
          onCerrar={() => setComentando(null)}
        />
      )}
    </SafeAreaView>
  );
}

/** Foto a la que se le puede escribir un comentario. */
interface Comentable {
  titulo: string;
  texto: string;
  idEvidencia?: number;
  idLocal?: string;
}

function TarjetaEvidencia(props: {
  e: Evidencia;
  /** Hay una toma guardada en el teléfono esperando señal para esta evidencia. */
  enCola: boolean;
  abierta: boolean;
  idOs: number;
  idOsEquipo: number;
  token: string;
  onTocar: () => void;
  onDetalles: () => void;
  /** Toma de esta evidencia que sigue en el teléfono. */
  pendiente?: CapturaPendiente;
  puedeComentar: boolean;
  onComentar: (c: Comentable) => void;
}) {
  const { e } = props;
  // Solo las fotos llevan comentario (una lectura de QR sin foto no). Si hay una toma en cola, el comentario es el de esa toma (es la última)
  const comentable: Comentable | null =
    e.medio === 'video' || (e.medio === 'qr' && !e.tieneFoto && !props.pendiente)
      ? null
      : props.pendiente
        ? { titulo: e.nombre, texto: props.pendiente.comentario ?? '', idLocal: props.pendiente.idLocal }
        : e.idEvidencia !== null
          ? { titulo: e.nombre, texto: e.comentario ?? '', idEvidencia: e.idEvidencia }
          : null;
  const completa = estaCompleta(e);
  // Una evidencia aún no completa con su toma en cola se muestra EN COLA; si ya estaba completa conserva su estado y avisa de la nueva toma
  const et = props.enCola && !completa ? ETIQUETA_EN_COLA : etiquetaEvidencia(e);
  const forzada = e.estado === 'forzada';
  const rechazada = e.estado === 'rechazada';
  // «Ver detalles»: las forzadas, las rechazadas por la IA y las que se tomaron sin señal y se enviaron después
  const conDetalles = forzada || rechazada || e.enviadaTarde === true;
  const conImagen = e.idEvidencia !== null && !(e.medio === 'qr' && !e.tieneFoto) && !(e.medio === 'video' && !e.tieneCuadro);
  const uri = conImagen && e.idEvidencia !== null ? urlArchivoEvidencia(props.idOs, props.idOsEquipo, e.idEvidencia, e.medio === 'video') : null;

  return (
    <View style={[estilos.evidencia, forzada && estilos.evidenciaForzada, props.abierta && { width: '100%' }]} testID={`evidencia-${e.codigo}`}>
      <Pressable onPress={props.onTocar} accessibilityRole="button" accessibilityLabel={`${e.nombre}: ${et.texto}`}>
        <View style={[estilos.miniatura, e.medio === 'video' && !uri && { backgroundColor: '#0F172A' }, !uri && e.medio !== 'video' && estilos.miniaturaVacia]}>
          {uri ? (
            <Image source={{ uri, headers: { Authorization: `Bearer ${props.token}` } }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel={`Toma de ${e.nombre}`} />
          ) : e.medio === 'qr' && completa ? (
            <Ionicons name="qr-code" size={64} color={colores.titulo} />
          ) : e.medio === 'video' ? (
            <Ionicons name="videocam" size={34} color={colores.blanco} />
          ) : (
            <Ionicons name="camera-outline" size={34} color={colores.primario} />
          )}
          {e.medio === 'video' && (
            <View style={[estilos.insignia, completa && { backgroundColor: 'rgba(0,0,0,0.65)' }]}>
              <Text style={estilos.insigniaTexto}>{completa && e.duracionSeg ? textoDuracion(e.duracionSeg) : '3–5 s'}</Text>
            </View>
          )}
          {e.medio === 'video' && uri && <Ionicons name="play-circle" size={44} color="rgba(255,255,255,0.9)" />}
          {e.codigo === 'informe' && e.paginas > 1 && (
            <View style={[estilos.insignia, { backgroundColor: 'rgba(0,0,0,0.65)', left: 6, right: undefined }]}>
              <Text style={estilos.insigniaTexto}>{e.paginas} hojas</Text>
            </View>
          )}
        </View>
        <Text style={estilos.nombre}>
          {e.nombre}
          {e.obligatoria ? <Text style={{ color: colores.rojo }}> *</Text> : null}
        </Text>
        <Text style={estilos.descripcion}>{e.descripcion}</Text>
        <View style={[estilos.pill, { backgroundColor: et.fondo, alignSelf: 'flex-start', marginTop: 8 }]}>
          <Text style={[estilos.pillTexto, { color: et.color }]}>{et.texto}</Text>
        </View>
        {props.enCola && completa && <Text style={estilos.nuevaEnCola}>Nueva toma en cola</Text>}
      </Pressable>

      {comentable && (props.puedeComentar || !!comentable.texto) && (
        <Pressable
          onPress={() => props.onComentar(comentable)}
          disabled={!props.puedeComentar}
          style={estilos.comentario}
          accessibilityRole="button"
          accessibilityLabel={`Comentario de ${e.nombre}`}
          testID={`comentario-${e.codigo}`}
        >
          <Ionicons name="chatbubble-ellipses-outline" size={18} color={colores.primario} />
          <Text style={[estilos.comentarioTexto, !comentable.texto && { color: colores.primario, fontWeight: '700' }]} numberOfLines={props.abierta ? undefined : 3}>
            {comentable.texto || 'Comentar'}
          </Text>
        </Pressable>
      )}

      {conDetalles && (
        <>
          <Pressable onPress={props.onDetalles} style={estilos.verDetalles} accessibilityRole="button" accessibilityState={{ expanded: props.abierta }} testID={`detalles-${e.codigo}`}>
            <Text style={estilos.verDetallesTexto}>{props.abierta ? 'Ocultar detalles' : 'Ver detalles'}</Text>
            <Ionicons name={props.abierta ? 'chevron-up' : 'chevron-down'} size={18} color={colores.primario} />
          </Pressable>
          {props.abierta && (
            <View style={{ marginTop: 6 }} testID={`detalle-forzada-${e.codigo}`}>
              {/* Rechazada por la IA (aún sin aceptar): su análisis y cómo seguir */}
              {rechazada && (
                <>
                  <Dato k="Rechazo de la IA" v={e.motivoRechazoIa ?? '—'} largo />
                  {!!e.resultadoIa?.sugerencia && <Dato k="Sugerencia" v={e.resultadoIa.sugerencia} largo />}
                  <Dato k="Qué hacer" v="Toca la tarjeta para repetir la foto. Si la IA la vuelve a rechazar, podrás aceptarla con un motivo escrito" largo />
                </>
              )}
              {forzada && (
                <>
                  <Dato k="Motivo del técnico" v={e.motivoForzado ?? '—'} largo />
                  <Dato k="Rechazo de la IA" v={e.motivoRechazoIa ?? '—'} largo />
                  <Dato k="Aceptada por" v={e.forzadaPor ?? '—'} />
                  <Dato k="Fecha y hora" v={e.forzadaEn ? `${fechaCorta(e.forzadaEn)} ${horaDe(e.forzadaEn)}` : '—'} />
                  <Dato k="Intentos previos" v={String(e.intentosPrevios)} />
                </>
              )}
              {/* Cómo llegó: con señal o tomada sin señal y enviada después */}
              {e.enviadaTarde ? (
                <>
                  <Dato k="Toma" v={`Sin señal · tomada ${e.capturadaEn ? `${fechaCorta(e.capturadaEn)} ${horaDe(e.capturadaEn)}` : '—'}`} largo />
                  <Dato k="Enviada" v={`${e.recibidaEn ? `${fechaCorta(e.recibidaEn)} ${horaDe(e.recibidaEn)}` : '—'} · ${textoRetraso(e.retrasoSeg)} después de tomarla`} largo />
                </>
              ) : (
                !!e.capturadaEn && <Dato k="Toma" v={`Con señal · ${fechaCorta(e.capturadaEn)} ${horaDe(e.capturadaEn)}`} />
              )}
              {forzada && <Dato k="Registro" v="Bitácora de auditoría" />}
              {forzada && <Dato k="Visible para" v="Jefatura" />}
            </View>
          )}
        </>
      )}
    </View>
  );
}

/** «Fotos adicionales» y «Videos adicionales»: extras opcionales del servicio (sin tope). No pasan por la IA, no cuentan en "N de 9 completas" y no bloquean "Guardar y volver". */
function SeccionAdicionales(props: {
  tipo: 'foto' | 'video';
  /** Reproduce un video adicional ya subido. */
  onVer: (f: FotoAdicional) => void;
  fotos: FotoAdicional[];
  /** Fotos adicionales guardadas en el teléfono esperando señal (se pueden descartar). */
  cola: CapturaPendiente[];
  onDescartarCola: (p: CapturaPendiente) => void;
  idOs: number;
  idOsEquipo: number;
  token: string;
  onAgregar: () => void;
  onQuitar: (f: FotoAdicional) => void;
  puedeComentar: boolean;
  onComentar: (c: Comentable) => void;
}) {
  const enCola = props.cola.length;
  const video = props.tipo === 'video';
  const nombre = video ? 'Video adicional' : 'Foto adicional';
  const sufijo = video ? 'video-adicional' : 'adicional';
  // Los que están en cola siguen la numeración de los ya subidos
  const ultimo = props.fotos.at(-1)?.numero ?? 0;
  const comentables: (Comentable & { numero: number })[] = [
    ...props.fotos.map((f) => ({ numero: f.numero, titulo: `${nombre} ${f.numero}`, texto: f.comentario ?? '', idEvidencia: f.idEvidencia })),
    ...props.cola.map((p, i) => ({ numero: ultimo + i + 1, titulo: `${nombre} ${ultimo + i + 1} (en cola)`, texto: p.comentario ?? '', idLocal: p.idLocal })),
  ];
  return (
    <View style={estilos.adicionales} testID={video ? 'videos-adicionales' : 'fotos-adicionales'}>
      <View style={estilos.adicionalesCabecera}>
        <Text style={[estilos.nombre, { marginTop: 0, flex: 1 }]}>{video ? 'Videos adicionales' : 'Fotos adicionales'}</Text>
        <View style={[estilos.pill, { backgroundColor: colores.grisFondo }]}>
          <Text style={[estilos.pillTexto, { color: colores.grisTexto }]}>OPCIONAL</Text>
        </View>
      </View>
      <Text style={estilos.descripcion}>{video ? 'Videos de hasta 5 segundos.' : 'Fotos extra del servicio.'} No cuentan en las 9 evidencias ni {video ? 'los' : 'las'} revisa la IA.</Text>
      <Text style={estilos.adicionalesContador}>{textoAdicionales(props.fotos.length, enCola, props.tipo)}</Text>

      {(props.fotos.length > 0 || enCola > 0) && (
        <View style={estilos.adicionalesRejilla}>
          {props.fotos.map((f) => (
            <View key={f.idEvidencia} style={estilos.adicionalMiniatura} testID={`${sufijo}-${f.numero}`}>
              <Image
                source={{ uri: urlArchivoEvidencia(props.idOs, props.idOsEquipo, f.idEvidencia, video), headers: { Authorization: `Bearer ${props.token}` } }}
                style={StyleSheet.absoluteFill}
                resizeMode="cover"
                accessibilityLabel={`${nombre} ${f.numero}`}
              />
              {video && (
                <Pressable onPress={() => props.onVer(f)} style={estilos.reproducir} accessibilityRole="button" accessibilityLabel={`Ver ${nombre.toLowerCase()} ${f.numero}`}>
                  <Ionicons name="play-circle" size={36} color="rgba(255,255,255,0.92)" />
                </Pressable>
              )}
              <View style={estilos.adicionalNumero}>
                <Text style={estilos.insigniaTexto}>{f.numero}</Text>
              </View>
              <Pressable
                onPress={() => props.onQuitar(f)}
                hitSlop={8}
                style={estilos.adicionalQuitar}
                accessibilityRole="button"
                accessibilityLabel={`Quitar ${nombre.toLowerCase()} ${f.numero}`}
                testID={`quitar-${sufijo}-${f.numero}`}
              >
                <Ionicons name="close" size={16} color={colores.blanco} />
              </Pressable>
            </View>
          ))}
          {props.cola.map((p) => (
            <View key={p.idLocal} style={[estilos.adicionalMiniatura, estilos.miniaturaVacia]}>
              <Ionicons name="cloud-upload-outline" size={24} color={colores.azulTexto} />
              <Text style={estilos.nuevaEnCola}>En cola</Text>
              <Pressable
                onPress={() => props.onDescartarCola(p)}
                hitSlop={8}
                style={estilos.adicionalQuitar}
                accessibilityRole="button"
                accessibilityLabel={`Descartar ${nombre.toLowerCase()} en cola`}
              >
                <Ionicons name="close" size={16} color={colores.blanco} />
              </Pressable>
            </View>
          ))}
        </View>
      )}

      {comentables
        .filter((x) => props.puedeComentar || !!x.texto)
        .map((x) => (
          <Pressable
            key={x.idLocal ?? x.idEvidencia}
            onPress={() => props.onComentar(x)}
            disabled={!props.puedeComentar}
            style={estilos.comentario}
            accessibilityRole="button"
            accessibilityLabel={`Comentario de ${nombre.toLowerCase()} ${x.numero}`}
            testID={`comentario-${sufijo}-${x.numero}`}
          >
            <Ionicons name="chatbubble-ellipses-outline" size={18} color={colores.primario} />
            <Text style={estilos.comentarioTexto}>
              <Text style={{ fontWeight: '800' }}>{x.numero}. </Text>
              {x.texto || <Text style={{ color: colores.primario, fontWeight: '700' }}>Comentar</Text>}
            </Text>
          </Pressable>
        ))}

      <Pressable
        onPress={props.onAgregar}
        style={estilos.adicionalBoton}
        accessibilityRole="button"
        testID={`agregar-${sufijo}`}
      >
        <Ionicons name={video ? 'videocam-outline' : 'camera-outline'} size={22} color={colores.primario} />
        <Text style={estilos.adicionalBotonTexto}>Agregar {nombre.toLowerCase()}</Text>
      </Pressable>
    </View>
  );
}

function Dato({ k, v, largo = false }: { k: string; v: string; largo?: boolean }) {
  return largo ? (
    <View style={estilos.datoLargo}>
      <Text style={estilos.datoK}>{k}</Text>
      <Text style={estilos.datoDetalle}>{v}</Text>
    </View>
  ) : (
    <View style={estilos.dato}>
      <Text style={estilos.datoK}>{k}</Text>
      <Text style={estilos.datoV}>{v}</Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  area: { flex: 1, backgroundColor: colores.fondo },
  contenido: { paddingTop: 18, paddingBottom: 28, width: '100%', alignSelf: 'center' },
  tituloFila: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 },
  titulo: { fontWeight: '700', color: colores.titulo, flexShrink: 1 },
  subtitulo: { color: colores.textoSecundario, fontSize: 14, marginBottom: 10 },
  tarjeta: { backgroundColor: colores.blanco, borderWidth: 1, borderColor: colores.bordeSuave, borderRadius: radios.tarjeta, padding: 16 },
  servicio: { fontSize: 18, fontWeight: '800', color: colores.titulo, lineHeight: 24 },
  linea: { fontSize: 15, color: colores.textoSecundario, marginTop: 5, lineHeight: 21 },
  pill: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  pillTexto: { fontSize: 11.5, fontWeight: '800', letterSpacing: 0.3 },
  banner: { flexDirection: 'row', gap: 10, alignItems: 'center', borderRadius: radios.tarjeta, padding: 14, marginTop: 12, borderWidth: 1 },
  bannerAzul: { backgroundColor: colores.primarioSuave, borderColor: '#BFDBFE' },
  bannerVerde: { backgroundColor: colores.verdeFondo, borderColor: colores.verdeBorde },
  bannerAmarillo: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
  bannerTexto: { flex: 1, color: colores.titulo, fontSize: 15.5, lineHeight: 22 },
  avanceFila: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 },
  avanceK: { fontSize: 16, color: colores.titulo },
  avanceV: { fontSize: 16, fontWeight: '800', color: colores.primario },
  barra: { height: 8, backgroundColor: colores.grisFondo, borderRadius: 4, overflow: 'hidden', marginTop: 8 },
  barraRelleno: { height: '100%', backgroundColor: colores.primario },
  rejilla: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 14 },
  evidencia: { width: '48%', flexGrow: 1, backgroundColor: colores.blanco, borderWidth: 1, borderColor: colores.bordeSuave, borderRadius: radios.tarjeta, padding: 10 },
  evidenciaForzada: { borderColor: '#FDE68A', backgroundColor: '#FFFDF5' },
  miniatura: { height: 110, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#CBD5E1' },
  miniaturaVacia: { backgroundColor: '#EEF2F7', borderWidth: 1.5, borderStyle: 'dashed', borderColor: colores.borde },
  insignia: { position: 'absolute', top: 6, right: 6, backgroundColor: '#F59E0B', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  insigniaTexto: { color: colores.blanco, fontWeight: '800', fontSize: 13 },
  nombre: { fontSize: 17.5, fontWeight: '800', color: colores.titulo, marginTop: 10 },
  descripcion: { fontSize: 14.5, color: colores.textoSecundario, marginTop: 2, minHeight: 20 },
  comentario: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingTop: 10, minHeight: 34 },
  comentarioTexto: { flex: 1, fontSize: 14.5, color: colores.titulo, lineHeight: 20 },
  verDetalles: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8 },
  verDetallesTexto: { color: colores.primario, fontWeight: '700', fontSize: 16 },
  dato: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 12, borderTopWidth: 1, borderTopColor: '#F1E7B8' },
  datoLargo: { paddingVertical: 12, borderTopWidth: 1, borderTopColor: '#F1E7B8' },
  datoK: { fontSize: 16, color: colores.titulo },
  datoV: { fontSize: 16, fontWeight: '800', color: colores.titulo, flexShrink: 1, textAlign: 'right' },
  datoDetalle: { fontSize: 15, color: colores.textoSecundario, marginTop: 3, lineHeight: 21 },
  adicionales: { marginTop: 12, backgroundColor: colores.blanco, borderWidth: 1, borderColor: colores.bordeSuave, borderRadius: radios.tarjeta, padding: 14 },
  adicionalesCabecera: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  adicionalesContador: { fontSize: 14, fontWeight: '700', color: colores.textoSecundario, marginTop: 6 },
  adicionalesRejilla: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  adicionalMiniatura: { width: 78, height: 78, borderRadius: 10, overflow: 'hidden', backgroundColor: '#CBD5E1', alignItems: 'center', justifyContent: 'center' },
  adicionalNumero: { position: 'absolute', left: 4, bottom: 4, backgroundColor: 'rgba(0,0,0,0.65)', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 1 },
  adicionalQuitar: { position: 'absolute', top: 4, right: 4, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center' },
  adicionalBoton: { marginTop: 12, minHeight: 50, borderRadius: radios.boton, borderWidth: 1.5, borderColor: colores.primario, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  adicionalBotonTexto: { color: colores.primario, fontSize: 16.5, fontWeight: '700' },
  reproducir: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  velo: { flex: 1, backgroundColor: 'rgba(2,6,23,0.75)', justifyContent: 'center', padding: 18 },
  visor: { backgroundColor: colores.blanco, borderRadius: 18, padding: 14, gap: 10 },
  enviarAhora: { minHeight: 46, borderRadius: radios.boton, backgroundColor: colores.primario, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  enviarAhoraTexto: { color: colores.blanco, fontSize: 16.5, fontWeight: '700' },
  nuevaEnCola: { color: colores.azulTexto, fontSize: 13, fontWeight: '700', marginTop: 4 },
  guardar: { marginTop: 18, minHeight: 56, borderRadius: radios.boton, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  guardarActivo: { backgroundColor: colores.primario },
  guardarBloqueado: { backgroundColor: '#CBD3DF' },
  guardarTexto: { color: colores.blanco, fontSize: 18, fontWeight: '700' },
  ayuda: { textAlign: 'center', color: colores.textoSecundario, fontSize: 15, marginTop: 8 },
});
