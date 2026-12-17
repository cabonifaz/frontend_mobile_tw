import type { CabeceraInforme, CargaExcentricidadGeneral, LecturaGeneral } from '@/api/informe';
import { LOGO_TOTAL_WEIGHT } from '@/utilidades/logoTotalWeight';

/**
 * La hoja de una OM armada en el teléfono: el CERTIFICADO, en lugar del informe de la OS. Es el mismo diseño que `HojaCertificadoPdf` del servidor y la llama `documentoHoja`,
 * así que sale por los mismos sitios. Con `enBlanco` lo que se registra durante la calibración sale vacío. Funciones puras: todo texto del servidor se escapa.
 */
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const t = (s: string | null | undefined): string => (s && s.trim() ? esc(s.trim()) : '');
const unir = (...p: (string | null | undefined)[]): string => p.map(t).filter(Boolean).join(' / ');
const num = (n: number | null | undefined): string => (n === null || n === undefined ? '' : String(Math.round(n * 10000) / 10000));
const conSigno = (n: number | null | undefined): string => (n !== null && n !== undefined && n > 0 ? `+${num(n)}` : num(n));
const fechaCorta = (f: string | null | undefined): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(f ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : t(f);
};

/** Casillas de la hoja: los tipos del catálogo TIPO_CERTIFICADO_MET, en su orden. */
const TIPOS_CERTIFICADO = ['Metrológico', 'Calibración', 'Temperatura', 'Masa', 'Volumen'];

export const tituloCertificado = (c: CabeceraInforme): string => {
  const tipo = c.datos.certificado?.tipo?.trim().toUpperCase();
  if (!tipo || tipo.includes('CALIBRACIÓN CON PESAS')) return 'CERTIFICADO DE CALIBRACIÓN';
  return /^(CERTIFICADO|CONSTANCIA)/.test(tipo) ? tipo : `CERTIFICADO DE ${tipo}`;
};

/** Casilla que se marca: uno de los cinco tipos, "Otro" para lo escrito a mano o los tipos antiguos; null si todavía no se sabe. */
export const casillaTipoCertificado = (tipo: string | null | undefined): string | null => {
  const t = tipo?.trim().toLowerCase();
  if (!t) return null;
  return TIPOS_CERTIFICADO.find((x) => t === (x === 'Metrológico' ? 'certificado metrológico' : `certificado de ${x.toLowerCase()}`)) ?? 'Otro';
};

const lecturasDe = (c: CabeceraInforme): LecturaGeneral[] => [...c.pruebasGenerales.pesaje, ...c.pruebasGenerales.excentricidad.flatMap((g) => g.lecturas)];

/** El sello: null mientras los ensayos no estén finalizados (no se afirma nada todavía). */
export function conformeDe(c: CabeceraInforme): boolean | null {
  const lecturas = lecturasDe(c);
  if (!c.pruebasGenerales.finalizado || lecturas.length === 0) return null;
  if (c.pruebasGenerales.errorCritico || lecturas.some((l) => l.resultado === 'no_conforme')) return false;
  return lecturas.every((l) => l.resultado === 'conforme') ? true : null;
}

const casillaEquipo = (tipo: string | null | undefined): string | null => {
  if (!tipo) return null;
  if (tipo === 'balanza_laboratorio' || tipo === 'balanza_precision_analitica') return 'Laboratorio';
  if (tipo === 'balanza_comercial_sobremesa') return 'Sobremesa';
  if (tipo === 'balanza_plataforma_industrial') return 'Plataforma';
  return tipo === 'bascula_camionera' ? 'Camiones' : 'Otros';
};

const casilla = (texto: string, marcada: boolean): string => `<span class="ck${marcada ? ' on' : ''}">${texto}<i>${marcada ? 'X' : ''}</i></span>`;
const fila = (rotulo: string, valor: string): string => `<tr><td class="k">${rotulo}</td><td>${valor}</td></tr>`;
const resultado = (r: string | null | undefined): string => (r === 'conforme' ? '<span class="ok">Conforme</span>' : r === 'no_conforme' ? '<span class="mal">No conforme</span>' : '');

