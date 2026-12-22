import type { CabeceraInforme } from '@/api/informe';
import { posicionesPorTipo, tipoFormatoDe } from '@/utilidades/formatoEquipo';
import { documentoCertificado } from '@/utilidades/hojaCertificadoHtml';
import { LOGO_TOTAL_WEIGHT } from '@/utilidades/logoTotalWeight';

/**
 * La HOJA de la cabecera del informe armada en el teléfono (la única página de los PDF sin señal): el mismo diseño que `HojaCabeceraPdf` del servidor, según el trabajo
 * del equipo («mantenimiento» → Informe de Mantenimiento y Ajuste; «servicio» → Informe de Servicio). Con `enBlanco` lo que se registra en planta sale vacío.
 * Funciones puras: todo texto del servidor se escapa.
 */
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const t = (s: string | null | undefined): string => (s && s.trim() ? esc(s.trim()) : '');
const unir = (...p: (string | null | undefined)[]): string => p.map(t).filter(Boolean).join(' / ');
const num = (n: number | null | undefined): string => (n === null || n === undefined ? '' : String(Math.round(n * 10000) / 10000));
const fechaCorta = (f: string | null | undefined): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(f ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : t(f);
};

/** Sin el dato (cabecera guardada por una versión anterior) se asume mantenimiento. */
export const esMantenimiento = (c: CabeceraInforme): boolean => c.datos.formato !== 'servicio';
export const tituloHoja = (c: CabeceraInforme): string => (esMantenimiento(c) ? 'INFORME DE MANTENIMIENTO Y AJUSTE' : 'INFORME DE SERVICIO');

/** Casilla de motivo del Informe de Servicio (igual que el servidor). */
export const motivoDe = (trabajo: string | null | undefined): 'correctivo' | 'instalacion' | 'asistencia' | 'otro' =>
  trabajo === 'MANTENIMIENTO_CORR' || trabajo === 'REPARACION' ? 'correctivo' : trabajo === 'INSTALACION' ? 'instalacion' : trabajo === 'VERIFICACION' ? 'asistencia' : 'otro';

const casillaEquipo = (tipo: string | null | undefined): string | null => {
  if (!tipo) return null;
  if (tipo === 'balanza_laboratorio' || tipo === 'balanza_precision_analitica') return 'Laboratorio';
  if (tipo === 'balanza_comercial_sobremesa') return 'Sobremesa';
  if (tipo === 'balanza_plataforma_industrial') return 'Plataforma';
  return tipo === 'bascula_camionera' ? 'Camiones' : 'Otros';
};

const casilla = (texto: string, marcada: boolean): string => `<span class="ck"><b>${texto}</b><i>${marcada ? 'X' : ''}</i></span>`;
const dato = (rotulo: string, valor: string): string => `<tr><td class="rt">${rotulo}</td><td>${valor}</td></tr>`;
const renglones = (titulo: string, textos: string[], minimo: number): string =>
  `<div class="rotulo">${titulo}</div><div class="reng">${Array.from({ length: Math.max(minimo, textos.length) }, (_, i) => `<div>${textos[i] ?? '&nbsp;'}</div>`).join('')}</div>`;

/** Datos de la empresa que van en el membrete (los mismos de `HojaCabeceraPdf` en el servidor). */
const EMPRESA = [
  'Jr. Alfonso Bernal Montoya Nº 1020 Urb. San Amadeo de Garagay S.M.P. - Lima',
  'Telf.: 569-9749 / 569-9750 / 569-9751 &nbsp; Entel: 983512979 / 983513075',
  'Web site: www.totalweight.com &nbsp;&nbsp;&nbsp; E-mail: comercial@totalweight.com',
];

