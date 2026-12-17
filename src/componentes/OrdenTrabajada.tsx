import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { EquipoOrdenRevision, OrdenRevision } from '@/api/informesRevision';
import { Aviso } from '@/componentes/Aviso';
import { colores, radios } from '@/tema/colores';
import { textoFechaHora } from '@/utilidades/informesRevision';

/**
 * "Todo lo trabajado" en una OS / OM finalizada (Informes y Certificados): datos de la orden, su cierre y cada equipo con su informe y su firma. Solo lectura:
 * tocar un equipo con informe muestra ese informe completo debajo.
 */
export function OrdenTrabajada({ orden, idInformeActual, alElegir }: { orden: OrdenRevision; idInformeActual: number; alElegir: (idInforme: number) => void }) {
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
      <Aviso tipo="info" mensaje="Esta orden ya está finalizada: aquí solo puedes verla. Para modificarla o aprobarla, entra a la intranet." />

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

      <Text style={estilos.seccion}>{orden.detalle.length === 1 ? 'EQUIPO' : `EQUIPOS (${orden.detalle.length})`}</Text>
      <View style={estilos.lista}>
        {orden.detalle.map((e, i) => (
          <Equipo key={e.idInforme ?? `sin-${i}`} equipo={e} actual={e.idInforme === idInformeActual} alElegir={alElegir} />
        ))}
      </View>

      <Text style={estilos.seccion}>INFORME SELECCIONADO</Text>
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

const estilos = StyleSheet.create({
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
