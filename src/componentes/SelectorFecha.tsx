import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colores, radios } from '@/tema/colores';
import { fechaConDia, moverMes, nombreMes, semanasDelMes, sumarDias } from '@/utilidades/reprogramacionPendientes';

const CABECERA = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

/**
 * Elegir una fecha futura sin escribirla: atajos (mañana, en 2 días, en una semana) y un calendario del mes.
 * Solo se pueden elegir fechas posteriores a `hoy` («yyyy-MM-dd», Lima). Devuelve la fecha como «yyyy-MM-dd».
 */
export function SelectorFecha(props: { valor: string; onCambio: (fecha: string) => void; hoy: string; deshabilitado?: boolean }) {
  const inicial = props.valor || sumarDias(props.hoy, 1);
  const [vista, setVista] = useState({ anio: Number(inicial.slice(0, 4)), mes: Number(inicial.slice(5, 7)) - 1 });
  const manana = sumarDias(props.hoy, 1);
  const atajos = [
    { texto: 'Mañana', fecha: manana },
    { texto: 'En 2 días', fecha: sumarDias(props.hoy, 2) },
    { texto: 'En 1 semana', fecha: sumarDias(props.hoy, 7) },
  ];
  const anterior = vista.anio * 12 + vista.mes <= Number(manana.slice(0, 4)) * 12 + Number(manana.slice(5, 7)) - 1;

  function elegir(fecha: string) {
    props.onCambio(fecha);
    setVista({ anio: Number(fecha.slice(0, 4)), mes: Number(fecha.slice(5, 7)) - 1 });
  }

  return (
    <View style={{ gap: 8 }} testID="selector-fecha">
      <View style={estilos.fila}>
        {atajos.map((a) => (
          <Pressable
            key={a.texto}
            onPress={() => elegir(a.fecha)}
            disabled={props.deshabilitado}
            style={[estilos.atajo, props.valor === a.fecha && estilos.atajoActivo]}
            accessibilityRole="button"
            accessibilityState={{ selected: props.valor === a.fecha }}
          >
            <Text style={[estilos.atajoTexto, props.valor === a.fecha && { color: colores.blanco }]}>{a.texto}</Text>
          </Pressable>
        ))}
      </View>

      <View style={estilos.calendario}>
        <View style={estilos.mesFila}>
          <Pressable onPress={() => setVista(moverMes(vista.anio, vista.mes, -1))} disabled={anterior || props.deshabilitado} hitSlop={10} accessibilityRole="button" accessibilityLabel="Mes anterior" style={anterior && { opacity: 0.3 }}>
            <Ionicons name="chevron-back" size={22} color={colores.titulo} />
          </Pressable>
          <Text style={estilos.mesTexto}>{nombreMes(vista.anio, vista.mes)}</Text>
          <Pressable onPress={() => setVista(moverMes(vista.anio, vista.mes, 1))} disabled={props.deshabilitado} hitSlop={10} accessibilityRole="button" accessibilityLabel="Mes siguiente">
            <Ionicons name="chevron-forward" size={22} color={colores.titulo} />
          </Pressable>
        </View>
        <View style={estilos.fila}>
          {CABECERA.map((d, i) => (
            <Text key={i} style={estilos.diaSemana}>
              {d}
            </Text>
          ))}
        </View>
        {semanasDelMes(vista.anio, vista.mes).map((semana, i) => (
          <View key={i} style={estilos.fila}>
            {semana.map((dia, j) => {
              if (!dia) return <View key={j} style={estilos.celda} />;
              const pasado = dia <= props.hoy;
              const activo = dia === props.valor;
              return (
                <Pressable
                  key={j}
                  onPress={() => elegir(dia)}
                  disabled={pasado || props.deshabilitado}
                  style={[estilos.celda, activo && estilos.celdaActiva]}
                  accessibilityRole="button"
                  accessibilityLabel={fechaConDia(dia)}
                  accessibilityState={{ disabled: pasado, selected: activo }}
                >
                  <Text style={[estilos.celdaTexto, pasado && { color: colores.placeholder }, activo && { color: colores.blanco, fontWeight: '800' }]}>{Number(dia.slice(8, 10))}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      <Text style={estilos.elegida} testID="fecha-elegida">
        {props.valor ? fechaConDia(props.valor) : 'Elige la nueva fecha'}
      </Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  fila: { flexDirection: 'row', gap: 6 },
  atajo: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colores.primario, borderRadius: radios.campo, backgroundColor: colores.blanco },
  atajoActivo: { backgroundColor: colores.primario },
  atajoTexto: { color: colores.primario, fontSize: 13.5, fontWeight: '700' },
  calendario: { borderWidth: 1, borderColor: colores.borde, borderRadius: radios.campo, padding: 8, gap: 4 },
  mesFila: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4, paddingBottom: 4 },
  mesTexto: { fontSize: 15, fontWeight: '800', color: colores.titulo, textTransform: 'capitalize' },
  diaSemana: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '700', color: colores.textoSecundario },
  celda: { flex: 1, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19 },
  celdaActiva: { backgroundColor: colores.primario },
  celdaTexto: { fontSize: 14.5, color: colores.texto },
  elegida: { fontSize: 14, fontWeight: '800', color: colores.primario, textAlign: 'center', textTransform: 'capitalize' },
});