/** Logo y datos de la empresa arriba; debajo el título, el N° y el estado del documento. */
export function encabezadoHoja(c: CabeceraInforme, marca: string, nota: string = ''): string {
  const d = c.datos;
  return `<div class="enc"><div class="memb"><div class="marca"><img src="${LOGO_TOTAL_WEIGHT}" alt="Total Weight"></div><div class="empresa">${EMPRESA.map((l) => `<div>${l}</div>`).join('')}</div></div>
    <div class="titulo"><div class="doc izq"><b>${marca}</b>${nota ? `<div>${nota}</div>` : ''}</div><div class="tit">${tituloHoja(c)}</div>
    <div class="doc">${d.generado && d.numeroInforme ? `N° ${esc(d.numeroInforme)}` : 'N° se asigna al generar'}</div></div></div>`;
}

/** Posiciones de excentricidad que fija el tipo de equipo (una por celda: plataforma 4, camiones las que tenga); null = las 5 de siempre. Misma regla que `HojaCabeceraPdf` del servidor. */
function posicionesExcentricidad(c: CabeceraInforme): number | null {
  if (!esMantenimiento(c)) return null;
  const f = c.detalle.formato;
  return posicionesPorTipo(tipoFormatoDe(f, c.detalle.tipoEquipo), f?.cantidadCeldas ?? (c.detalle.celdas.length > 0 ? c.detalle.celdas.length : 4));
}

function ensayos(c: CabeceraInforme, enBlanco: boolean): string {
  const porCelda = posicionesExcentricidad(c);
  const posiciones = porCelda ?? 5;
  // Hasta 6 columnas por fila; si pasan, se reparten en filas parejas
  const porFila = posiciones <= 6 ? posiciones : Math.ceil(posiciones / Math.ceil(posiciones / 6));
  const pesaje = enBlanco ? [] : c.pruebasGenerales.pesaje;
  const exc = enBlanco ? [] : c.pruebasGenerales.excentricidad;
  const tablasPesaje = Array.from({ length: Math.max(1, Math.ceil(pesaje.length / 5)) }, (_, n) => {
    const tramo = pesaje.slice(n * 5, n * 5 + 5);
    const fila = (rotulo: string, valor: (i: number) => string) => `<tr><td class="rt">${rotulo}</td>${[0, 1, 2, 3, 4].map((i) => `<td class="c">${valor(i)}</td>`).join('')}</tr>`;
    return `<table class="g pes">${fila('c ( )', (i) => num(tramo[i]?.carga))}${fila('Antes', () => '')}${fila('Después', (i) => num(tramo[i]?.indicacion))}</table>`;
  }).join('');
  const tablasExc = Array.from({ length: Math.max(1, exc.length) }, (_, n) => {
    const g = exc[n];
    const filas: string[] = [];
    for (let inicio = 1; inicio <= posiciones; inicio += porFila) {
      const cols = Array.from({ length: porFila }, (_, k) => inicio + k);
      filas.push(`<tr>${cols.map((i) => `<td class="c rt">${i <= posiciones ? i : ''}</td>`).join('')}</tr>
      <tr>${cols.map((i) => `<td class="c">${i <= posiciones ? num(g?.lecturas.find((l) => l.orden === i)?.indicacion) : ''}</td>`).join('')}</tr>`);
    }
    return `<table class="g"><tr><td colspan="${porFila}" class="rt">c ( ${g ? num(g.carga) : ''} )</td></tr>${filas.join('')}</table>`;
  }).join('');
  // Dónde va cada posición de carga sobre el plato: 1 al centro y 2-3-4-5 en las esquinas
  const columnas = porCelda === null ? 0 : porCelda <= 2 ? porCelda : Math.ceil(porCelda / 2);
  const croquis =
    porCelda === null
      ? '<div class="croquis"><div><span>2</span><span>5</span></div><div class="cen">1</div><div><span>3</span><span>4</span></div></div>'
      : `<div class="croquis">${Array.from({ length: Math.ceil(porCelda / columnas) }, (_, f) => `<div style="justify-content:space-around">${Array.from({ length: Math.min(columnas, porCelda - f * columnas) }, (_, k) => `<span>${f * columnas + k + 1}</span>`).join('')}</div>`).join('')}</div>`;
  // Balanza de camiones: el ensayo de carga rodante se llena a mano, como en el formato impreso
  const f = c.detalle.formato;
  const camiones = tipoFormatoDe(f, c.detalle.tipoEquipo) === 'camiones';
  const rodante = camiones
    ? `<div class="nopart" style="margin-top:4px"><div class="rotulo">ENSAYO DE CARGA RODANTE</div><table class="g"><tr><td class="rt"></td><td class="c rt">Carga L (kg)</td><td class="c rt">Salida I (kg)</td></tr>${['Inicio', 'Medio', 'Final'].map((x) => `<tr><td class="rt">${x}</td><td class="c"></td><td class="c"></td></tr>`).join('')}</table></div>`
    : '';
  return `<div class="dos nopart"><div style="flex:11"><div class="rotulo">ENSAYO DE PESAJE</div>${tablasPesaje}</div><div style="flex:9"><div class="exc"><span class="rotulo">ENSAYO DE EXCENTRICIDAD</span>${croquis}</div>${tablasExc}</div></div>${rodante}`;
}