function grafica(pesaje: LecturaGeneral[]): string {
  const puntos = pesaje
    .filter((l): l is LecturaGeneral & { carga: number; error: number } => l.carga !== null && l.error !== null)
    .sort((a, b) => a.carga - b.carga);
  if (puntos.length < 2 || puntos[0].carga === puntos[puntos.length - 1].carga) return '<div class="sin">Gráfica de errores: se dibuja con dos o más cargas registradas</div>';
  const W = 300, H = 105, m = 5, izq = 30;
  const min = puntos[0].carga, max = puntos[puntos.length - 1].carga;
  const tope = Math.max(...puntos.map((l) => Math.max(Math.abs(l.error), Math.abs(l.emp ?? 0)))) || 1;
  const x = (v: number): string => (izq + ((v - min) / (max - min)) * (W - izq - m)).toFixed(1);
  const y = (v: number): string => (m + ((tope - v) / (2 * tope)) * (H - 2 * m)).toFixed(1);
  const conEmp = puntos.filter((l) => l.emp !== null);
  const banda =
    conEmp.length >= 2
      ? `<polygon points="${[...conEmp.map((l) => `${x(l.carga)},${y(Math.abs(l.emp!))}`), ...[...conEmp].reverse().map((l) => `${x(l.carga)},${y(-Math.abs(l.emp!))}`)].join(' ')}" fill="#DCFCE7" stroke="#16A34A" stroke-width=".6"/>`
      : '';
  const texto = (px: number | string, py: number | string, ancla: string, valor: string): string => `<text x="${px}" y="${py}" font-size="7" text-anchor="${ancla}" fill="#1E4E9B">${valor}</text>`;
  return `<div class="grt">Error por carga (banda verde: error máximo permitido)</div><svg viewBox="0 0 ${W} ${H + 12}" width="100%">${banda}
    <line x1="${izq}" x2="${W - m}" y1="${y(0)}" y2="${y(0)}" stroke="#94A3B8" stroke-width=".6"/>
    ${texto(izq - 4, m + 5, 'end', conSigno(tope))}${texto(izq - 4, y(0), 'end', '0')}${texto(izq - 4, H - m, 'end', num(-tope))}
    ${texto(izq, H + 9, 'start', num(min))}${texto((izq + W) / 2, H + 9, 'middle', 'Carga')}${texto(W - m, H + 9, 'end', num(max))}
    <polyline points="${puntos.map((l) => `${x(l.carga)},${y(l.error)}`).join(' ')}" fill="none" stroke="#1E4E9B" stroke-width="1.3"/>
    ${puntos.map((l) => `<circle cx="${x(l.carga)}" cy="${y(l.error)}" r="3" fill="#fff" stroke="${l.resultado === 'no_conforme' ? '#C62828' : '#1E4E9B'}" stroke-width="1.3"/>`).join('')}</svg>`;
}

function excentricidad(g: CargaExcentricidadGeneral | null): string {
  const de = (n: number) => g?.lecturas.find((l) => l.orden === n);
  const posiciones: [number, number, number][] = [[2, 14, 25], [5, 86, 25], [1, 50, 50], [3, 14, 75], [4, 86, 75]];
  return `<div class="sec">ENSAYO DE EXCENTRICIDAD${g && g.carga !== null ? ` &nbsp;·&nbsp; Carga: ${num(g.carga)}` : ''}</div>
    <div class="dos nopart"><table class="res"><tr><th>Posición</th><th>Indicación</th><th>Error</th><th>Resultado</th></tr>
      ${[1, 2, 3, 4, 5].map((n) => `<tr><td>${n}</td><td>${num(de(n)?.indicacion)}</td><td>${conSigno(de(n)?.error)}</td><td>${resultado(de(n)?.resultado)}</td></tr>`).join('')}</table>
    <div class="plato">${posiciones.map(([n, px, py]) => `<span style="left:${px}%;top:${py}%"><b${de(n)?.resultado === 'no_conforme' ? ' class="nc"' : ''}>${n}</b>${conSigno(de(n)?.error) || '&nbsp;'}</span>`).join('')}</div></div>`;
}

