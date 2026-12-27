/* La página de fuera. Baja la base de datos y la abre, pone dentro las pantallas de verdad (cada una en su marco),
   contesta a lo que piden (servidor.js) y va diciendo qué probar (guia.js). */
import { baja, abre, preparaDatos } from './base.js';
import { servidor } from './servidor.js';
import { GUIA } from './guia.js';

const $ = (s) => document.querySelector(s), M = JSON.parse($('#muestra').textContent);              // lo que deja escrito el montador: páginas, pesos, compra…
const ancha = matchMedia('(min-width:900px)'), PANTALLAS = ['movil', 'tienda', 'gestion'], marcos = {};
const guia = GUIA[M.negocio], NADA = () => ({ base: null, cliente: null, cambio: null, hecho: {}, movil: {}, tienda: {}, gestion: {}, carrito: null, ganados: null, premioLeido: '', cajaVista: false, enPrecio: false });
const E = { ...NADA(), compra: M.compra, ajena: M.ajena };                                               // lo que se sabe: lo que hay en la base, lo que se ve en cada pantalla (movil, tienda, gestion) y lo que ya se ha hecho
let viendo = 'movil', alLado = 'tienda', usuario = null, dice = null, ServidorListo, S = null, deCero = null;
const conServidor = new Promise((si) => { ServidorListo = si; });

// ---------- Las pantallas ----------
const mira = (k) => (ancha.matches ? k === 'movil' || k === alLado : k === viendo);
function pone(k) {                                                                                       // un marco nuevo y limpio. Lo que tiene que saber va en su nombre
  const p = M.pantallas[k], f = document.createElement('iframe'); f.title = p.titulo;
  f.name = JSON.stringify({ marco: p.es, negocio: M.negocio, tapada: !mira(k), guarda: p.guarda, sesion: p.sesion, productos: p.productos });
  f.src = p.pagina; marcos[k] = f; $('#' + k).replaceChildren(f); mide();
}
const manda = (k, orden, x) => { const f = marcos[k]; if (!f) return; if (f.lista) f.contentWindow.postMessage({ orden, ...x }, '*'); else (f.luego ||= []).push([orden, x]); };   // si aún está cargando, después
function ve(k) {
  const antes = PANTALLAS.filter(mira); viendo = k; if (k !== 'movil') alLado = k; if (!marcos[k]) pone(k);
  for (const p of PANTALLAS) {
    $('#' + p).classList.toggle('se-ve', mira(p)); $(`[data-ve=${p}]`).setAttribute('aria-selected', mira(p));
    if (mira(p)) $(`[data-ve=${p}] i`).hidden = true;
    if (mira(p) !== antes.includes(p)) manda(p, 'tapa', { si: !mira(p) });
  }
  document.activeElement?.blur(); pinta();
}
// la caja de siempre es de ordenador: en su hueco se encoge lo justo para que quepa
function mide() {
  for (const k of PANTALLAS) {
    const f = marcos[k], minimo = f && M.pantallas[k].ancho; if (!minimo) continue;
    const { clientWidth: w, clientHeight: h } = $('#' + k), W = Math.max(w, ancha.matches ? minimo[1] : minimo[0]), z = w / W;
    Object.assign(f.style, { width: W + 'px', height: Math.ceil(h / z) + 'px', transform: z < 1 ? `scale(${z})` : 'none' });
  }
}

// ---------- La frase de arriba ----------
function pinta() {
  const [t, a, ha, b, hb] = dice ? [dice] : guia.paso(E, DEDOS);
  if ($('#dice').textContent !== t) $('#dice').textContent = t;
  for (const [s, r, f] of [['#haz', a, ha], ['#haz2', b, hb]]) { const x = $(s); x.hidden = !r; if (r) x.textContent = r; x.onclick = f ? () => { f(); pinta(); } : null; }
  $('#paso').classList.toggle('dos', !!(a && b));
}
const aviso = (t) => { dice = t; pinta(); clearTimeout(aviso.fin); aviso.fin = setTimeout(() => { dice = null; pinta(); }, Math.max(4500, t.length * 75)); };
const marca = (k) => { if (!mira(k)) $(`[data-ve=${k}] i`).hidden = false; };                               // hay algo nuevo en una pantalla que no se está viendo
const DEDOS = { ve, manda, mira, aviso, usa: () => viendo, deCero: () => { $('#ayuda').click(); pregunta(true); }, async cambia(sql) { await S.dueno(sql); alEscribir({}); } };   // lo que puede hacer un botón de la guía