export function hojaCabecera(c: CabeceraInforme, enBlanco: boolean): string {
  const d = c.datos;
  const mant = esMantenimiento(c);
  const marcada = casillaEquipo(c.detalle.tipoEquipo);
  const motivo = motivoDe(d.trabajoCodigo);
  const taller = d.trabajoCodigo === 'TALLER';
  const presupuestar = !enBlanco && !!c.diagnostico.precotizacion;
  const pasos = [...c.detalle.checklist].sort((a, b) => a.orden - b.orden);
  const fallas = enBlanco ? [] : c.fallas.map((f) => `${t(f.clasificacionNombre ?? f.clasificacion)}: ${t(f.descripcion)}`);
  const recomendaciones = enBlanco ? [] : c.recomendaciones.map((r) => [t(r.titulo), t(r.descripcion)].filter(Boolean).join(' — '));

  const motivoHtml = mant ? '' : `<div class="linea"><span class="rotulo">MOTIVO DE INTERVENCIÓN:</span>${casilla('Correctivo', motivo === 'correctivo')}${casilla('Instalación', motivo === 'instalacion')}
    ${casilla('Asistencia Cal.', motivo === 'asistencia')}${casilla('Otro', motivo === 'otro' && !!d.trabajo)}<span class="subr">${motivo === 'otro' ? t(d.trabajo) : ''}</span></div>`;

  const equipo = `<div class="dos"><div class="barra" style="flex:2">DATOS DEL EQUIPO</div>${mant ? '' : '<div class="barra" style="flex:1;text-align:left">Última intervención</div>'}</div>
    <div class="linea">${['Laboratorio', 'Sobremesa', 'Unicelda', 'Plataforma', 'Camiones', 'Otros'].map((x) => casilla(x, marcada === x)).join('')}</div>
    <div class="dos"><table class="g" style="flex:5">${dato('Marca', t(d.marca))}${dato('Modelo', t(d.modelo))}</table>
      <table class="g" style="flex:5">${dato('Serie', t(d.numSerie))}${dato('Código', unir(d.codigoCliente, d.codigoTw))}</table>
      <table class="g" style="flex:4"><tr><td class="rt">Max</td><td colspan="3">${t(d.capacidadMax)}</td></tr><tr><td class="rt">d</td><td>${t(d.d)}</td><td class="rt">e</td><td>${t(d.e)}</td></tr></table></div>
    <table class="g">${dato('Ubic.', t(d.ubicacion))}</table>`;

  const detalle = mant
    ? `<div class="linea">${casilla('SERVICIO EN PLANTA', !taller)}${casilla('SERVICIO EN OFICINAS', taller)}</div>
      <div class="dos"><div style="flex:1"><div class="rotulo">DETALLE DEL SERVICIO</div><table class="chk">${pasos
        .map((p) => `<tr><td>${t(p.titulo)}</td><td class="x">${!enBlanco && p.marcado ? 'X' : ''}</td></tr>`)
        .join('')}</table></div><div style="flex:1">${renglones('DESCRIPCIÓN COMPLEMENTARIA DEL MANTENIMIENTO', fallas, Math.max(11, pasos.length))}</div></div>
      ${renglones('OBSERVACIONES Y/O RECOMENDACIONES', recomendaciones, 6)}<div class="rotulo">ENSAYOS</div>`
    : `${renglones('DETALLE DEL SERVICIO', enBlanco ? [] : [...pasos.filter((p) => p.marcado).map((p) => t(p.titulo)), ...fallas], 10)}
      <div class="dos"><div style="flex:3">${renglones('OBSERVACIONES Y/O RECOMENDACIONES', recomendaciones, 6)}</div><div style="flex:2"><div class="rotulo">DIBUJO</div><div class="dibujo"></div></div></div>`;

  // Informe de Servicio: opciones en fila y los renglones debajo, a lo ancho. Mantenimiento: columna derecha, con las opciones una debajo de otra.
  const comercial = (opciones: string[], enFila: boolean) => {
    const casillas = opciones.map((o) => casilla(o, presupuestar && o === 'PRESUPUESTAR')).join('');
    const rayas = '<div class="raya"></div>'.repeat(5);
    return enFila
      ? `<div class="comfila"><div class="comtit">INFORMACIÓN COMERCIAL</div><div class="linea">${casillas}</div><div class="reng">${'<div>&nbsp;</div>'.repeat(5)}</div></div>`
      : `<div class="com"><div class="comtit">INFORMACIÓN COMERCIAL</div><div class="comcuerpo"><div class="col">${casillas}</div>${rayas}</div></div>`;
  };
  const fechas = `<table class="g">${dato('Fecha del servicio', fechaCorta(d.fecha))}${dato('Hora Inicial', t(d.horaInicio))}${dato('Hora Final', t(d.horaFin))}</table>`;
  const firmas = `<div class="dos firmas"><div><div class="firma"></div><div class="rotulo cen">Técnico responsable</div><div>Nombre: ${t(d.tecnico)}</div></div>
    <div><div class="firma"></div><div class="rotulo cen">Cliente (Firma y Sello)</div>${['Nombre:', 'Cargo:', 'Teléfono:'].map((e) => `<div style="display:flex;align-items:flex-end;height:14px"><span>${e}&nbsp;</span><span style="flex:1;border-bottom:0.5px solid #1f3a8a;height:11px"></span></div>`).join('')}</div></div>`;
  const cierre = mant
    ? `<div class="nopart dos"><div style="flex:8"><div class="dos"><div style="flex:1">${fechas}</div><div class="sticker" style="flex:1"><div class="rotulo">¿El sticker fue pegado?</div><div>(Llenado por cliente)</div>${casilla('Sí', false)}${casilla('No', false)}</div></div>${firmas}</div>
        <div style="flex:4">${comercial(['CONFORME', 'REGULARIZAR', 'PRESUPUESTAR'], false)}</div></div>`
    : `<div class="nopart"><div class="dos"><div style="flex:2">${fechas}</div><div style="flex:5">${firmas}</div></div>${comercial(['SIN COSTO', 'REGULARIZAR', 'PRESUPUESTAR'], true)}</div>`;

  return `<div class="hoja">
    <div class="cli"><table style="flex:1">${dato('Empresa :', unir(d.empresa, d.ruc ? `RUC ${d.ruc}` : null))}${dato('Dirección :', t(d.direccion))}${dato('Contacto :', unir(d.contacto, d.contactoTelefono, d.contactoCorreo))}</table>
      <table style="width:130px">${dato('RQ', t(d.numeroRq))}${dato(t(d.tipoOrden), t(d.numeroOs))}</table></div>
    ${motivoHtml}${equipo}${detalle}${ensayos(c, enBlanco)}
    <div class="reco nopart"><div class="rotulo">RECOMENDACIÓN IMPORTANTE</div>Este equipo debe ser conectado a una línea de alimentación de 220 V VAC 60 Hz, estabilizada, libre de motores, circuito de alumbrado o equipo que genere ruido eléctrico. Además debe disponer de línea a tierra independiente, siendo los valores recomendados: LN=220 VAC ± 2%; LT=220 VAC ± 2%; NT=Máx. 0.5 VAC. El incumplimiento de lo anterior puede causar daños a los equipos y pérdida de garantía sobre estos.</div>
    ${cierre}
    <div class="codigo"><span>${mant ? 'STW10-01' : 'STW11-01'}</span><span>${mant ? '2013-03-20' : '2015-03-12'}</span></div>
  </div>
  <div class="area">SERVICIO TÉCNICO</div>`;
}