function sello(c: CabeceraInforme, conforme: boolean): string {
  const pesaje = c.pruebasGenerales.pesaje;
  const exc = c.pruebasGenerales.excentricidad.flatMap((g) => g.lecturas);
  const maximo = lecturasDe(c).reduce<number | null>((m, l) => (l.error !== null && (m === null || Math.abs(l.error) > Math.abs(m)) ? l.error : m), null);
  const cifra = (valor: string, texto: string): string => `<span class="cifra"><b>${valor}</b>${texto}</span>`;
  const conformes = (ls: LecturaGeneral[]): string => `${ls.filter((l) => l.resultado === 'conforme').length} de ${ls.length}`;
  return `<div class="final nopart${conforme ? '' : ' no'}"><span class="sello">${conforme ? 'CONFORME' : 'NO CONFORME'}</span>
    ${cifra(conformes(pesaje), 'puntos de pesaje conformes')}${cifra(conformes(exc), 'posiciones de excentricidad conformes')}${cifra(maximo === null ? '—' : conSigno(maximo), 'error máximo encontrado')}</div>`;
}

const EMPRESA = [
  'Jr. Alfonso Bernal Montoya Nº 1020 Urb. San Amadeo de Garagay S.M.P. - Lima',
  'Telf.: 569-9749 / 569-9750 / 569-9751 &nbsp; Entel: 983512979 / 983513075',
  'Web site: www.totalweight.com &nbsp;&nbsp;&nbsp; E-mail: comercial@totalweight.com',
];

const ESTILOS = `
  @page { size: A4; margin: 24px; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font-family: Helvetica, Arial, sans-serif; font-size: 9px; color: #111827; margin: 0; }
  .memb { display: flex; align-items: flex-start; } .memb img { width: 160px; }
  .empresa { flex: 1; text-align: right; color: #1E4E9B; font-size: 7.6px; line-height: 1.5; }
  .titulo { display: flex; align-items: flex-end; justify-content: space-between; margin: 0 5px 5px; }
  .titulo h1 { margin: 0; color: #1E4E9B; font-size: 17px; letter-spacing: .6px; } .titulo h1 small { display: block; font-size: 7.5px; letter-spacing: 3px; font-weight: normal; margin-top: 2px; }
  .nro { color: #1E4E9B; font-size: 9.5px; text-align: right; } .nro b { color: #C62828; font-size: 13px; } .nro em { color: #C62828; font-style: normal; }
  .nro .marca { color: #C62828; font-size: 7.5px; font-weight: bold; } .nro .nota { font-size: 7px; color: #64748B; }
  .marco { border: 1.3px solid #C62828; border-radius: 6px; padding: 7px 8px; } .marco > * { margin-bottom: 5px; }
  .cli { display: flex; gap: 8px; border: .8px solid #1E4E9B; border-radius: 4px; padding: 5px 7px; line-height: 1.7; }
  .rt { color: #1E4E9B; font-weight: bold; }
  .linea { display: flex; align-items: center; justify-content: space-between; gap: 6px; color: #1E4E9B; font-weight: bold; font-size: 8.2px; }
  .ck { display: inline-flex; align-items: center; gap: 4px; }
  .ck i { width: 21px; height: 12px; border: .8px solid #1E4E9B; border-radius: 3px; display: inline-flex; align-items: center; justify-content: center; font-style: normal; font-size: 8px; }
  .ck.on i { background: #1E4E9B; color: #fff; }
  .sec { background: #1E4E9B; color: #fff; font-weight: bold; font-size: 8.4px; letter-spacing: .7px; padding: 3px 7px; border-radius: 4px; }
  .eq { display: flex; gap: 10px; } .eq > table { flex: 1; }
  table { width: 100%; border-collapse: collapse; }
  td, th { border: .6px solid #1E4E9B; padding: 2px 4px; height: 14px; }
  th { background: #EAF1FC; color: #1E4E9B; font-size: 7.8px; }
  td.k { color: #1E4E9B; background: #F7FAFE; white-space: nowrap; width: 1%; }
  .res td { text-align: center; }
  .ok { color: #15803D; font-weight: bold; white-space: nowrap; } .mal { color: #C62828; font-weight: bold; }
  .dos { display: flex; gap: 8px; align-items: stretch; } .dos > * { flex: 1; min-width: 0; } .dos > table { align-self: flex-start; }
  .caja { border: .8px solid #1E4E9B; border-radius: 4px; padding: 3px 4px; }
  .grt { color: #1E4E9B; font-size: 7px; } .sin { color: #94A3B8; font-size: 7.5px; text-align: center; padding-top: 48px; min-height: 105px; }
  .plato { position: relative; min-height: 98px; border: .8px solid #1E4E9B; border-radius: 4px; background: #F7FAFE; }
  .plato span { position: absolute; width: 58px; text-align: center; color: #1E4E9B; font-size: 7.2px; transform: translate(-50%,-50%); }
  .plato b { display: flex; margin: 0 auto 1px; width: 20px; height: 20px; border-radius: 50%; background: #1E4E9B; color: #fff; align-items: center; justify-content: center; font-size: 9.5px; } .plato b.nc { background: #C62828; }
  .final { display: flex; align-items: center; gap: 10px; border: 1px solid #15803D; background: #F0FDF4; color: #15803D; border-radius: 6px; padding: 6px 10px; } .final.no { border-color: #C62828; background: #FEF2F2; color: #C62828; }
  .sello { border: 2px solid currentColor; border-radius: 6px; padding: 6px 12px; font-size: 12.5px; font-weight: bold; letter-spacing: 1.5px; transform: rotate(-4deg); }
  .cifra { flex: 1; text-align: center; font-size: 7.3px; } .cifra b { display: block; font-size: 12px; }
  .obs { border: .8px solid #1E4E9B; border-radius: 4px; } .obs div { border-bottom: .5px solid #1E4E9B; min-height: 14px; padding: 2px 6px; } .obs div:last-child { border: 0; }
  .firmas { display: flex; gap: 18px; border-top: .8px solid #C62828; padding-top: 4px; margin-bottom: 0 !important; }
  .firmas > div { flex: 1; font-size: 8px; line-height: 1.5; } .firmas .r { border-top: .8px solid #1E4E9B; color: #1E4E9B; text-align: center; font-weight: bold; margin-top: 34px; padding-top: 2px; }
  .area { text-align: right; color: #C62828; font-weight: bold; font-size: 10px; margin-top: 3px; }
  .nopart { page-break-inside: avoid; }
`;