async function comoVa() {
  const antes = E.base; let b = antes; try { b = await S.dueno(guia.mira(usuario)); } catch (e) { console.warn('la guía no sabe cómo va', e.message); }
  E.base = b; E.cliente = (b && b.cliente) || null; guia.nota(E, antes || {}, marca); pinta();
}

// ---------- Lo que pasa en una pantalla se ve al momento en las demás ----------
let deQuien = null, avisadas = 0;
function alEscribir({ marco, que, metodo, query }) {
  deQuien = deQuien && deQuien !== marco ? 'varias' : marco;
  if (marco === 'gestion') cambioEnGestion(que, metodo, query);
  clearTimeout(avisadas); avisadas = setTimeout(() => { for (const k of PANTALLAS) if (k !== deQuien) manda(k, 'mira'); deQuien = null; comoVa(); }, 80);
}
async function cambioEnGestion(que, metodo, query) {
  const id = +(/(?:^|&)id=eq\.(\d+)/.exec(query || '') || [])[1];
  if (que === 'cat_productos' && id && metodo === 'PATCH') {
    const donde = await S.dueno(`select 'plato-' || ref from cat_productos where id = ${id} and activo`);
    if (donde) E.cambio = { t: 'Guardado: el cliente ya lo ve en su móvil.', p: donde };
  }
  else if (que === 'ofertas' && metodo !== 'DELETE') E.cambio = { t: 'Guardado: ya está cambiado en el móvil.', p: 'ofertas', oferta: id || await S.dueno('select max(id) from ofertas') };   // la que ha tocado: puede ser la última de la lista
  else return;
  E.hecho.precio = true; E.enPrecio = false; marca('movil'); pinta();
}

// ---------- Lo que dicen las pantallas ----------
const contesta = {
  async pide(m, k) { return (await conServidor).pide(m, k); },
  async foto(m) { return (await conServidor).foto(m); },
  // en la muestra no hay cámara: la tienda «lee» la tarjeta del móvil de al lado (o la de cualquiera, si aún no tiene), y el móvil, una de plástico sin usar
  async camara(m, k) {
    if (k === 'movil') { const codigo = await S.dueno(`select codigo from tarjetas where serie = '${M.negocio}' and estado = 'disponible' and not movil limit 1`); return { codigo, t: codigo ? 'Aquí no hay cámara: se ha leído una tarjeta de prueba.' : 'En la muestra no hay cámara.' }; }
    const c = E.cliente, suya = c && ((c.premio && c.premio.codigo) || c.tarjeta), codigo = suya || await S.dueno("select codigo from tarjetas where estado = 'activa' order by asignada desc limit 1");
    return { codigo, t: `Aquí no hay cámara: se ha leído ${suya ? 'el código del móvil del cliente' : 'la tarjeta de un cliente de prueba'}.` };
  },
};
addEventListener('message', async (e) => {
  const k = PANTALLAS.find((x) => marcos[x] && marcos[x].contentWindow === e.source), m = e.data || {}; if (!k) return;
  if (k === 'movil' && m.cabeceras) { const t = /tok-([\w-]+)/.exec(m.cabeceras.authorization || ''), u = t ? t[1] : null; if (u !== usuario) { usuario = u; if (S) comoVa(); } }
  if (contesta[m.muestra]) { const r = await contesta[m.muestra](m, k); if (marcos[k] && marcos[k].contentWindow === e.source) e.source.postMessage({ r: m.n, ...r }, '*'); return; }
  if (m.muestra === 'lista' && M.pantallas[k].es !== 'caja' || m.muestra === 'caja') { const f = marcos[k]; f.lista = true; for (const [o, x] of f.luego || []) manda(k, o, x); f.luego = []; f.dispatchEvent(new Event('lista')); }
  if (m.muestra === 'aviso' && m.t) aviso(m.t);
  if (m.muestra === 've' && PANTALLAS.includes(m.a)) ve(m.a);
  if (m.muestra === 'carrito') { E.carrito = m.carrito; if (m.carrito.socio) E.ganados = null; pinta(); }
  if (m.muestra === 'como') { E[k] = m.como; guia.ve(E, k); pinta(); }
  if (m.muestra === 'usa') { if (k === 'movil') E.cambio = null; if (ancha.matches) viendo = k; pinta(); }   // ya está mirando el móvil: no hace falta mandarle a verlo
});