/** Estilos de la hoja y de su encabezado. */
export const ESTILOS_HOJA = `
  .enc { margin-bottom: 4px; } .memb { display: flex; align-items: center; gap: 10px; } .marca { width: 160px; } .marca img { display: block; width: 160px; }
  .empresa { flex: 1; text-align: right; color: #1E4E9B; font-size: 7.6px; line-height: 1.45; } .titulo { display: flex; align-items: flex-end; }
  .tit { flex: 1; text-align: center; color: #1E4E9B; font-size: 14px; font-weight: bold; } .doc { width: 125px; text-align: right; font-size: 9px; } .doc.izq { text-align: left; font-size: 8px; } .doc b { color: #C62828; font-size: 8px; }
  .codigo { display: flex; justify-content: space-between; font-size: 7px; color: #1E4E9B; margin-bottom: 0 !important; }
  .area { text-align: right; color: #C62828; font-size: 10px; font-weight: bold; margin-top: 3px; }
  .exc { display: flex; align-items: center; justify-content: space-between; margin-bottom: 2px; }
  .croquis { width: 52px; border: 0.6px solid #1E4E9B; padding: 0 6px; font-size: 8px; line-height: 10px; color: #1E4E9B; } .croquis div { display: flex; justify-content: space-between; } .croquis div.cen { justify-content: center; }
  .sticker { display: flex; flex-direction: column; align-items: center; gap: 3px; font-size: 8px; color: #1E4E9B; }
  .hoja { border: 1.2px solid #C62828; padding: 5px; font-size: 9.5px; color: #111827; } .hoja > * { margin-bottom: 5px; }
  .hoja .rotulo, .hoja .rt { color: #1E4E9B; font-weight: bold; } .hoja .dos { display: flex; gap: 8px; align-items: flex-start; } .hoja .dos > * { margin-bottom: 0; }
  .cli { display: flex; gap: 8px; border: 0.8px solid #1E4E9B; padding: 3px; } .cli table { border-collapse: collapse; } .cli td { padding: 0.5px 2px; vertical-align: top; } .cli td.rt { white-space: nowrap; width: 1%; }
  .hoja table.g { width: 100%; border-collapse: collapse; } .hoja table.g td { border: 0.6px solid #1E4E9B; padding: 1px 3px; height: 14px; } .hoja table.g td.rt { white-space: nowrap; width: 48px; } .hoja td.c { text-align: center; }
  .hoja .dos > table.g { width: auto; } .hoja table.pes { table-layout: fixed; } .hoja table.pes td.rt { width: 52px; }
  .linea { display: flex; align-items: center; justify-content: space-between; gap: 8px; } .col .ck { display: flex; margin-top: 3px; }
  .ck { display: inline-flex; align-items: center; gap: 3px; color: #1E4E9B; } .ck i { display: inline-block; width: 13px; height: 10px; border: 0.8px solid #1E4E9B; text-align: center; font-style: normal; font-size: 8px; line-height: 10px; color: #111827; }
  .subr { flex: 1; border-bottom: 0.5px solid #1E4E9B; min-height: 11px; }
  .barra { border: 0.6px solid #1E4E9B; text-align: center; color: #1E4E9B; font-weight: bold; padding: 1px 3px; }
  .reng { border: 0.6px solid #1E4E9B; } .reng div { border-bottom: 0.4px solid #1E4E9B; min-height: 13px; padding: 0 3px; }
  table.chk { width: 100%; border-collapse: collapse; } table.chk td { color: #1E4E9B; height: 13.5px; padding: 0; } table.chk td.x { border: 0.5px solid #1E4E9B; width: 18px; text-align: center; color: #111827; font-weight: bold; }
  .dibujo { border: 0.6px solid #1E4E9B; height: 82px; }
  .reco { border-top: 0.8px solid #C62828; padding-top: 3px; font-size: 7.5px; color: #1E4E9B; }
  .comtit { color: #1E4E9B; font-weight: bold; text-align: center; padding: 2px; }
  .com { border: 0.8px solid #1E4E9B; } .com .comtit { border-bottom: 0.6px solid #1E4E9B; } .comcuerpo { padding: 7px; }
  .com .col .ck { justify-content: space-between; } .com .col .ck i { width: 18px; } .com .raya { border-bottom: 0.4px solid #1E4E9B; height: 13px; }
  .comfila > * { margin-top: 3px; } .comfila .comtit { width: 190px; border: 0.6px solid #1E4E9B; margin-top: 0; } .comfila .linea { justify-content: flex-start; gap: 34px; }
  .firmas { gap: 20px !important; } .firmas > div { flex: 1; } .firma { height: 30px; border-bottom: 0.8px solid #1E4E9B; } .cen { text-align: center; }
  .nopart { page-break-inside: avoid; }
`;