/** Reducción para que el certificado entre en UNA página: solo lo achica lo que lo alarga (más lecturas, más cargas de excentricidad, más observaciones). */
function escala(c: CabeceraInforme, enBlanco: boolean): number {
  if (enBlanco) return 0.98;
  const observaciones = c.fallas.length + c.recomendaciones.length + (c.comentarioPruebas?.trim() ? 1 : 0);
  const extra = Math.max(0, c.pruebasGenerales.pesaje.length - 6) * 15 + Math.max(0, c.pruebasGenerales.excentricidad.length - 1) * 125 + Math.max(0, observaciones - 3) * 16;
  return Math.max(0.5, Math.min(0.98, Math.floor((1000 / (1020 + extra)) * 100) / 100));
}

/** El documento completo del certificado, en una sola página A4. */
export function documentoCertificado(c: CabeceraInforme, marca: string, enBlanco: boolean, nota: string): string {
  const d = c.datos;
  const cert = d.certificado ?? null;
  const medido = enBlanco ? null : cert;
  const tipo = casillaTipoCertificado(cert?.tipo);
  const equipo = casillaEquipo(c.detalle.tipoEquipo);
  const pesaje = enBlanco ? [] : c.pruebasGenerales.pesaje;
  const grupos = enBlanco || c.pruebasGenerales.excentricidad.length === 0 ? [null] : c.pruebasGenerales.excentricidad;
  const conforme = enBlanco ? null : conformeDe(c);
  const observaciones = enBlanco
    ? []
    : [
        ...c.fallas.map((f) => `${t(f.clasificacionNombre ?? f.clasificacion)}: ${t(f.descripcion)}`),
        ...c.recomendaciones.map((r) => [t(r.titulo), t(r.descripcion)].filter(Boolean).join(' — ')),
        ...(c.comentarioPruebas?.trim() ? [t(c.comentarioPruebas)] : []),
      ];
  const filasPesaje = Array.from({ length: Math.max(6, pesaje.length) }, (_, i) => {
    const l = pesaje[i];
    return `<tr><td>${num(l?.carga)}</td><td>${num(l?.indicacion)}</td><td>${conSigno(l?.error)}</td><td>${l && l.emp !== null ? `± ${num(l.emp)}` : ''}</td><td>${resultado(l?.resultado)}</td></tr>`;
  }).join('');

  return `<!doctype html><html><head><meta charset="utf-8"><style>${ESTILOS}</style></head><body><div style="zoom:${escala(c, enBlanco)}">
  <div class="memb"><img src="${LOGO_TOTAL_WEIGHT}" alt="Total Weight"><div class="empresa">${EMPRESA.map((l) => `<div>${l}</div>`).join('')}</div></div>
  <div class="titulo"><h1>${tituloCertificado(c)}<small>LABORATORIO DE METROLOGÍA</small></h1>
    <div class="nro"><div class="marca">${marca}</div>${nota ? `<div class="nota">${nota}</div>` : ''}N° ${cert?.numero?.trim() ? `<b>${esc(cert.numero.trim())}</b>` : '<em>pendiente de correlativo</em>'}</div></div>
  <div class="marco">
    <div class="cli"><div style="flex:1"><span class="rt">Empresa :</span> ${unir(d.empresa, d.ruc ? `RUC ${d.ruc}` : null)}<br><span class="rt">Dirección :</span> ${t(d.direccion)}<br><span class="rt">Contacto :</span> ${unir(d.contacto, d.contactoTelefono, d.contactoCorreo)}</div>
      <div style="width:130px"><span class="rt">RQ</span> ${t(d.numeroRq)}<br><span class="rt">OM</span> ${t(d.numeroOs)}</div></div>
    <div class="linea"><span>TIPO DE CERTIFICADO:</span>${[...TIPOS_CERTIFICADO, 'Otro'].map((x) => casilla(x, tipo === x)).join('')}</div>
    <div class="sec">DATOS DEL EQUIPO</div>
    <div class="linea">${['Laboratorio', 'Sobremesa', 'Unicelda', 'Plataforma', 'Camiones', 'Otros'].map((x) => casilla(x, equipo === x)).join('')}</div>
    <div class="eq"><table>${fila('Marca', t(d.marca))}${fila('Modelo', t(d.modelo))}</table><table>${fila('Serie', t(d.numSerie))}${fila('Código', unir(d.codigoCliente, d.codigoTw))}</table>
      <table><tr><td class="k">Max</td><td colspan="3">${t(d.capacidadMax)}</td></tr><tr><td class="k">d</td><td>${t(d.d)}</td><td class="k">e</td><td>${t(d.e)}</td></tr></table></div>
    <table>${fila('Ubic.', t(d.ubicacion))}</table>
    <div class="sec">CONDICIONES DE LA CALIBRACIÓN</div>
    <div class="dos"><table>${fila('Fecha', fechaCorta(d.fecha))}${fila('Hora inicial', enBlanco ? '' : t(d.horaInicio))}${fila('Hora final', enBlanco ? '' : t(d.horaFin))}</table>
      <table>${fila('Temperatura', medido && medido.temperatura !== null ? `${num(medido.temperatura)} °C` : '')}${fila('Humedad relativa', medido && medido.humedad !== null ? `${num(medido.humedad)} %` : '')}${fila('Patrón', t(medido?.patron))}${fila('Método', t(medido?.metodo))}</table></div>
    <div class="sec">ENSAYO DE PESAJE</div>
    <div class="dos nopart"><table class="res"><tr><th>Carga</th><th>Indicación</th><th>Error</th><th>EMP</th><th>Resultado</th></tr>${filasPesaje}</table><div class="caja">${grafica(pesaje)}</div></div>
    ${grupos.map(excentricidad).join('')}
    ${conforme === null ? '' : sello(c, conforme)}
    <div class="nopart"><div class="rt" style="margin-bottom:2px">OBSERVACIONES Y/O RECOMENDACIONES</div><div class="obs">${Array.from({ length: Math.max(3, observaciones.length) }, (_, i) => `<div>${observaciones[i] ?? ''}</div>`).join('')}</div></div>
    <div class="firmas nopart"><div><div class="r">Metrólogo responsable</div>Nombre: ${t(d.tecnico)}</div>
      <div><div class="r">Cliente (Firma y Sello)</div>Nombre: ${t(d.responsableNombre)}<br>Cargo: ${t(d.responsableCargo)}<br>Teléfono: ${t(d.responsableTelefono)}</div>
      <div><div class="r">V°B° Jefatura de Metrología</div>Nombre:<br>Cargo:</div></div>
  </div>
  <div class="area">METROLOGÍA</div>
  </div></body></html>`;
}
