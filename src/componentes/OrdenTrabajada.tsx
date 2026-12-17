import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { CertificadoOrdenRevision, EquipoOrdenRevision, OrdenRevision } from '@/api/informesRevision';
import { Aviso } from '@/componentes/Aviso';
import { colores, radios } from '@/tema/colores';
import { textoFechaHora } from '@/utilidades/informesRevision';

/**
 * "Todo lo trabajado" en una OS / OM finalizada (Informes y Certificados): datos de la orden, su cierre y cada equipo con su informe y su firma. Solo lectura:
 * tocar un equipo con informe muestra ese informe completo debajo. Una OS entrega informes; una OM entrega un certificado por equipo, que se muestra como la pestaña
 * Certificados de la intranet (HU-69), también antes de que la OM esté finalizada.
 */
export function OrdenTrabajada({ orden, idInformeActual, alElegir }: { orden: OrdenRevision; idInformeActual: number; alElegir: (idInforme: number) => void }) {
  const certificados = orden.esMetrologia ? (orden.certificados ?? []) : [];
  const subidos = certificados.filter((x) => x.subido).length;
  const kpis: [string, string][] = [
    ['SUBIDOS', `${subidos} / ${certificados.length}`],
    ['LISTOS PARA SUBIR', String(certificados.filter((x) => x.listoParaSubir).length)],
    ['EN CALIBRACIÓN', String(certificados.filter((x) => x.enCalibracion).length)],
    ['ENVIADOS AL CLIENTE', `${certificados.filter((x) => !!x.enviadoEn).length} / ${subidos}`],
  ];
  const horario = orden.horaLlegada || orden.horaFin ? `${orden.horaLlegada ?? '—'} – ${orden.horaFin ?? '—'}` : null;
  const datos: [string, string | null][] = [
    ['CLIENTE', orden.cliente],
    ['SEDE', orden.sede],
    ['TÉCNICO', orden.tecnico],
    ['FECHA', orden.fechaEjecucion ? textoFechaHora(orden.fechaEjecucion) : null],
    ['HORARIO', horario],
    ['INFORMES', `${orden.informes} de ${orden.equipos}`],
    ['FIRMADOS', `${orden.firmados} de ${orden.equipos}`],
    ['CONSTANCIA', orden.constanciaCerradaEn ? `Cerrada · ${textoFechaHora(orden.constanciaCerradaEn)}` : orden.constanciaFirmadaEn ? `Firmada · ${textoFechaHora(orden.constanciaFirmadaEn)}` : 'Sin constancia'],
  ];
  return (
    <View testID="orden-trabajada">
      {orden.finalizada && <Aviso tipo="info" mensaje="Esta orden ya está finalizada: aquí solo puedes verla. Para modificarla o aprobarla, entra a la intranet." />}

      <Text style={estilos.seccion}>TODO LO TRABAJADO EN {orden.numeroOs}</Text>
      <View style={estilos.tarjeta}>
        <View style={estilos.datos}>
          {datos.map(([titulo, valor]) => (
            <View key={titulo} style={estilos.dato}>
              <Text style={estilos.datoTitulo}>{titulo}</Text>
              <Text style={estilos.datoValor}>{valor && valor.trim() ? valor : '—'}</Text>
            </View>
          ))}
        </View>
      </View>

      {certificados.length > 0 ? (
        <>
          <Text style={estilos.seccion}>CERTIFICADOS ({subidos}/{certificados.length})</Text>
          <View style={estilos.kpis}>
            {kpis.map(([titulo, valor]) => (
              <View key={titulo} style={estilos.kpi}>
                <Text style={estilos.datoTitulo}>{titulo}</Text>
                <Text style={estilos.kpiValor}>{valor}</Text>
              </View>
            ))}
          </View>
          <View style={estilos.lista}>
            {certificados.map((x, i) => (
              <Certificado key={x.idInforme ?? `sin-${i}`} certificado={x} actual={x.idInforme === idInformeActual} alElegir={alElegir} />
            ))}
          </View>
          <Text style={estilos.seccion}>CALIBRACIÓN DEL EQUIPO SELECCIONADO</Text>
        </>
      ) : (
        <>
          <Text style={estilos.seccion}>{orden.detalle.length === 1 ? 'EQUIPO' : `EQUIPOS (${orden.detalle.length})`}</Text>
          <View style={estilos.lista}>
            {orden.detalle.map((e, i) => (
              <Equipo key={e.idInforme ?? `sin-${i}`} equipo={e} actual={e.idInforme === idInformeActual} alElegir={alElegir} />
            ))}
          </View>
          <Text style={estilos.seccion}>INFORME SELECCIONADO</Text>
        </>
      )}
    </View>
  );
}

function Equipo({ equipo: e, actual, alElegir }: { equipo: EquipoOrdenRevision; actual: boolean; alElegir: (idInforme: number) => void }) {
  const id = e.idInforme;
  const estado = id === null ? (e.estadoEjecucion === 'ejecutado' ? 'Trabajado · sin informe generado' : 'No se terminó') : e.firmado ? `Firmado${e.responsable ? ` por ${e.responsable}` : ''}` : 'Sin firma del cliente';
  return (
    <Pressable
      onPress={() => (id !== null && !actual ? alElegir(id) : undefined)}
      disabled={id === null || actual}
      style={[estilos.equipo, actual && estilos.equipoActual]}
      accessibilityRole="button"
      accessibilityState={{ selected: actual, disabled: id === null }}
    >
      <Ionicons name={id === null ? 'remove-circle-outline' : e.firmado ? 'checkmark-circle' : 'document-text-outline'} size={24} color={id === null ? colores.textoSecundario : e.firmado ? colores.verde : colores.primario} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={estilos.equipoNombre}>{[e.codigoEquipo, e.equipo].filter(Boolean).join(' · ') || 'Equipo'}</Text>
        {!!e.trabajo && <Text style={estilos.equipoLinea}>{e.trabajo}</Text>}
        <Text style={estilos.equipoLinea}>{[e.numeroInforme ? `Informe ${e.numeroInforme}` : null, estado].filter(Boolean).join(' · ')}</Text>
      </View>
      {id !== null && (actual ? <Text style={estilos.viendo}>Viendo</Text> : <Ionicons name="chevron-forward" size={20} color={colores.textoSecundario} />)}
    </Pressable>
  );
}