/** Tamaño A4 en puntos para expo-print (sin esto sale en Carta). */
export const PAPEL_A4 = { width: 595, height: 842 };

/**
 * Reducción para que la hoja entre en UNA página: la hoja base deja holgura y solo lo que la alarga (renglones de más, otra tabla de ensayo) la achica.
 * Se estima en TypeScript porque al imprimir no se puede medir el documento.
 */
export function escalaHoja(c: CabeceraInforme, enBlanco: boolean): number {
  if (enBlanco) return 1;
  const lineas = (textos: string[], porLinea: number): number => textos.reduce((n, x) => n + Math.max(1, Math.ceil(x.length / porLinea)), 0);
  const fallas = c.fallas.map((f) => `${f.clasificacionNombre ?? f.clasificacion}: ${f.descripcion ?? ''}`);
  const recomendaciones = c.recomendaciones.map((r) => `${r.titulo} ${r.descripcion ?? ''}`);
  let renglonesDeMas: number;
  if (esMantenimiento(c)) {
    const minimo = Math.max(11, c.detalle.checklist.length);
    renglonesDeMas = Math.max(0, lineas(fallas, 55) - minimo) + Math.max(0, lineas(recomendaciones, 120) - 6);
  } else {
    const detalle = [...c.detalle.checklist.filter((p) => p.marcado).map((p) => p.titulo), ...fallas];
    renglonesDeMas = Math.max(0, lineas(detalle, 120) - 12) + Math.max(0, lineas(recomendaciones, 65) - 6);
  }
  const tablasDeMas = Math.max(Math.max(0, Math.ceil(c.pruebasGenerales.pesaje.length / 5) - 1), Math.max(0, c.pruebasGenerales.excentricidad.length - 1));
  const extra = renglonesDeMas * 14 + tablasDeMas * 50;
  return Math.max(0.5, Math.min(1, Math.floor((1030 / (950 + extra)) * 100) / 100));
}

/** El documento completo, siempre en una sola página: el informe de la OS o, en una OM, el certificado. */
export function documentoHoja(c: CabeceraInforme, marca: string, enBlanco: boolean, nota: string): string {
  if (c.datos.tipoOrden === 'OM') return documentoCertificado(c, marca, enBlanco, nota);
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: A4; margin: 30px; }
    body { font-family: Helvetica, Arial, sans-serif; font-size: 11px; color: #0F172A; margin: 0; }
    ${ESTILOS_HOJA}
  </style></head><body><div style="zoom:${escalaHoja(c, enBlanco)}">
    ${encabezadoHoja(c, marca, nota)}
    ${hojaCabecera(c, enBlanco)}
  </div></body></html>`;
}
