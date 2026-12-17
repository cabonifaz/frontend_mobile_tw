import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { PasoChecklist } from '@/api/informe';
import { Selector } from '@/componentes/Selector';
import { colores, radios } from '@/tema/colores';
import { FORMAS, alternarFormato } from './detalleServicioFormatoAyudas';
import { MAX_CELDAS } from '@/utilidades/informe';
import { TIPOS_FORMATO, celdasDe, esPasoComun, renglonesDe, type FormatoEquipo, type Renglon, type TipoFormato } from '@/utilidades/formatoEquipo';

interface Props {
  editable: boolean;
  tipo: TipoFormato;
  formato: FormatoEquipo;
  onFormato: (cambios: FormatoEquipo) => void;
  checklist: PasoChecklist[];
  marcados: Set<string>;
  onMarcados: (m: Set<string>) => void;
  celdas: string[];
  onCeldas: (c: string[]) => void;
  cantidadCeldas: number;
  onCantidadCeldas: (n: number) => void;
  suma: string;
  onSuma: (t: string) => void;
  comp: string;
  onComp: (t: string) => void;
  anillos: boolean | null;
  onAnillos: (v: boolean) => void;
}

/** Detalle Serv. del informe de mantenimiento: los campos y el checklist cambian con el tipo de equipo (ver `utilidades/formatoEquipo`). */
export function DetalleServicioFormato(p: Props) {
  const { editable, tipo, formato } = p;
  const renglones = renglonesDe(tipo);
  const titulos = new Map(p.checklist.map((x) => [x.codigo, x.titulo]));
  const comunes = p.checklist.filter((x) => esPasoComun(x.codigo));
  const nCeldas = celdasDe(tipo, p.cantidadCeldas);

  const codigosVisibles = [...comunes.map((x) => x.codigo), ...renglones.flatMap((r) => (r.clase === 'paso' && titulos.has(r.codigo) ? [r.codigo] : []))];
  const propias = renglones.flatMap((r) => (r.clase === 'casilla' ? [r.campo] : []));
  const todos = codigosVisibles.every((c) => p.marcados.has(c)) && propias.every((c) => !!formato[c]);

  function marcarTodos() {
    const r = alternarFormato(p.marcados, codigosVisibles, propias, !todos);
    p.onMarcados(r.marcados);
    if (propias.length > 0) p.onFormato(r.casillas);
  }

  const casilla = (clave: string, texto: string, marcada: boolean, alTocar: () => void) => (
    <Pressable key={clave} onPress={() => editable && alTocar()} style={estilos.check} accessibilityRole="checkbox" accessibilityState={{ checked: marcada }} testID={`check-${clave}`}>
      <Ionicons name={marcada ? 'checkbox' : 'square-outline'} size={26} color={marcada ? colores.primario : colores.textoSecundario} />
      <Text style={estilos.checkTexto}>{texto}</Text>
    </Pressable>
  );

  const paso = (codigo: string) =>
    casilla(codigo, titulos.get(codigo) ?? codigo, p.marcados.has(codigo), () => {
      const n = new Set(p.marcados);
      if (n.has(codigo)) n.delete(codigo);
      else n.add(codigo);
      p.onMarcados(n);
    });

  const campo = (clave: string, texto: string, valor: string, alCambiar: (t: string) => void, numerico: boolean, habilitado = true) => (
    <View key={clave} style={[estilos.campo, !habilitado && { opacity: 0.5 }]}>
      <Text style={estilos.ayuda}>{texto}</Text>
      <TextInput value={valor} onChangeText={(t) => editable && habilitado && alCambiar(t)} editable={editable && habilitado} keyboardType={numerico ? 'decimal-pad' : 'default'} maxLength={numerico ? 30 : 500} style={estilos.entrada} testID={clave} />
    </View>
  );

  function renglon(r: Renglon, i: number): ReactNode {
    switch (r.clase) {
      case 'paso':
        return titulos.has(r.codigo) ? paso(r.codigo) : null;
      case 'casilla':
        return casilla(r.campo, r.texto, !!formato[r.campo], () => p.onFormato({ [r.campo]: !formato[r.campo] }));
      case 'texto':
        return campo(r.campo, r.texto, formato[r.campo] ?? '', (t) => p.onFormato({ [r.campo]: t }), r.numerico, !r.soloSiFalta || !formato[r.soloSiFalta]);
      case 'sumatoria':
        return campo('suma-hasta', 'Pruebas de sumatoria hasta (kg)', p.suma, p.onSuma, true);
      case 'comparacion':
        return campo('comparacion-hasta', 'Pruebas por comparación de pesos hasta (kg)', p.comp, p.onComp, true);
      case 'anillos':
        return (
          <Opciones key={i} etiqueta="Tiene anillos de fijación" editable={editable} valor={p.anillos === true ? 'si' : 'no'} onCambio={(v) => p.onAnillos(v === 'si')}
            opciones={[{ valor: 'si', texto: 'Sí' }, { valor: 'no', texto: 'No' }]} />
        );
      case 'limitacion':
        return (
          <Opciones key={i} etiqueta="Sistema de limitación" editable={editable} valor={formato.sistemaLimitacion ?? 'barra'} onCambio={(v) => p.onFormato({ sistemaLimitacion: v })}
            opciones={[{ valor: 'barra', texto: 'Barra' }, { valor: 'pernos', texto: 'Pernos' }]} />
        );
    }
  }

  return (
    <>
      {editable ? (
        <Selector etiqueta="Tipo de equipo" placeholder="Elige el tipo de equipo" opciones={TIPOS_FORMATO} valor={tipo} onCambio={(v) => p.onFormato({ tipo: v as TipoFormato })} testID="tipo-formato" />
      ) : (
        <View>
          <Text style={estilos.ayuda}>Tipo de equipo</Text>
          <Text style={estilos.checkTexto}>{TIPOS_FORMATO.find((t) => t.valor === tipo)?.texto}</Text>
        </View>
      )}

      {tipo === 'determinadora' && (
        <View style={estilos.tarjeta}>
          <Text style={estilos.etiqueta}>Forma de plato</Text>
          {FORMAS.map((f) => (
            <Pressable key={f.valor} onPress={() => editable && p.onFormato({ formaPlato: f.valor })} style={estilos.check} accessibilityRole="radio" accessibilityState={{ checked: formato.formaPlato === f.valor }} testID={`plato-${f.valor}`}>
              <Ionicons name={formato.formaPlato === f.valor ? 'radio-button-on' : 'radio-button-off'} size={24} color={formato.formaPlato === f.valor ? colores.primario : colores.textoSecundario} />
              <Ionicons name={f.icono} size={24} color={colores.texto} />
              <Text style={estilos.checkTexto}>{f.texto}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {tipo === 'camiones' && (
        <View style={[estilos.tarjeta, { gap: 12 }]}>
          <Opciones etiqueta="Tipo de celdas" editable={editable} valor={formato.tipoCeldas ?? 'analogicas'} onCambio={(v) => p.onFormato({ tipoCeldas: v })}
            opciones={[{ valor: 'analogicas', texto: 'Analógicas' }, { valor: 'digitales', texto: 'Digitales' }]} />
          <Opciones etiqueta="Tipo de balanza" editable={editable} valor={formato.tipoBalanza ?? 'estandar'} onCambio={(v) => p.onFormato({ tipoBalanza: v })}
            opciones={[{ valor: 'estandar', texto: 'Estándar' }, { valor: 'multiplataforma', texto: 'Multiplataforma' }]} />
          {editable ? (
            <Selector etiqueta="Cantidad de celdas" placeholder="Elige la cantidad" opciones={Array.from({ length: MAX_CELDAS }, (_, i) => ({ valor: String(i + 1), texto: String(i + 1) }))}
              valor={String(p.cantidadCeldas)} onCambio={(v) => p.onCantidadCeldas(Number(v))} testID="cantidad-celdas" />
          ) : null}
        </View>
      )}

      {nCeldas > 0 && (
        <View style={estilos.tarjeta}>
          <View style={estilos.celdas}>
            {Array.from({ length: nCeldas }, (_, i) => (
              <View key={i} style={{ width: '48%' }}>
                <Text style={estilos.ayuda}>Celda {i + 1} (mv)</Text>
                <TextInput value={p.celdas[i] ?? ''} onChangeText={(t) => editable && p.onCeldas(Array.from({ length: Math.max(nCeldas, p.celdas.length) }, (_, j) => (j === i ? t : (p.celdas[j] ?? ''))))}
                  editable={editable} keyboardType="decimal-pad" placeholder="0.0" placeholderTextColor={colores.placeholder} style={estilos.entrada} testID={`celda-${i + 1}`} />
              </View>
            ))}
          </View>
        </View>
      )}

      {editable && (
        <Pressable onPress={marcarTodos} style={estilos.botonSecundario} accessibilityRole="button" testID="marcar-todos">
          <Text style={estilos.botonSecundarioTexto}>{todos ? 'Desmarcar todos los checks' : 'Marcar TODOS los checks'}</Text>
        </Pressable>
      )}

      <View style={estilos.tarjeta}>
        {comunes.map((x) => paso(x.codigo))}
        {renglones.map(renglon)}
      </View>
    </>
  );
}

function Opciones<T extends string>({ etiqueta, opciones, valor, onCambio, editable }: { etiqueta: string; opciones: { valor: T; texto: string }[]; valor: T; onCambio: (v: T) => void; editable: boolean }) {
  return (
    <View style={{ gap: 6, marginVertical: 6 }}>
      <Text style={estilos.ayuda}>{etiqueta}</Text>
      <View style={estilos.segmentos}>
        {opciones.map((o) => (
          <Pressable key={o.valor} onPress={() => editable && onCambio(o.valor)} style={[estilos.segmento, valor === o.valor && estilos.segmentoActivo]} accessibilityRole="button" accessibilityState={{ selected: valor === o.valor }} testID={`opcion-${o.valor}`}>
            <Text style={[estilos.segmentoTexto, valor === o.valor && { color: colores.blanco }]} numberOfLines={1}>{o.texto}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  tarjeta: { backgroundColor: colores.tarjeta, borderRadius: radios.tarjeta, borderWidth: 1, borderColor: colores.borde, padding: 14 },
  etiqueta: { fontSize: 14.5, fontWeight: '700', color: colores.titulo, marginBottom: 6 },
  ayuda: { fontSize: 13, color: colores.textoSecundario },
  campo: { gap: 6, marginVertical: 8 },
  entrada: { minHeight: 46, borderWidth: 1, borderColor: colores.borde, borderRadius: radios.boton, backgroundColor: colores.blanco, paddingHorizontal: 10, fontSize: 16, color: colores.texto },
  celdas: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  check: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46 },
  checkTexto: { flex: 1, fontSize: 15.5, color: colores.texto },
  botonSecundario: { minHeight: 48, borderRadius: radios.boton, backgroundColor: colores.primarioSuave, alignItems: 'center', justifyContent: 'center' },
  botonSecundarioTexto: { color: colores.primario, fontWeight: '700', fontSize: 15.5 },
  segmentos: { flexDirection: 'row', gap: 8 },
  segmento: { flex: 1, minHeight: 44, borderRadius: radios.boton, borderWidth: 1, borderColor: colores.borde, backgroundColor: colores.blanco, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  segmentoActivo: { backgroundColor: colores.primario, borderColor: colores.primario },
  segmentoTexto: { fontSize: 14.5, fontWeight: '600', color: colores.texto },
});