const ESTADOS_CERTIFICADO: Record<string, { texto: string; color: string }> = {
  finalizado: { texto: 'Finalizado', color: colores.verde },
  asignado: { texto: 'Asignado', color: colores.primario },
  creado: { texto: 'Creado', color: colores.textoSecundario },
};

function Certificado({ certificado: x, actual, alElegir }: { certificado: CertificadoOrdenRevision; actual: boolean; alElegir: (idInforme: number) => void }) {
  const id = x.idInforme;
  const estado = ESTADOS_CERTIFICADO[x.estado ?? ''] ?? ESTADOS_CERTIFICADO.creado;
  const fecha = (v: string | null, vacio = '—') => (v ? textoFechaHora(v) : vacio);
  const filas: [string, string][] = [
    ['TIPO DE CERTIFICADO', x.tipoCertificado || '—'],
    ['N° DE CERTIFICADO', x.numeroCertificado || '—'],
    ['INICIO DE CALIBRACIÓN', fecha(x.inicioCalibracion)],
    ['FIN DE CALIBRACIÓN', fecha(x.finCalibracion, x.enCalibracion ? 'En curso' : '—')],
    ['METRÓLOGO', x.metrologo || 'Sin metrólogo'],
    ['EMISIÓN', fecha(x.emitidoEn)],
    ['SUBIDO POR', x.subidoPor || '—'],
    ['ENVÍO AL CLIENTE', fecha(x.enviadoEn, 'Pendiente')],
  ];
  return (
    <Pressable
      onPress={() => (id !== null && !actual ? alElegir(id) : undefined)}
      disabled={id === null || actual}
      style={[estilos.certificado, actual && estilos.equipoActual]}
      accessibilityRole="button"
      accessibilityState={{ selected: actual, disabled: id === null }}
    >
      <View style={estilos.certificadoCabecera}>
        <Ionicons name="ribbon-outline" size={24} color={estado.color} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={estilos.equipoNombre}>{x.equipo || x.codigoEquipo || 'Equipo'}</Text>
          <Text style={estilos.equipoLinea}>{[x.codigoEquipo, x.serie ? `Serie ${x.serie}` : null].filter(Boolean).join(' · ')}</Text>
        </View>
        <Text style={[estilos.chip, { color: estado.color, borderColor: estado.color }]}>{estado.texto}</Text>
      </View>
      {!!x.nombreArchivo && (
        <View style={estilos.archivo}>
          <Ionicons name="document-outline" size={16} color={colores.verde} />
          <Text style={estilos.archivoTexto} numberOfLines={1}>{x.nombreArchivo}</Text>
        </View>
      )}
      <View style={estilos.datos}>
        {filas.map(([titulo, valor]) => (
          <View key={titulo} style={estilos.dato}>
            <Text style={estilos.datoTitulo}>{titulo}</Text>
            <Text style={estilos.datoValor}>{valor}</Text>
          </View>
        ))}
      </View>
      {id !== null && <Text style={estilos.viendo}>{actual ? 'Viendo su calibración abajo' : 'Ver su calibración'}</Text>}
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  kpi: { width: '47%', flexGrow: 1, backgroundColor: colores.blanco, borderWidth: 1, borderColor: colores.bordeSuave, borderRadius: radios.tarjeta, padding: 12, gap: 4 },
  kpiValor: { fontSize: 20, fontWeight: '800', color: colores.titulo },
  certificado: { gap: 12, backgroundColor: colores.blanco, borderWidth: 1, borderColor: colores.bordeSuave, borderRadius: radios.tarjeta, padding: 12 },
  certificadoCabecera: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chip: { fontSize: 12, fontWeight: '800', borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  archivo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  archivoTexto: { flex: 1, fontSize: 13, fontWeight: '700', color: colores.titulo },
  seccion: { fontSize: 13, fontWeight: '800', letterSpacing: 1.2, color: colores.textoSecundario, marginTop: 20, marginBottom: 10 },
  tarjeta: { backgroundColor: colores.blanco, borderWidth: 1, borderColor: colores.bordeSuave, borderRadius: radios.tarjeta, padding: 14 },
  datos: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  dato: { width: '47%', flexGrow: 1, gap: 2 },
  datoTitulo: { fontSize: 10.5, fontWeight: '700', letterSpacing: 0.8, color: colores.textoSecundario },
  datoValor: { fontSize: 14.5, color: colores.titulo, lineHeight: 20 },
  lista: { gap: 8 },
  equipo: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colores.blanco, borderWidth: 1, borderColor: colores.bordeSuave, borderRadius: radios.tarjeta, padding: 12 },
  equipoActual: { borderColor: colores.primario, borderWidth: 2 },
  equipoNombre: { fontSize: 14.5, fontWeight: '800', color: colores.titulo },
  equipoLinea: { fontSize: 13, color: colores.textoSecundario },
  viendo: { fontSize: 12, fontWeight: '800', color: colores.primario },
});