// ---------- Abrir ----------
const espera = (ms) => new Promise((si) => { setTimeout(si, ms); });
async function arranca() {
  const { motor, piezas, datos } = M.base, total = motor.bytes + piezas.bytes + datos.bytes; let van = 0;
  const llega = (n) => { van += n; const p = Math.min(100, Math.floor((van / total) * 100)); $('#barra i').style.transform = `scaleX(${van / total})`; $('#barra').setAttribute('aria-valuenow', p); $('#cuanto').textContent = p < 100 ? `Cargando, ${p} %` : 'Abriendo…'; };
  pone('movil');                                                                                         // la app va cargando mientras tanto: lo que pida espera a la base
  const [pg, m, p, d, h] = await Promise.all([import('../base/pglite/index.js'), baja(motor.url, motor.bytes, llega), baja(piezas.url, piezas.bytes, llega), baja(datos.url, datos.bytes, llega), import('../base/hoy.js')]);
  $('#cuanto').textContent = 'Abriendo…'; await espera(30);                                    // que se pinte antes de que la base ocupe el procesador
  const db = await abre(pg, { motor: m, piezas: p, datos: d }); deCero = await preparaDatos(db, h.default);
  S = await servidor(db, { alEscribir, aviso, guardaFoto: (f) => URL.createObjectURL(f) }); ServidorListo(S); window.muestraMemoria = db.Module.HEAPU8.length; comoVa();
  $('#carga').hidden = true; $('#empezar').hidden = false;
  if (ancha.matches) { await espera(300); if (!marcos.tienda) pone('tienda'); }
}
function falla(e) {
  console.error(e); const roto = !(window.WebAssembly && window.ReadableStream);
  $('#carga').hidden = true; $('#mal').hidden = false;
  $('#malT').textContent = roto ? 'Este navegador es antiguo y no puede abrir la muestra. Prueba con Safari o Chrome al día.' : 'No se ha podido abrir. Mira si tienes internet y prueba otra vez.';
  $('#malX').textContent = String(e && e.message || e).slice(0, 200);
}

// ---------- Los botones de la portada ----------
$('#empezar').onclick = () => { $('#entrada').hidden = true; if (!marcos[alLado]) setTimeout(() => { if (!marcos[alLado]) pone(alLado); }, 1200); pinta(); };
$('#otra').onclick = () => location.reload();
$('#ayuda').onclick = () => { $('#entrada').hidden = false; $('#entrada').classList.add('abierta'); $('#empezar').textContent = 'Seguir'; pregunta(false); };
const pregunta = (si) => { $('#seguro').hidden = !si; $('#cero').hidden = $('#empezar').hidden = si; if (si) $('#no').scrollIntoView({ block: 'nearest' }); else $('#entrada').scrollTop = 0; };   // en una pantalla baja, que se vea lo que se pregunta
$('#cero').onclick = () => pregunta(true);
$('#no').onclick = () => pregunta(false);
$('#si').onclick = async () => {
  $('#si').disabled = $('#no').disabled = true; for (const k of PANTALLAS) { if (marcos[k]) marcos[k].remove(); delete marcos[k]; }
  try {
    await espera(30); await deCero(); usuario = null; Object.assign(E, NADA()); dice = null; await comoVa();
    viendo = 'movil'; alLado = 'tienda'; for (const i of document.querySelectorAll('[data-ve] i')) i.hidden = true;
    pone('movil'); pone('tienda'); ve('movil'); $('#entrada').hidden = true;
  } catch (e) { falla(e); }
  $('#si').disabled = $('#no').disabled = false;
};
for (const b of document.querySelectorAll('[data-ve]')) b.onclick = () => ve(b.dataset.ve);
new ResizeObserver(mide).observe($('main')); ancha.addEventListener('change', () => ve(viendo));
ve('movil'); arranca().catch(falla);
