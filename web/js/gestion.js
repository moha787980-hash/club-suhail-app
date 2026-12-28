/* Gestión · la tienda por dentro: lo de hoy y las ventas de las dos tiendas, y del Kebab los productos con su foto y su precio, los pedidos, y los descuentos y premios que salen de la carta.
   admin.html pinta lo demás y presta aquí sus ayudas (G). Quién puede tocar cada cosa lo decide la base, no esta página. */
{
const G = window.Gestion = { V: {}, tab: 'hoy', neg: 'supermercado', sucio: false, kb: {}, usa(h) { Object.defineProperties(G, Object.getOwnPropertyDescriptors(h)); return G; } };
const V = G.V, B = () => $('#body'), esKebab = () => G.neg === 'kebab', copia = (x) => JSON.parse(JSON.stringify(x));

// ---- cuentas y palabras ----
const hoy = (n = 0) => new Date(Date.now() + n * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
const enDia = (d, o) => new Date(d + 'T12:00:00').toLocaleDateString('es-ES', o || { weekday: 'long', day: 'numeric', month: 'long' });
const hora = (f) => new Date(f).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' });
const pon = (c) => (c == null || Number.isNaN(c) ? '' : (c / 100).toFixed(2).replace('.', ','));
// «6,50», «6.5» o «6 €», en céntimos. Vacío: null. Si no se entiende: NaN
const suave = (t) => { t = String(t == null ? '' : t).replace(/[\s€]/g, '').replace(',', '.'); return !t ? null : /^\d{1,4}(\.\d{1,2})?$/.test(t) ? Math.round(t * 100) : NaN; };
const cent = (t, que = 'El precio') => { const c = suave(t); if (Number.isNaN(c)) throw new Error(`${que} no se entiende. Ponlo así: 6,50`); return c; };
// el dinero, con su punto en los miles: «1.234,50 €»
const din = G.din = (c) => eur(c).replace(/\B(?=(\d{3})+,)/g, '.');
// el número va pegado a su € o a su unidad: en el móvil se quedaba solo al final de la línea. junto(): además, listo para la página y sin partir «Goul-Ih» por el guion
const pega = (t) => t.replace(/(\d) (?=(?:[€%]|(?:L|l|cl|ml|kg|g|cm|und\.|unidades|puntos?)(?![\wáéíóúñ])))/g, '$1\u00a0'), junto = G.junto = (t) => pega(esc(t || '')).replace(/(^|\s)([^\s<>]{1,5}-[^\s<>]{1,5})(?=\s|$)/g, '$1<span class="nb">$2</span>');
const llano = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const clave = (t, hay, largo = 40) => { const b = llano(t).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, largo - 4) || 'nuevo'; let k = b, n = 2; while (hay.has(k)) k = `${b}-${n++}`; return k; };
const cuantos = (n, uno, varios) => `${num(n)}\u00a0${n === 1 ? uno : varios}`;
// Antes de quitar, borrar o esconder algo se dice qué va a pasar, y el botón lo dice con todas sus letras. «hace» devuelve lo que se avisa al terminar.
// Si se abre encima de una ficha a medio cambiar, «Cancelar» vuelve a ella con lo que se había escrito
const avisa = G.avisa = (titulo, pasa, boton, hace, rojo = true) => {
  const h = $('#mod.on .sheet'), ficha = h && [...h.childNodes], s = modal(`<h3>${titulo}</h3><p class="sub">${pasa}</p><button class="cta${rojo ? ' red' : ''}" id="ok">${boton}</button><button class="cta ghost" id="no">Cancelar</button>`);
  $('#no', s).onclick = () => { if (!ficha) return cerrarModal(); s.textContent = ''; s.append(...ficha); }; $('#ok', s).onclick = (e) => seguro(async () => { const t = await hace(); if (!t) return; cerrarModal(); toast(t); await G.pinta(); }, e.target);
};
// Lo nuevo entra una sola vez. Si se corta justo cuando contestan, no se sabe si ha entrado: antes de repetirlo se mira en la base, aunque se haya cerrado la ventana.
// que: lo que se guarda, entero. nom: cómo se llama. hace: lo guarda. ya: si está en la base
const dudas = new Map(), detras = () => { if ($('#mod.on') && !G.sucio) G.pinta(); };                 // lo de detrás de la ventana se vuelve a pedir: puede no ser lo que hay
G.unaVez = async (sitio, que, nom, hace, ya) => {
  const esto = JSON.stringify(que), d = dudas.get(sitio);
  if (d) { const si = await d.ya(); dudas.delete(sitio); if (si && d.esto === esto) return; if (si) { detras(); throw new Error(`${d.nom} sí se había guardado. Si quieres guardar también esto, toca otra vez.`); } }
  try { await hace(); } catch (e) {
    if (!e.red) throw e; dudas.set(sitio, { esto, nom, ya }); let si; try { si = await ya(); } catch (x) { detras(); throw new Error(`${e.message.split('. ')[0]}. Toca otra vez en un rato: no se guarda dos veces.`); }
    if (!si) throw e; dudas.delete(sitio);
  }
};
// una fila nueva. como: los datos por los que se la reconoce entre las que han llegado después. La clave y el orden los calcula la página: al repetir pueden salir otros, y es lo mismo
G.mete = async (tabla, fila, nom, como, hace = () => Api.ins(tabla, fila)) => {
  const [u] = await Api.sel(tabla, 'select=id&order=id.desc&limit=1'), f = como.map((k) => `&${k}=${fila[k] == null ? 'is.null' : 'eq.' + encodeURIComponent(fila[k])}`).join('');
  const { ref, orden, ...que } = fila;
  return G.unaVez(tabla, que, nom, hace, async () => (await Api.sel(tabla, `select=id&id=gt.${u ? u.id : 0}${f}`)).length > 0);
};
// De una ficha se manda solo lo que se ha cambiado en ella: lo demás lo puede haber cambiado otro mientras estaba abierta
G.cambia = async (tabla, cual, d, x) => { const va = Object.fromEntries(Object.entries(d).filter(([k, v]) => JSON.stringify(v == null ? null : v) !== JSON.stringify(x[k] == null ? null : x[k]))); if (Object.keys(va).length) await Api.upd(tabla, cual, va); Object.assign(x, copia(va)); };
// Cambiar un dato (un precio, el horario, «agotado», la pausa) se puede repetir sin miedo: si se corta, se manda otra vez antes de decir que no ha podido
const fijo = async (f) => { const t = Date.now(); try { return await f(); } catch (e) { if (!e.red || Date.now() - t > 4000) throw e; await new Promise((r) => setTimeout(r, 700)); return f(); } };
for (const k of ['upd', 'del']) { const f = Api[k]; Api[k] = (...a) => fijo(() => f.apply(Api, a)); }
// La base da mil filas como mucho cada vez, y no avisa. Lo que puede ser más largo se pide por tandas, por su número: así no falta ni se repite nada
const todas = G.todas = async (tabla, q) => { const l = []; for (;;) { const x = await Api.sel(tabla, `${q}&order=id.asc&limit=1000${l.length ? '&id=gt.' + l[l.length - 1].id : ''}`); l.push(...x); if (x.length < 1000) return l; } };
// y la que solo enseña las últimas, lo dice
G.hasta = (hay, n, la) => (hay ? `<p class="info">Est${la ? 'a' : 'o'}s son l${la ? 'a' : 'o'}s ${n} últim${la ? 'a' : 'o'}s.</p>` : '');
// lo que la base dice en inglés, en español sencillo
const traduce = Api.traducir, INGLES = [[/check constraint|invalid input syntax|out of range/i, 'Hay un número o una fecha que no vale. Repásalo.'], [/not-null constraint/i, 'Falta un dato.'], [/foreign key constraint/i, 'No se puede: se está usando en otro sitio.'],
  [/row-level security|permission denied/i, 'Solo lo puede cambiar el encargado.'], [/already (been )?registered|email.?exists/i, 'Ese correo ya tiene su cuenta.'], [/password/i, 'La contraseña es muy corta o muy fácil. Pon otra.'], [/validate email|email.*invalid|invalid.*email/i, 'Ese correo no está bien escrito.']];
Api.traducir = (m) => (INGLES.find(([r]) => r.test(m)) || [0, traduce(m)])[1];

// un precio de venta. Un 0 sin querer se vendería gratis
const venta = (t) => { const c = cent(t); if (c === 0) throw new Error('El precio no puede ser 0'); if (c == null) throw new Error('Pon el precio'); return c; };

// ---- la carta. Solo la tiene el Kebab: la app del súper no enseña productos ----
const mini = (u) => (u || '').replace(/^(img\/k\/.+?)(-t)?\.webp$/, '$1-t.webp');
const foto = (u) => `<span class="g-f${/-ll(-t)?\.|\/fotos\//.test(u || '') ? ' llena' : ''}${u ? '' : ' no'}">${u ? `<img src="${esc(mini(u))}" alt="" loading="lazy">` : ''}</span>`;
G.foto = foto;
const K = G.K = {
  s: [], p: [], g: [], a: new Map(),
  async trae() {
    if (!esKebab()) return Object.assign(K, { s: [], p: [], g: [], a: new Map() });                    // al pasar al súper no se piden, ni se queda aquí la del Kebab
    const n = '&negocio=eq.' + G.neg, [s, p, g, a] = await Promise.all([Api.sel('cat_secciones', 'select=*&order=orden.asc,id.asc' + n), todas('cat_productos', 'select=*' + n),
      Api.sel('cat_grupos', 'select=*&order=id.asc' + n), Api.sel('cat_agotados', 'select=que,hasta' + n)]);
    Object.assign(K, { s, p: p.sort((x, y) => x.orden - y.orden || x.id - y.id), g, a: new Map(a.filter((x) => !x.hasta || x.hasta >= hoy()).map((x) => [x.que, x.hasta])) }); return K;
  },
  de: (sec) => K.p.filter((p) => p.seccion === sec), plato: (ref) => K.p.find((p) => p.ref === ref),
};
const fuera = (p) => K.a.has(p.ref) || (p.usa || []).some((x) => K.a.has(x)), rebajado = (p) => p.rebaja_cent != null && p.rebaja_hasta >= hoy() && (!p.rebaja_desde || p.rebaja_desde <= hoy());
const VER = { agotado: ['Agotados', fuera], oculto: ['No se ven', (p) => !p.activo], rebaja: ['Rebajados', rebajado], foto: ['Sin foto', (p) => !p.foto_url], precio: ['Sin precio', (p) => p.precio_cent == null] };
const L = { q: '', sec: '', ver: '', modo: '' };                                                     // lo que se estaba mirando: al volver de un producto, sigue igual

// cambia el orden de una lista: se ve al momento, y se guarda por turno solo lo que se mueve, aunque se toque deprisa
let turno = Promise.resolve();
async function mueve(tabla, l, i, d, dibuja) {
  const j = i + d; if (j < 0 || j >= l.length) return; const base = Math.min(...l.map((x) => x.orden)); [l[i], l[j]] = [l[j], l[i]];
  const van = l.map((x, n) => [x, base + n * 10]).filter(([x, o]) => x.orden !== o); van.forEach(([x, o]) => { x.orden = o; }); [K.p, K.s].forEach((t) => t.sort((a, b) => a.orden - b.orden || a.id - b.id)); dibuja();
  turno = turno.catch(() => {}).then(() => Promise.all(van.map(([x, o]) => Api.upd(tabla, 'id=eq.' + x.id, { orden: o })))); try { await turno; toast('Orden guardado'); } catch (e) { G.pinta(); throw e; }
}
const flechas = (que, i, n, nom) => `<span class="g-fl"><button data-g="${que}:${i}:-1" aria-label="Subir ${esc(nom)}"${i ? '' : ' disabled'}></button><button data-g="${que}:${i}:1" aria-label="Bajar ${esc(nom)}"${i < n - 1 ? '' : ' disabled'}></button></span>`;
const interruptor = (id, t, on, x = '') => `<label class="g-in"><span><b>${t}</b>${x ? `<small>${x}</small>` : ''}</span><input type="checkbox" id="${id}"${on ? ' checked' : ''}><i aria-hidden="true"></i></label>`;
const trozos = (id, l, v) => `<div class="g-tr" id="${id}" role="group">${l.map(([k, t]) => `<button data-v="${k}" aria-pressed="${k === v}">${t}</button>`).join('')}</div>`;
// los toques de una pantalla: data-g="accion:dato:dato"
const toques = (mapa) => { B().onclick = (e) => { const b = e.target.closest('[data-g]'); if (!b || b.disabled) return; const [q, ...a] = b.dataset.g.split(':'); if (q === 'ir') return G.ir(a.join(':')); if (mapa[q]) seguro(() => mapa[q](...a, b), b.matches('button.cta,button.sm') ? b : null); }; };

// =====================================================================
// PRODUCTOS
// =====================================================================
const precioDe = (p) => (p.precio_cent == null ? '<small class="mal">Sin precio</small>' : rebajado(p) ? `<s>${din(p.precio_cent)}</s><b class="of">${din(p.rebaja_cent)}</b>` : `<b>${din(p.precio_cent)}</b>`);
const estados = (p) => [!p.activo && ['No se ve en la app', 'p-gr'], fuera(p) && [K.a.get(p.ref) === undefined || K.a.get(p.ref) ? 'Agotado hoy' : 'Agotado', 'p-bl'], !p.foto_url && ['Sin foto', 'p-bl'], (p.etiquetas || []).includes('novedad') && ['Novedad', 'p-av'], (p.etiquetas || []).includes('recomendado') && ['Recomendado', 'p-av']]
  .filter(Boolean).map(([t, c]) => `<em class="pill ${c}">${t}</em>`).join('');
const fila = (p, i, l) => `<div class="g-p"><button class="g-pv" data-g="ir:producto-${esc(p.ref)}">${foto(p.foto_url)}<span><b>${junto(p.nombre)}</b>${p.detalle ? `<small>${junto(p.detalle)}</small>` : ''}${estados(p)}</span></button>${
  L.modo === 'precios' ? `<label class="g-eu"><input data-precio="${p.id}" inputmode="decimal" value="${pon(p.precio_cent)}" aria-label="Precio de ${esc(p.nombre)}"><i>€</i></label>` : L.modo === 'orden' ? flechas('mueve:' + p.seccion, i, l.length, p.nombre) : `<span class="g-pe">${precioDe(p)}</span>`}</div>`;
function pintaLista() {
  $('#gL').classList.toggle('g-una', L.modo === 'orden'); const q = llano(L.q), ok = (p) => (!L.sec || p.seccion === L.sec) && (!L.ver || VER[L.ver][1](p)) && (!q || llano([p.nombre, p.detalle, p.ref].join(' ')).includes(q)), hay = K.p.filter(ok);
  $('#gL').innerHTML = K.s.map((s) => { const l = hay.filter((p) => p.seccion === s.ref); return l.length ? `<h3 class="g-h">${esc(s.nombre)}<small>${num(l.length)}</small></h3>${l.map(fila).join('')}` : ''; }).join('') || `<p class="empty">${L.q || L.ver ? 'No hay ninguno así.' : 'Aquí todavía no hay productos.'}</p>`;
  $$('#gC button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.sec === L.sec)); $$('#gV button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.ver === L.ver));
  for (const [id, m, t] of [['gPr', 'precios', 'Cambiar precios'], ['gOr', 'orden', 'Ordenar']]) { const b = $('#' + id); b.setAttribute('aria-pressed', L.modo === m); b.textContent = L.modo === m ? 'Terminar' : t; }
  $('#gMo').hidden = !L.modo; $('#gMo').textContent = L.modo === 'precios' ? 'Escribe el precio y toca fuera: se guarda solo.' : 'Súbelos o bájalos con las flechas: se guarda solo.';
}
V.productos = async () => {
  await Promise.all([K.trae(), G.apagado()]);
  const ver = Object.entries(VER).map(([k, [t, f]]) => [k, t, K.p.filter(f).length]).filter((x) => x[2] && x[2] < K.p.length); if (L.ver && !ver.some((x) => x[0] === L.ver)) L.ver = '';
  B().innerHTML = `<div class="g-cab"><div><h2 class="t">Productos</h2><p class="hint">Lo que cambies aquí sale en la app al momento.${G.sinPedir ? ' En el kiosco se cambia aparte, en HioPOS.' : ''}</p></div><button class="cta inline" data-g="ir:producto-nuevo">Añadir</button></div>
   <div class="g-tira"><button class="sm" id="gPr" data-g="modo:precios">Cambiar precios</button><button class="sm" id="gOr" data-g="modo:orden">Ordenar</button><button class="sm" data-g="ir:apartados">Apartados</button>${K.g.length ? '<button class="sm" data-g="ir:listas">Bebidas, salsas y extras</button>' : ''}</div>
   <div class="panel g-lista"><label class="g-q"><input id="q" type="search" placeholder="Buscar un producto" aria-label="Buscar un producto" autocomplete="off" value="${esc(L.q)}"></label>
    <div class="g-tira" id="gC" role="group" aria-label="Apartado"><button class="g-ch" data-sec="">Todos</button>${K.s.map((s) => `<button class="g-ch" data-sec="${esc(s.ref)}">${esc(s.corto || s.nombre)}</button>`).join('')}</div>
    ${ver.length ? `<div class="g-tira" id="gV" role="group" aria-label="Ver solo">${ver.map(([k, t, n]) => `<button class="g-ch lin" data-ver="${k}">${t} <b>${num(n)}</b></button>`).join('')}</div>` : ''}<p class="hint" id="gMo" hidden></p><div id="gL"></div></div>`;
  pintaLista(); const act = $('#gC [aria-pressed=true]'); if (act && L.sec) act.scrollIntoView({ block: 'nearest', inline: 'center' });
  $('#q').oninput = (e) => { L.q = e.target.value; if (L.modo === 'orden') L.modo = ''; pintaLista(); };
  $('#gC').onclick = (e) => { const b = e.target.closest('[data-sec]'); if (b) { L.sec = b.dataset.sec; pintaLista(); } };
  if ($('#gV')) $('#gV').onclick = (e) => { const b = e.target.closest('[data-ver]'); if (b) { L.ver = L.ver === b.dataset.ver ? '' : b.dataset.ver; if (L.modo === 'orden') L.modo = ''; pintaLista(); } };
  // el precio se guarda al salir de la casilla o con Intro, y salta al siguiente
  $('#gL').onchange = (e) => { const i = e.target.closest('[data-precio]'); if (i) seguro(async () => { const p = K.p.find((x) => x.id === +i.dataset.precio); try { const c = venta(i.value); if (c === p.precio_cent) { i.value = pon(c); return; }
    const d = { precio_cent: c }; if (p.rebaja_cent != null && c <= p.rebaja_cent) { if (p.rebaja_hasta >= hoy()) throw new Error('Está rebajado a ' + din(p.rebaja_cent) + '. Quita antes la rebaja.'); Object.assign(d, { rebaja_cent: null, rebaja_desde: null, rebaja_hasta: null }); }
    // si se corta, puede que sí haya entrado: se mira. Y si no se puede mirar, se vuelve a pedir la lista, que no enseñe un precio que no es
    try { await Api.upd('cat_productos', 'id=eq.' + p.id, d); } catch (x) { if (!x.red) throw x; let v; try { [v] = await Api.sel('cat_productos', 'select=precio_cent,rebaja_cent,rebaja_desde,rebaja_hasta&id=eq.' + p.id); } catch (y) { G.pinta(); throw x; } Object.assign(p, v); if (p.precio_cent !== c) throw x; }
    Object.assign(p, d); toast(`${p.nombre}: ${din(c)}. Guardado`);
    // mientras contestaba se ha podido tocar «Terminar» u otro apartado: la lista ya no es la misma
    const n = $(`#gL [data-precio="${p.id}"]`), l = n && n.closest('label'); if (n) { n.value = pon(c); l.classList.add('ok'); setTimeout(() => l.classList.remove('ok'), 1600); } else if ($('#gL')) pintaLista(); } catch (x) { i.value = pon(p.precio_cent); throw x; } }); };
  $('#gL').onkeydown = (e) => { if (e.key !== 'Enter' || !e.target.dataset.precio) return; const l = $$('#gL [data-precio]'), s = l[l.indexOf(e.target) + 1]; s ? (s.focus(), s.select()) : e.target.blur(); };
  toques({ modo(m) { L.modo = L.modo === m ? '' : m; if (L.modo === 'orden') { L.q = ''; L.ver = ''; $('#q').value = ''; } pintaLista(); }, mueve(sec, i, d) { return mueve('cat_productos', K.de(sec), +i, +d, pintaLista); } });
};

// ---- un producto ----
const ALER = { gluten: 'Gluten', crustaceos: 'Crustáceos', huevo: 'Huevo', pescado: 'Pescado', cacahuetes: 'Cacahuetes', soja: 'Soja', lacteos: 'Lácteos', frutos: 'Frutos secos', apio: 'Apio', mostaza: 'Mostaza', sesamo: 'Sésamo', sulfitos: 'Sulfitos', altramuces: 'Altramuces', moluscos: 'Moluscos' };
const ETI = { recomendado: 'Recomendado', destacado: 'Destacado', novedad: 'Novedad' };
// los cupones y premios que se quedarían sin efecto si este producto no está
const loUsan = async (ref) => { const l = (await Promise.all([Api.sel('ofertas', `select=titulo&activa=is.true&negocio=eq.${G.neg}&dto_producto=eq.${ref}`), Api.sel('recompensas', `select=nombre&activa=is.true&negocio=eq.${G.neg}&producto=eq.${ref}`)])).flat().map((x) => `«${esc(x.titulo || x.nombre)}»`); return l.length ? ` Ojo: ${l.join(' y ')} ${l.length > 1 ? 'funcionan' : 'funciona'} con este producto. Quítalo también en Ofertas o en Premios.` : ''; };
let W = null;                                                                                          // el producto que se está cambiando
const deQue = (o) => (typeof o === 'string' ? o : o.de), comun = (o) => K.g.find((g) => g.ref === deQue(o));
const comoVa = (g) => (g.tipo === 'quita' ? 'El cliente puede quitarlo' : g.tipo === 'extra' ? `Puede añadir hasta ${g.max}` : (g.min || 1) > 1 ? `Elige ${g.min}` : 'Elige uno');
// una opción: su nombre, lo que suma y, si depende de otra (la ternera, el XL), cuánto suma entonces
const nomDe = (k) => { const [g, id] = k.split(':'); for (const o of W ? W.op : []) { const x = (typeof o === 'object' && !o.de ? o : comun(o) || {}); if (x.ref === g) { const y = (x.opciones || []).find((z) => z.id === id); if (y) return y.nombre; } } return id; };
const filaOp = (o, i, j, sin) => `<div class="g-op"><input data-w="${i}.${j}.nombre" value="${esc(o.nombre)}" placeholder="Nombre" aria-label="Nombre de la opción" maxlength="60">${sin ? '' : `<label class="g-eu"><small>+</small><input data-w="${i}.${j}.suma" inputmode="decimal" value="${o.suma ? pon(o.suma) : ''}" placeholder="0" aria-label="Lo que suma ${esc(o.nombre)}"><i>€</i></label>`}<button class="g-x" data-g="opQuita:${i}:${j}" aria-label="Quitar ${esc(o.nombre || 'esta opción')}"></button>${
  Object.entries(o.segun || {}).map(([k, v]) => `<label class="g-seg"><span>Con ${esc(nomDe(k))}</span><span class="g-eu"><small>+</small><input data-w="${i}.${j}.segun.${esc(k)}" inputmode="decimal" value="${pon(v)}" aria-label="Lo que suma ${esc(o.nombre)} con ${esc(nomDe(k))}"><i>€</i></span></label>`).join('')}</div>`;
function pintaOpciones() {
  const e = $('#gOp'), usadas = new Set(W.op.map(deQue).filter(Boolean)), libres = K.g.filter((g) => !usadas.has(g.ref));
  e.innerHTML = W.op.map((o, i) => { const g = comun(o); return g ? `<div class="g-gr"><div class="g-gc"><span><b>${esc((typeof o === 'object' && o.nombre) || g.nombre)}</b><small>${comoVa({ ...g, ...(typeof o === 'object' ? o : {}) })}: ${esc(g.opciones.filter((x) => !(o.solo) || o.solo.includes(x.id)).map((x) => x.nombre).join(', '))}</small></span><button class="g-x" data-g="grQuita:${i}" aria-label="Quitar ${esc(g.nombre)}"></button></div></div>`
    : `<div class="g-gr"><div class="g-gc"><input data-w="${i}.nombre" value="${esc(o.nombre)}" placeholder="¿Qué se elige? Por ejemplo: ¿Qué tamaño?" aria-label="Lo que se pregunta al cliente" maxlength="60"><button class="g-x" data-g="grQuita:${i}" aria-label="Quitar esta lista"></button></div>${o.opciones.map((x, j) => filaOp(x, i, j, o.tipo === 'quita')).join('')}<button class="g-mas" data-g="opPon:${i}">Añadir otra</button></div>`; }).join('')
    || '<p class="sub" style="margin:0 0 10px">Se pide tal cual, sin elegir nada.</p>';
  e.innerHTML += `<div class="g-tira" style="margin:12px 0 0">${libres.map((g) => `<button class="sm" data-g="grPon:${esc(g.ref)}">+ ${esc({ pan: 'Pan', bebida: 'Bebida', sin: 'Quitar cosas', extras: 'Extras', salsas: 'Salsas' }[g.ref] || g.nombre)}</button>`).join('')}<button class="sm" data-g="grPon:">+ Tamaños o sabores</button></div>`;
}
// dentro de la app la foto cambia con lo que se elige: la pita o el rollo, cada salsa… Van a la vista, porque al cambiar la de arriba estas no cambian
const pintaFotos = () => { const l = Object.entries(W.fotos); $('#gFs').innerHTML = l.length ? `<p class="info">En la app la foto cambia con lo que se elige. Toca una para cambiarla también:</p><div class="g-fs">${l.map(([k, u]) => `<label>${foto(u)}<small>${esc(k.split('+').map(nomDe).join(' y '))}</small><input type="file" accept="image/*" data-fo="${esc(k)}"></label>`).join('')}</div>` : ''; };
const pintaAler = () => { const a = W.al; $$('#gAl [data-v]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === (a == null ? '' : a.length ? 'si' : 'no'))); $('#gAs').hidden = !(a && (a.length || W.alAbre)); $$('#gAs button').forEach((b) => b.setAttribute('aria-pressed', !!a && a.includes(b.dataset.a))); };
const montaOpciones = () => W.op.map((o) => {
  if (typeof o === 'string' || o.de) return o; const nom = (o.nombre || '').trim(); if (!nom) throw new Error('Falta decir qué se elige en una de las listas'); if (!o.opciones.length) throw new Error(`«${nom}» no tiene nada para elegir`);
  const hay = new Set(o.opciones.map((x) => x.id).filter(Boolean));
  return { ...o, nombre: nom, opciones: o.opciones.map((x) => { const n = (x.nombre || '').trim(); if (!n) throw new Error(`En «${nom}» hay una opción sin nombre`); if (Number.isNaN(x.suma) || Object.values(x.segun || {}).some((v) => v == null || Number.isNaN(v))) throw new Error(`Revisa lo que suma «${n}»`);
    let id = x.id; if (!id) { id = clave(n, hay, 30); hay.add(id); } const r = { ...x, id, nombre: n }; if (x.suma == null) delete r.suma; return r; }) };
});
V.producto = async () => {
  await Promise.all([K.trae(), G.apagado()]); const ref = G.tab.slice(9), nuevo = ref === 'nuevo', p = nuevo ? { nombre: '', seccion: L.sec || (K.s[0] || {}).ref, opciones: [], etiquetas: [], activo: true, alergenos: null, usa: [], lleva: [] } : K.plato(ref);
  if (!p) { B().innerHTML = '<div class="panel empty">Ese producto ya no está.</div>'; return; }
  W = { p, op: copia(p.opciones || []), al: p.alergenos ? [...p.alergenos] : null, et: new Set(p.etiquetas || []), alAbre: false, fotos: { ...p.fotos } }; G.sucio = false;
  const reb = p.rebaja_cent != null && p.rebaja_hasta >= hoy(), ag = K.a.has(p.ref) ? (K.a.get(p.ref) ? 'hoy' : 'siempre') : 'no', ing = (p.usa || []).filter((x) => K.a.has(x));
  const his = nuevo ? [] : await Api.sel('cat_precios', `select=cent,desde,hasta,rebaja&producto_id=eq.${p.id}&order=desde.desc&limit=12`);
  B().innerHTML = `<h2 class="t">${nuevo ? 'Producto nuevo' : junto(p.nombre)}</h2><div class="dobla g-ficha"><div>
   <div class="panel" style="order:1">${G.fotoInput('f', p.foto_url)}<div id="gFs"></div>
    <label class="fld"><span>Nombre</span><input id="pN" value="${esc(p.nombre)}" maxlength="80" autocomplete="off"></label>
    <label class="fld"><span>Tamaño o cantidad</span><input id="pD" value="${esc(p.detalle || '')}" maxlength="80" placeholder="5 unidades" autocomplete="off"></label>
    <label class="fld"><span>Descripción</span><textarea id="pX" rows="3" maxlength="400" placeholder="Qué lleva y cómo es">${esc(p.descripcion || '')}</textarea></label></div>
   <div class="panel" style="order:4"><h3>Lo que elige el cliente</h3><div id="gOp"></div></div></div><div>
   <div class="panel" style="order:2"><h3>Precio</h3><label class="g-eu gr"><input id="pP" inputmode="decimal" value="${pon(p.precio_cent)}" placeholder="0,00" aria-label="Precio" autocomplete="off"><i>€</i></label>${G.sinPedir ? '<p class="info">Es el que enseña la app. El que se cobra es el del kiosco, y se cambia en HioPOS.</p>' : ''}
    ${interruptor('pR', 'Está rebajado', reb)}<div id="gR"${reb ? '' : ' hidden'}><div class="f2"><label class="fld"><span>Precio rebajado (€)</span><input id="pRc" inputmode="decimal" value="${reb ? pon(p.rebaja_cent) : ''}" autocomplete="off"></label><label class="fld"><span>Hasta qué día</span><input id="pRh" type="date" min="${hoy()}" value="${reb ? p.rebaja_hasta : ''}"></label></div>
     <p class="info">El precio tachado lo pone la app: es el más bajo de los últimos 30 días, como pide la ley.</p></div>
    ${his.length > 1 ? `<details class="mas"><summary>Precios de antes</summary>${his.map((h) => `<div class="g-hi"><span>${h.rebaja ? 'Rebajado' : 'Normal'}</span><small>desde el ${fecha(h.desde)}${h.hasta ? ' hasta el ' + fecha(h.hasta) : ''}</small><b>${din(h.cent)}</b></div>`).join('')}</details>` : ''}</div>
   <div class="panel" style="order:3"><h3>En la app</h3>${interruptor('pA', 'Se ve en la app', p.activo)}
    ${nuevo ? '' : `<div class="g-et"><b>¿Queda?</b>${trozos('gAg', [['no', 'Sí, hay'], ['hoy', 'Hoy no'], ['siempre', 'No, hasta que avise']], ag)}${ing.length ? `<p class="info">Hoy sale agotado: en la tienda han marcado que no queda ${esc(ing.join(', '))}.</p>` : ''}${G.sinPedir ? '<p class="info">En el kiosco se marca aparte.</p>' : ''}</div>`}
    <label class="fld"><span>Apartado</span><select id="pS">${K.s.map((s) => `<option value="${esc(s.ref)}"${s.ref === p.seccion ? ' selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></label>
    <div class="g-et"><b>Etiquetas</b><div class="g-tira" id="gEt">${Object.entries(ETI).map(([k, t]) => `<button class="g-ch lin" data-e="${k}" aria-pressed="${W.et.has(k)}">${t}</button>`).join('')}</div><p class="info">Destacado: en grande al abrir la app, los cuatro primeros. Novedad: con el letrero «Nuevo». Recomendado: solo mientras no haya pedidos para enseñar «Los más pedidos».</p></div></div>
   <div class="panel" style="order:5"><h3>Alérgenos</h3><p class="hint">Lo lee gente con alergia: ponlo solo si estás seguro.</p><div class="g-tr" id="gAl" role="group"><button data-v="">Sin confirmar</button><button data-v="no">No lleva ninguno</button><button data-v="si">Lleva estos</button></div><div class="g-tira junta" id="gAs">${Object.entries(ALER).map(([k, t]) => `<button class="g-ch lin" data-a="${k}">${t}</button>`).join('')}</div></div>
   ${nuevo ? '' : '<button class="g-borra" style="order:6" data-g="borra">Borrar este producto</button>'}</div></div>
   <div class="g-pie"><button class="cta" id="ok" data-g="guarda">${nuevo ? 'Ponerlo en la app' : 'Guardar'}</button></div>`;
  G.enlazarFoto('f'); pintaFotos(); pintaOpciones(); pintaAler();
  const cambia = () => { G.sucio = true; }; B().oninput = (e) => { cambia(); const w = e.target.dataset.w; if (!w) return; const [i, j, c, k] = w.split('.'), g = W.op[i]; if (j === 'nombre') g.nombre = e.target.value; else if (c === 'nombre') g.opciones[j].nombre = e.target.value; else if (c === 'suma') g.opciones[j].suma = suave(e.target.value); else if (c === 'segun') g.opciones[j].segun[k] = suave(e.target.value); };
  $('#gFs').onchange = (e) => { const i = e.target, f = i.files[0]; if (f) seguro(async () => { i.parentNode.querySelector('small').textContent = 'Subiendo…'; try { const u = await G.subeFoto(f); if (u) W.fotos[i.dataset.fo] = u; } finally { pintaFotos(); } }, $('#ok')); };
  $('#f').addEventListener('change', cambia); $('#pR').onchange = (e) => { $('#gR').hidden = !e.target.checked; if (e.target.checked && !$('#pRh').value) $('#pRh').value = hoy(6); };
  $('#gEt').onclick = (e) => { const b = e.target.closest('[data-e]'); if (!b) return; cambia(); const k = b.dataset.e; W.et.has(k) ? W.et.delete(k) : W.et.add(k); b.setAttribute('aria-pressed', W.et.has(k)); };
  $('#gAl').onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; cambia(); W.al = b.dataset.v === '' ? null : b.dataset.v === 'no' ? [] : W.al || []; W.alAbre = b.dataset.v === 'si'; pintaAler(); if (W.alAbre) $$('#gAl button').forEach((x) => x.setAttribute('aria-pressed', x === b)); };
  $('#gAs').onclick = (e) => { const b = e.target.closest('[data-a]'); if (!b) return; cambia(); const k = b.dataset.a; W.al = W.al.includes(k) ? W.al.filter((x) => x !== k) : [...W.al, k]; b.setAttribute('aria-pressed', W.al.includes(k)); $$('#gAl button').forEach((x) => x.setAttribute('aria-pressed', x.dataset.v === 'si')); };
  // «¿Queda?» se cambia al momento, sin guardar
  if ($('#gAg')) $('#gAg').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) seguro(async () => { await fijo(() => Api.rpc('caja_agotado', { p_negocio: G.neg, p_que: p.ref, p_hasta: b.dataset.v })); $$('#gAg button').forEach((x) => x.setAttribute('aria-pressed', x === b)); toast({ no: 'Ya no sale agotado', hoy: 'Hoy sale agotado. Mañana vuelve solo', siempre: 'Sale agotado hasta que lo cambies' }[b.dataset.v]); }, b); };
  toques({
    opQuita(i, j) { cambia(); W.op[i].opciones.splice(j, 1); pintaOpciones(); }, grQuita(i) { cambia(); W.op.splice(i, 1); pintaOpciones(); },
    opPon(i) { cambia(); W.op[i].opciones.push({ nombre: '' }); pintaOpciones(); const l = $$(`[data-w^="${i}."][data-w$=".nombre"]`); l[l.length - 1].focus(); },
    grPon(r) { cambia(); W.op.push(r || { ref: clave('elige', new Set(W.op.map((o) => o.ref))), nombre: '', opciones: [{ nombre: '' }, { nombre: '' }] }); pintaOpciones(); if (!r) $(`[data-w="${W.op.length - 1}.nombre"]`).focus(); },
    async guarda() {
      const nom = $('#pN').value.trim(); if (!nom) throw new Error('Pon el nombre'); if (!$('#fU').value) throw new Error('Falta la foto');
      const c = venta($('#pP').value), r = $('#pR').checked, d = { nombre: nom, detalle: $('#pD').value.trim() || null, descripcion: $('#pX').value.trim() || null, foto_url: $('#fU').value, seccion: $('#pS').value, activo: $('#pA').checked, etiquetas: [...W.et], alergenos: W.al, fotos: W.fotos, precio_cent: c, rebaja_cent: null, rebaja_desde: null, rebaja_hasta: null };
      if (r) { d.rebaja_cent = cent($('#pRc').value, 'El precio rebajado'); d.rebaja_hasta = $('#pRh').value || null; if (!d.rebaja_cent) throw new Error('Pon a cuánto se queda'); if (d.rebaja_cent >= c) throw new Error('El rebajado tiene que ser más barato que el normal'); if (!d.rebaja_hasta || d.rebaja_hasta < hoy()) throw new Error('Pon hasta qué día está rebajado'); d.rebaja_desde = reb ? p.rebaja_desde : hoy(); }
      d.opciones = montaOpciones();
      const sec = K.s.find((s) => s.ref === d.seccion) || {}, listo = () => { G.sucio = false; toast(!d.activo ? 'Guardado. No se ve en la app' : !sec.activa ? `Guardado. No se ve: el apartado «${sec.nombre}» está escondido` : nuevo ? 'Ya está en la app' : 'Guardado. Ya sale así en la app'); G.vuelve(); };
      if (!nuevo && p.activo && !d.activo) return avisa(`Esconder «${esc(p.nombre)}»`, `Deja de verse en la app. No se borra: lo encuentras aquí, en «No se ven».${await loUsan(p.ref)}`, 'Esconderlo', async () => { await G.cambia('cat_productos', 'id=eq.' + p.id, d, p); cerrarModal(); listo(); });
      if (nuevo) { await G.mete('cat_productos', { ...d, negocio: G.neg, ref: clave(nom, new Set(K.p.map((x) => x.ref))), orden: Math.max(0, ...K.de(d.seccion).map((x) => x.orden)) + 10 }, `El producto «${nom}»`, ['negocio', 'ref']); L.q = ''; L.ver = ''; if (L.sec) L.sec = d.seccion; }
      else await G.cambia('cat_productos', 'id=eq.' + p.id, d, p);
      listo();
    },
    async borra() { const s = modal(`<h3>Borrar «${esc(p.nombre)}»</h3><p class="sub">Desaparece de la app con su foto y sus precios. Si solo quieres que no se vea unos días, quita «Se ve en la app».${await loUsan(p.ref)}</p><button class="cta red" id="si">Borrar</button><button class="cta ghost" onclick="cerrarModal()">Cancelar</button>`); $('#si', s).onclick = (e) => seguro(async () => { await Api.del('cat_productos', 'id=eq.' + p.id); cerrarModal(); G.sucio = false; toast('Borrado'); G.vuelve(); }, e.target); },
  });
};

// ---- los apartados de la carta ----
V.apartados = async () => {
  await K.trae(); const n = (s) => K.de(s.ref).length;
  const una = (s, i, l) => `<div class="g-p"><button class="g-pv" data-g="edita:${s.id}">${foto(s.foto_url)}<span><b>${esc(s.nombre)}</b><small>${cuantos(n(s), 'producto', 'productos')}</small>${s.activa ? '' : '<em class="pill p-gr">No se ve en la app</em>'}</span></button>${flechas('mueve', i, l.length, s.nombre)}</div>`;
  const dibuja = () => { B().innerHTML = `<div class="g-cab"><div><h2 class="t">Apartados</h2><p class="hint">En este orden salen en la app. Con las flechas los cambias.</p></div><button class="cta inline" data-g="edita:">Añadir</button></div><div class="panel g-lista">${K.s.map(una).join('')}</div>`; };
  dibuja();
  toques({
    mueve(i, d) { return mueve('cat_secciones', [...K.s], +i, +d, dibuja); },
    edita(id) {
      const x = K.s.find((s) => s.id === +id) || { nombre: '', activa: true };
      const s = modal(`<h3>${x.id ? 'Editar' : 'Añadir'} el apartado</h3>${G.fotoInput('f', x.foto_url)}<label class="fld"><span>Nombre</span><input id="aN" value="${esc(x.nombre)}" maxlength="60"></label>
       <label class="fld"><span>Nombre corto, para los botones</span><input id="aC" value="${esc(x.corto || '')}" maxlength="24"></label>
       <label class="fld"><span>Una línea debajo del nombre</span><input id="aX" value="${esc(x.nota || '')}" maxlength="80"></label>${interruptor('aA', 'Se ve en la app', x.activa)}
       <button class="cta" id="ok">Guardar</button><button class="cta ghost" onclick="cerrarModal()">Cancelar</button>${!x.id ? '' : !n(x) ? '<button class="g-borra" id="aB">Borrar</button>' : `<p class="info">Para borrarlo, pasa antes ${n(x) === 1 ? 'su producto' : `sus ${num(n(x))} productos`} a otro apartado.</p>`}`);
      G.enlazarFoto('f');
      $('#ok', s).onclick = (e) => seguro(async () => { const d = { nombre: $('#aN', s).value.trim(), corto: $('#aC', s).value.trim() || null, nota: $('#aX', s).value.trim() || null, foto_url: $('#fU').value || null, activa: $('#aA', s).checked }; if (!d.nombre) throw new Error('Pon el nombre'); if (!d.foto_url) throw new Error('Falta la foto');
        if (x.id && x.activa && !d.activa) return avisa(`Esconder «${esc(x.nombre)}»`, `Deja de verse en la app con todo lo que tiene dentro: ${cuantos(n(x), 'producto', 'productos')}. No se borra nada: para que vuelva, entra aquí y enciéndelo otra vez.`, 'Esconderlo', async () => { await G.cambia('cat_secciones', 'id=eq.' + x.id, d, x); return 'Guardado. Ya no se ve en la app'; });
        x.id ? await G.cambia('cat_secciones', 'id=eq.' + x.id, d, x) : await G.mete('cat_secciones', { ...d, negocio: G.neg, ref: clave(d.nombre, new Set(K.s.map((z) => z.ref))), orden: Math.max(0, ...K.s.map((z) => z.orden)) + 10 }, `El apartado «${d.nombre}»`, ['negocio', 'ref']);
        cerrarModal(); toast(!d.activa ? 'Guardado. No se ve en la app' : 'Guardado. Ya sale así en la app'); G.pinta(); }, e.target);
      if ($('#aB', s)) $('#aB', s).onclick = () => avisa(`Borrar «${esc(x.nombre)}»`, 'El apartado desaparece. No tiene ningún producto dentro.', 'Borrar', async () => { await Api.del('cat_secciones', 'id=eq.' + x.id); return 'Borrado'; });
    },
  });
};

// ---- lo que se repite en muchos platos: panes, bebidas, salsas y extras. Cada cosa se cambia en su ficha y se guarda al momento ----
V.listas = async () => {
  await K.trae(); const usan = (g) => K.p.filter((p) => (p.opciones || []).some((o) => deQue(o) === g.ref)).length;
  B().innerHTML = `<h2 class="t">Bebidas, salsas y extras</h2><p class="hint">Lo que cambies aquí cambia en todos los platos a la vez.</p><div class="g-cols">${K.g.map((g, i) => `<div class="panel g-lista"><div class="g-gc"><span><b>${esc(g.nombre)}</b><small>${comoVa(g)}. Sale en ${cuantos(usan(g), 'plato', 'platos')}</small></span><button class="sm" data-g="pregunta:${i}">Cambiar</button></div>
    ${g.opciones.map((o, j) => `<div class="g-p"><button class="g-pv ba" data-g="una:${i}:${j}">${g.tipo === 'quita' ? '' : foto(o.foto)}<span><b>${esc(o.nombre)}</b>${g.tipo !== 'quita' && K.a.has(o.id) ? `<em class="pill p-bl">${K.a.get(o.id) ? 'Agotado hoy' : 'Agotado'}</em>` : ''}</span></button>${o.suma ? `<span class="g-pe"><b>+${din(o.suma)}</b></span>` : ''}</div>`).join('')}<button class="g-mas" data-g="una:${i}:">Añadir</button></div>`).join('')}</div>`;
  const lista = async (g) => (await Api.sel('cat_grupos', 'select=opciones&id=eq.' + g.id))[0].opciones; // la de ahora: otro puede haberla cambiado mientras
  const guarda = async (g, d) => { await Api.upd('cat_grupos', 'id=eq.' + g.id, d); cerrarModal(); toast('Guardado. Ya sale así en la app'); await G.pinta(); };
  toques({
    pregunta(i) { const g = K.g[i], s = modal(`<h3>Lo que se pregunta al cliente</h3><label class="fld"><span>La pregunta</span><input id="gN" value="${esc(g.nombre)}" maxlength="60"></label><button class="cta" id="ok">Guardar</button><button class="cta ghost" onclick="cerrarModal()">Cancelar</button>`); $('#ok', s).onclick = (e) => seguro(async () => { const n = $('#gN', s).value.trim(); if (!n) throw new Error('Escribe la pregunta'); await guarda(g, { nombre: n }); }, e.target); },
    una(i, j) {
      const g = K.g[i], o = j === '' ? {} : g.opciones[j], qu = g.tipo === 'quita', ag = o.id && K.a.has(o.id) ? (K.a.get(o.id) ? 'hoy' : 'siempre') : 'no', s = modal(`<h3>${o.id ? esc(o.nombre) : 'Añadir'}</h3>${qu ? '' : G.fotoInput('f', o.foto)}<label class="fld"><span>Nombre</span><input id="oN" value="${esc(o.nombre || '')}" maxlength="60" autocomplete="off"></label>
       ${qu ? '' : `<label class="fld"><span>Lo que suma al precio (€)</span><input id="oS" inputmode="decimal" value="${o.suma ? pon(o.suma) : ''}" placeholder="0: va incluido" autocomplete="off"></label>${o.id ? `<div class="g-et"><b>¿Queda?</b>${trozos('oA', [['no', 'Sí, hay'], ['hoy', 'Hoy no'], ['siempre', 'No, hasta que avise']], ag)}</div>` : ''}`}
       <button class="cta" id="ok">Guardar</button><button class="cta ghost" onclick="cerrarModal()">Cancelar</button>${o.id && g.opciones.length > 1 ? '<button class="g-borra" id="oB">Quitar de la lista</button>' : ''}`); let q = ag;
      if (!qu) G.enlazarFoto('f'); if ($('#oA', s)) $('#oA', s).onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) { q = b.dataset.v; $$('#oA button', s).forEach((x) => x.setAttribute('aria-pressed', x === b)); } };
      $('#ok', s).onclick = (e) => seguro(async () => { const n = $('#oN', s).value.trim(), r = { ...o, nombre: n }; if (!n) throw new Error('Pon el nombre'); if (!qu) { const c = cent($('#oS', s).value, 'Lo que suma'); if (c) r.suma = c; else delete r.suma; if ($('#fU').value) r.foto = $('#fU').value; }
        if (!r.id) r.id = clave(n, new Set(g.opciones.map((x) => x.id)), 30); if (q !== ag) await Api.rpc('caja_agotado', { p_negocio: G.neg, p_que: r.id, p_hasta: q }); const l = await lista(g); await guarda(g, { opciones: l.some((x) => x.id === r.id) ? l.map((x) => (x.id === r.id ? r : x)) : [...l, r] }); }, e.target);
      if ($('#oB', s)) $('#oB', s).onclick = () => avisa(`Quitar «${esc(o.nombre)}»`, `Nadie podrá elegirlo: desaparece de ${cuantos(usan(g), 'plato', 'platos')} a la vez. Si solo se ha acabado, vuelve atrás y marca «Hoy no».`, 'Quitarlo', async () => guarda(g, { opciones: (await lista(g)).filter((x) => x.id !== o.id) }));
    },
  });
};

// =====================================================================
// PEDIDOS DE LA APP
// =====================================================================
const MODO = {
  kiosco: ['En el kiosco', 'El cliente elige en la app con calma, y lo pide y lo paga él solo en el kiosco del local. La app no manda nada a la tienda.'],
  no: ['Solo ver la carta', 'La app enseña la carta con sus fotos y precios, cómo llegar y Glovo. No se puede preparar el pedido.'],
  llegar: ['Desde la app, y se prepara cuando paga', 'El cliente lo manda desde el móvil y enseña su código al llegar. Le cobra una persona, y no se cocina nada que no esté pagado.'],
  antes: ['Desde la app, y se prepara antes de que llegue', 'El pedido suena en la tienda y una persona lo acepta. El cliente paga al recogerlo.'],
}, MANDA = (m) => ['llegar', 'antes'].includes(m);                                                      // en estos dos la app manda el pedido a la tienda, y tiene que haber quien cobre
const ESTADO = { recibido: ['Por pagar', 'p-av'], preparando: ['En cocina', 'p-av'], listo: ['Listo', 'p-ok'], entregado: ['Entregado', 'p-gr'], cancelado: ['Cancelado', 'p-bl'], no_recogido: ['No vino', 'p-bl'] };
const estado = G.estado = (k) => (k.estado === 'recibido' && k.antes ? ['Por aceptar', 'p-av'] : ESTADO[k.estado]), VIVOS = ['recibido', 'preparando', 'listo'];
const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'], turnos = (l) => (l && l.length ? l.map((x) => x.replace('-', '\u00a0a\u00a0')).join(' y ') : 'Cerrado');
// «Lunes a jueves», y no cuatro líneas iguales
const resumeHoras = (h) => { const r = []; DIAS.forEach((d, i) => { const t = turnos(h[i + 1]), u = r[r.length - 1]; if (u && u.t === t) u.b = d; else r.push({ a: d, b: d, t }); }); return r.map((x) => `<div class="g-hi"><span>${x.a === x.b ? x.a : x.a + ' a ' + x.b.toLowerCase()}</span><b>${x.t}</b></div>`).join(''); };
const P = { dia: '', abre: '' };                                                                        // el día que se mira, y lo que hay que abrir al llegar desde «Hoy»
// Cómo está el Kebab. off: aquí no se cuentan los puntos, y su app no enseña premios ni cupones que no descuenten al pedir (los avisos, sí) · sinPedir: la app no manda pedidos
// kiosco: las dos cosas. Se pide y se paga en el kiosco, que también lleva los puntos: la app tampoco enseña cupones, y aquí no llega nada de lo que se vende
// movil: la app da la tarjeta · cuentas: en la app se apunta gente
G.miraKebab = async () => { const [n] = await Api.sel('negocios', 'select=suma_puntos,pedidos,tarjeta_movil,enlaces&id=eq.kebab'), off = !n.suma_puntos, sinPedir = !MANDA(n.pedidos); return (G.kb = { off, sinPedir, modo: n.pedidos, kiosco: off && sinPedir, movil: deDonde(n) === 'app', cuentas: !off || !sinPedir || n.tarjeta_movil }); };
// Se mira en cada pantalla que hable de eso. En el súper no hay nada apagado
G.apagado = async () => { const k = esKebab() ? await G.miraKebab() : {}; G.off = !!k.off; G.sinPedir = !!k.sinPedir; G.kiosco = !!k.kiosco; return G.off; };
const enKiosco = (x) => `<div class="panel"><h3>${G.kb.modo === 'kiosco' ? 'Se pide y se paga en el kiosco' : 'La app solo enseña la carta'}</h3><p class="hint" style="margin:0">${x}</p></div>`;
// la base los da de cincuenta en cincuenta: se piden todos, para que lo cobrado sea lo del día entero
const delDia = async (dia) => { const l = []; for (;;) { const x = await Api.rpc('admin_comandas', { p_negocio: G.neg, p_dia: dia, p_antes: l.length ? l[l.length - 1].id : null }); l.push(...x); if (x.length < 50) return l; } };
const enMarcha = () => Api.sel('comandas', `select=id,estado,creado&negocio=eq.${G.neg}&or=(${VIVOS.map((e) => 'estado.eq.' + e).join(',')})`);
V.pedidos = async () => {
  // con el kiosco no hay lista, ni pausa, ni minutos, ni tope: a la app no llega ningún pedido. Solo le sirve el horario, para decir si está abierto
  const dia = P.dia || hoy(), [n] = await Api.sel('negocios', 'select=pedidos,pedidos_pausa,pedidos_minutos,pedidos_max_cent,horas&id=eq.' + G.neg), ki = n.pedidos === 'kiosco', ks = ki ? [] : await delDia(dia);
  const on = MANDA(n.pedidos), vale = ks.filter((k) => k.cobrado && !['cancelado', 'no_recogido'].includes(k.estado));
  const horario = `<div class="panel" style="order:4"><h3>Horario</h3>${n.horas ? (ki ? '<p class="hint">La app lo usa para decir si está abierto.</p>' : '') + resumeHoras(n.horas) : `<p class="hint" style="margin:0">Sin horario puesto. La app no dice si está abierto${on ? ', y deja pedir a cualquier hora' : ''}.</p>`}<button class="cta ghost" data-g="horas">${n.horas ? 'Cambiar el horario' : 'Poner el horario'}</button></div>`;
  B().innerHTML = ki ? `<h2 class="t">Pedidos</h2><div class="dobla"><div class="panel"><h3>Cómo se pide</h3><div class="g-luz on"><b>En el kiosco</b><span>Se pide y se paga allí</span></div><p class="hint" style="margin:10px 0 0">${MODO.kiosco[1]} Por eso aquí no hay pedidos que mirar.</p><button class="cta ghost" data-g="modo">Cambiar</button></div>${horario}</div>` : `<div class="g-cab"><div><h2 class="t">Pedidos</h2></div>${on ? '<a class="cta inline ghost" href="caja.html">Pantalla de la tienda</a>' : ''}</div><div class="dobla g-ped"><div>
   <div class="panel" style="order:2"><div class="g-dn"><button data-g="dia:-1" aria-label="El día de antes"></button><b>${dia === hoy() ? 'Hoy' : dia === hoy(-1) ? 'Ayer' : enDia(dia)}</b><button data-g="dia:1" aria-label="El día siguiente"${dia >= hoy() ? ' disabled' : ''}></button></div>
    ${ks.length ? `<div class="g-tot"><span><b>${num(ks.length)}</b>${ks.length === 1 ? 'pedido' : 'pedidos'}</span><span><b>${din(vale.reduce((s, k) => s + k.total - (k.devuelto || 0), 0))}</b>cobrado</span></div>` : ''}
    <div id="gPe"${ks.length > 10 ? ' class="g-corta"' : ''}>${ks.map((k) => { const [t, c] = estado(k); return `<button class="it" data-g="ver:${k.id}"><span><b>${k.numero} · ${esc(k.nombre || 'Cliente')}</b><small>${hora(k.creado)} · ${cuantos(k.articulos, 'producto', 'productos')}</small></span><i><b>${din(k.total)}</b><em class="pill ${c}">${t}</em></i></button>`; }).join('') || `<p class="empty">${dia === hoy() ? 'Hoy todavía no ha pedido nadie desde la app.' : 'Ese día no hubo pedidos desde la app.'}</p>`}</div>${ks.length > 10 ? `<button class="cta ghost" data-g="todos">Ver los ${num(ks.length)} pedidos</button>` : ''}</div></div><div>
   <div class="panel" style="order:1"><h3>Pedir desde la app</h3><div class="g-luz ${!on ? '' : n.pedidos_pausa ? 'pausa' : 'on'}"><b>${!on ? 'Apagado' : n.pedidos_pausa ? 'En pausa' : 'Encendido'}</b><span>${MODO[n.pedidos][0]}</span></div><p class="hint" style="margin:10px 0 0">${on && n.pedidos_pausa ? 'La app dice que ahora no se puede pedir. Sigue así hasta que toques «Volver a recibir».' : MODO[n.pedidos][1]}</p>
    <div class="bar par"><button class="cta inline ghost" data-g="modo">Cambiar</button>${on ? `<button class="cta inline ${n.pedidos_pausa ? '' : 'red'}" data-g="pausa">${n.pedidos_pausa ? 'Volver a recibir' : 'Pausar'}</button>` : ''}</div></div>
   ${on ? `<div class="panel" style="order:3"><h3>Tiempo y tope</h3><div class="g-hi"><span>Se tarda en preparar</span><b>${num(n.pedidos_minutos)} min</b></div><div class="g-hi"><span>Lo máximo por pedido</span><b>${din(n.pedidos_max_cent)}</b></div><button class="cta ghost" data-g="tope">Cambiar</button></div>` : ''}
   ${horario}</div></div>`;
  const guarda = async (d, t) => { await Api.upd('negocios', 'id=eq.' + G.neg, d); cerrarModal(); toast(t); await G.pinta(); };
  const mapa = {
    dia(d) { const x = new Date((P.dia || hoy()) + 'T12:00:00'); x.setDate(x.getDate() + +d); const s = x.toLocaleDateString('sv-SE'); P.dia = s >= hoy() ? '' : s; G.pinta(); },
    ver(id) { verPedido(ks.find((k) => k.id === +id)); }, todos(b) { $('#gPe').classList.remove('g-corta'); b.remove(); },
    // los dos en los que la app manda el pedido van al final, y con su aviso: en el Kebab hay un kiosco y nadie cobra
    modo() { const una = (k) => `<label class="g-ra"><input type="radio" name="mo" value="${k}"${k === n.pedidos ? ' checked' : ''}><span><b>${MODO[k][0]}</b><small>${MODO[k][1]}</small></span></label>`;
      const s = modal(`<h3>${ki ? 'Cómo se pide' : 'Pedir desde la app'}</h3>${una('kiosco')}${una('no')}<p class="g-nota">Para los dos de abajo hace falta una persona que cobre. Antes de encenderlos, lee las <a href="condiciones-kebab.html" target="_blank" rel="noopener">condiciones de la app</a>: tienen que decir cómo se paga.</p>${una('llegar')}${una('antes')}<button class="cta" id="ok">Guardar</button><button class="cta ghost" onclick="cerrarModal()">Cancelar</button>`);
      $('#ok', s).onclick = (e) => seguro(async () => { const m = $('[name=mo]:checked', s).value; if (m === n.pedidos) return cerrarModal(); if (m === 'antes' && !n.horas) throw new Error('Pon antes el horario: la app no puede aceptar pedidos con la tienda cerrada');
        // al dejar de mandarlos, la pantalla de la tienda deja de enseñar los pedidos: los que estén a medias se perderían de vista
        const deja = on && !MANDA(m), k = deja ? (await enMarcha()).length : 0, ojo = k ? ` <b>Ojo: hay ${cuantos(k, 'pedido', 'pedidos')} sin entregar, y al ${m === 'no' ? 'apagarlo' : 'cambiarlo'} ${k === 1 ? 'desaparece' : 'desaparecen'} de la pantalla de la tienda.</b> Mejor toca «Pausar», termínalos y ${m === 'no' ? 'apágalo' : 'cámbialo'} después.` : '';
        const cond = MANDA(m) && !on ? ' Tiene que haber una persona que cobre, y las condiciones de la app tienen que decir cómo se paga: míralas antes.' : '';
        avisa(m === 'no' && on ? 'Apagar los pedidos de la app' : `Cambiar a «${MODO[m][0]}»`, { kiosco: `Desde ahora mismo la app no manda pedidos a la tienda. El cliente elige en ella, y lo pide y lo paga en el kiosco.${ojo}`,
          no: `Desde ahora mismo nadie puede ${on ? 'pedir' : 'preparar su pedido'} en la app. Solo verán la carta, cómo llegar y Glovo.${ojo}`,
          llegar: `Desde ahora mismo se puede pedir en la app. No se cocina nada hasta que el cliente llega y paga.${cond}`, antes: `Desde ahora mismo los pedidos suenan en la tienda y se cocinan antes de que el cliente llegue y pague. Alguien tiene que mirar la pantalla: el que nadie acepta se cancela solo a los 45 minutos.${cond}` }[m],
        m === 'no' && on ? 'Apagar' : MANDA(m) && !on ? 'Encender' : 'Cambiar', async () => { await Api.upd('negocios', 'id=eq.' + G.neg, { pedidos: m, pedidos_pausa: false }); return { kiosco: 'Guardado. Se pide en el kiosco', no: on ? 'Pedidos apagados' : 'Guardado. La app solo enseña la carta' }[m] || 'Guardado. Ya se puede pedir en la app'; }, deja); }, e.target); },
    async pausa() { await fijo(() => Api.rpc('caja_comandas_pausa', { p_negocio: G.neg, p_pausa: !n.pedidos_pausa })).catch((x) => { G.pinta(); throw x; }); toast(n.pedidos_pausa ? 'Ya se puede pedir en la app' : 'En pausa: en la app no se puede pedir'); G.pinta(); },
    tope() { const s = modal(`<h3>Tiempo y tope</h3><div class="f2"><label class="fld"><span>Minutos que se tarda</span><input id="tM" type="number" min="1" max="180" inputmode="numeric" value="${n.pedidos_minutos}"></label><label class="fld"><span>Lo máximo por pedido (€)</span><input id="tE" inputmode="decimal" value="${pon(n.pedidos_max_cent)}"></label></div><button class="cta" id="ok">Guardar</button><button class="cta ghost" onclick="cerrarModal()">Cancelar</button>`);
      $('#ok', s).onclick = (e) => seguro(async () => { const m = +$('#tM', s).value, c = cent($('#tE', s).value, 'El tope'); if (!(m >= 1 && m <= 180)) throw new Error('Entre 1 y 180 minutos'); if (!(c >= 500)) throw new Error('El tope tiene que ser de 5 € o más'); await guarda({ pedidos_minutos: m, pedidos_max_cent: c }, 'Guardado'); }, e.target); },
    horas() {
      const h = n.horas || {}, t = (d, i, j) => ((h[d] || [])[i] || '-').split('-')[j] || '', s = modal(`<h3>Horario</h3><p class="sub">Si cierra después de medianoche, pon la hora tal cual: 19:00 a 00:30.</p>${DIAS.map((x, i) => { const d = i + 1, c = n.horas ? (h[d] || []).length : 1; return `<div class="g-dia" data-d="${d}" data-n="${c}"><b>${x}</b><select aria-label="${x}">${['Cerrado', 'Un turno', 'Dos turnos'].map((o, z) => `<option value="${z}"${z === c ? ' selected' : ''}>${o}</option>`).join('')}</select>${[0, 1].map((z) => `<span><input type="time" value="${t(d, z, 0)}" aria-label="${x}, abre"> a <input type="time" value="${t(d, z, 1)}" aria-label="${x}, cierra"></span>`).join('')}</div>`; }).join('')}
       <button class="sm" id="hC" style="margin-top:12px">Copiar el lunes a todos los días</button><button class="cta" id="ok">Guardar</button>${n.horas ? '<button class="cta ghost" id="hQ">Quitar el horario</button>' : ''}<button class="cta ghost" onclick="cerrarModal()">Cancelar</button>`);
      $$('.g-dia select', s).forEach((x) => { x.onchange = () => { x.closest('.g-dia').dataset.n = x.value; }; });
      $('#hC', s).onclick = () => { const [a, ...r] = $$('.g-dia', s), v = $$('input', a).map((i) => i.value); r.forEach((d) => { d.dataset.n = a.dataset.n; $('select', d).value = a.dataset.n; $$('input', d).forEach((i, z) => { i.value = v[z]; }); }); };
      if ($('#hQ', s)) $('#hQ', s).onclick = (e) => seguro(async () => { if (n.pedidos === 'antes') throw new Error('Hace falta el horario mientras los pedidos se preparen antes de que llegue el cliente'); avisa('Quitar el horario', `La app deja de decir si está abierto${on ? ', y deja pedir a cualquier hora, también con la tienda cerrada' : ''}.`, 'Quitarlo', async () => { await Api.upd('negocios', 'id=eq.' + G.neg, { horas: null }); return 'Horario quitado'; }); }, e.target);
      $('#ok', s).onclick = (e) => seguro(async () => { const r = {}; $$('.g-dia', s).forEach((d) => { const nom = $('b', d).textContent; r[d.dataset.d] = $$('span', d).slice(0, +d.dataset.n).map((x) => { const [a, b] = $$('input', x).map((i) => i.value); if (!a || !b) throw new Error(`${nom}: faltan las horas`); if (a === b) throw new Error(`${nom}: abre y cierra a la misma hora`); return `${a}-${b}`; }); }); if (!Object.values(r).some((x) => x.length)) throw new Error('Pon al menos un día abierto'); await guarda({ horas: r }, 'Horario guardado'); }, e.target);
    },
  };
  toques(mapa); if (P.abre) { const q = P.abre; P.abre = ''; mapa[q](); }
};
const verPedido = G.verPedido = (k) => {
  const [t] = estado(k), f = (a, b, c) => `<tr${c ? ` class="${c}"` : ''}><td>${a}</td><td class="n">${b}</td></tr>`, PASO = { recibido: 'Pedido', preparando: 'A cocina', listo: 'Listo', entregado: 'Entregado', cancelado: 'Cancelado', no_recogido: 'No vino' }, tel = /^\d{9}$/.test(k.telefono || '');
  modal(`<h3>Pedido ${num(k.numero)} · ${esc(k.nombre || 'Cliente')}</h3><p class="sub">${t}${k.veces ? ` · ha pedido ${cuantos(k.veces, 'vez', 'veces')}` : ''}${k.plantones ? ` · no vino a por ${cuantos(k.plantones, 'pedido', 'pedidos')}` : ''}</p>
   <table class="t tk" style="margin-top:8px">${k.lineas.map((l) => f(`${num(l.n)} x ${junto(l.t)}${(l.op || []).length ? `<br><small>${esc(l.op.map((o) => (o.n > 1 ? `${o.n} ${o.t}` : o.t)).join(', '))}</small>` : ''}`, din(l.i))).join('')}${k.descuento ? f(esc((k.vale || 'Descuento').replace(/ · -[^·]*$/, '')), '-' + din(k.descuento)) : ''}${f('Total', din(k.total), 'g')}${k.devuelto ? f('Devuelto', '-' + din(k.devuelto)) : ''}</table>
   ${k.nota ? `<p class="info" style="margin-top:8px"><b>Nota:</b> ${esc(k.nota)}</p>` : ''}${k.motivo ? `<p class="info" style="margin-top:8px"><b>Por qué:</b> ${esc(k.motivo)}</p>` : ''}
   <p class="sub" style="margin-top:8px">${Object.entries(k.pasos || {}).filter(([p]) => PASO[p]).sort((a, b) => (a[1] < b[1] ? -1 : 1)).map(([p, x]) => `${PASO[p]} a las ${hora(x)}`).join(' · ')}${k.cobrado ? '' : ' · sin cobrar'}</p>
   ${tel ? `<a class="cta" href="tel:+34${k.telefono}">Llamar al ${esc(k.telefono.replace(/(\d{3})(?=\d)/g, '$1 '))}</a>` : ''}<button class="cta ghost" onclick="cerrarModal()">Cerrar</button>`);
};

// =====================================================================
// LA TARJETA DEL KEBAB EN EL MÓVIL: de dónde sale, y los números que reparte la app
// =====================================================================
// En la base son dos datos: enlaces.tarjeta (la página del kiosco para apuntarse) y tarjeta_movil (la da la app). Sin ninguno, solo vale la de plástico
const TM = {
  plastico: ['Solo la de plástico', 'El cliente escanea la suya con la app y la lleva en el móvil.'],
  kiosco: ['La da el kiosco', 'Mosaico te da un enlace para apuntarse, y la app lleva allí al cliente.'],
  app: ['La da la app', 'Cada cliente que se apunta recibe un número de tu lista. El kiosco tiene que tener cargados los mismos.'],
}, deDonde = (n) => ((n.enlaces || {}).tarjeta ? 'kiosco' : n.tarjeta_movil ? 'app' : 'plastico'), POCOS = 50;
G.tarjetaMovil = (n, quedan) => { const d = deDonde(n), en = (n.enlaces || {}).tarjeta, da = d === 'app', falta = da && quedan < POCOS; return `<div class="panel" id="tmP"><h3>La tarjeta en el móvil</h3><div class="g-luz ${d === 'plastico' ? '' : falta ? 'pausa' : 'on'}"><b>${TM[d][0]}</b></div><p class="hint" style="margin:10px 0">${TM[d][1]}</p>
   ${da || quedan ? `<div class="g-hi"><span>${da ? 'Números que quedan por dar' : 'Números cargados para el móvil'}</span><b>${num(quedan)}</b></div>` : ''}${falta ? `<p class="g-nota">${quedan ? 'Quedan pocos.' : 'No quedan: nadie más puede hacerse la tarjeta.'} Carga más números, y que Mosaico cargue los mismos en el kiosco.</p>` : ''}
   ${en ? `<div class="dato g-en"><span><small>El enlace</small><b>${esc(en)}</b></span><a class="sm" href="${esc(en)}" target="_blank" rel="noopener">Probarlo</a></div>` : ''}<div class="bar par"><button class="cta inline ghost" id="tmC">Cambiar</button>${da ? '<button class="cta inline ghost" id="tmN">Cargar más</button>' : ''}</div></div>`; };
G.cambiaTarjeta = (n) => {
  const d = deDonde(n), era = (n.enlaces || {}).tarjeta || '', s = modal(`<h3>La tarjeta en el móvil</h3>${Object.entries(TM).map(([k, [t, x]]) => `<label class="g-ra"><input type="radio" name="tm" value="${k}"${k === d ? ' checked' : ''}><span><b>${t}</b><small>${x}</small></span></label>${k === 'kiosco' ? `<label class="fld g-ba" id="tmW"${d === k ? '' : ' hidden'}><span>Pega aquí el enlace de Mosaico</span><input id="tmE" inputmode="url" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="https://" value="${esc(era)}"></label>` : ''}`).join('')}<button class="cta" id="ok">Guardar</button><button class="cta ghost" onclick="cerrarModal()">Cancelar</button>`);
  s.onchange = (e) => { if (e.target.name === 'tm') { $('#tmW', s).hidden = e.target.value !== 'kiosco'; if (e.target.value === 'kiosco') $('#tmE', s).focus(); } };
  // el enlace llega en un mensaje, y al copiarlo viene con texto alrededor. Aquí se pierden los saltos de línea, y la palabra de después quedaría pegada al enlace: al pegar se saca él solo
  $('#tmE', s).onpaste = (e) => { const l = e.clipboardData.getData('text').match(/https:\/\/[^\s<>"«»]+/gi) || []; if (l.length === 1) { e.preventDefault(); e.target.value = l[0].replace(/[.,;:!?)\]'*]+$/, ''); } };
  $('#ok', s).onclick = (e) => seguro(async () => {
    const m = $('[name=tm]:checked', s).value, url = $('#tmE', s).value.trim(); let u = null; if (m === d && (m !== 'kiosco' || url === era)) return cerrarModal();
    if (m === 'kiosco') { if (!url) throw new Error('Pega el enlace que te ha dado Mosaico'); if (/\s/.test(url)) throw new Error('Deja solo el enlace, sin espacios ni nada más'); try { u = new URL(url); } catch (x) {} if (!u || u.protocol !== 'https:') throw new Error('Ese enlace no vale: tiene que empezar por https://'); if (!u.hostname.includes('.')) throw new Error('Ese enlace no está entero: cópialo otra vez'); }
    // elegir una quita la otra. Los demás enlaces se vuelven a leer: se pueden haber cambiado en «Tiendas» con esto abierto
    const guarda = async () => { const [y] = await Api.sel('negocios', 'select=enlaces&id=eq.kebab'), enlaces = { ...(y.enlaces || {}) }; delete enlaces.tarjeta; if (u) enlaces.tarjeta = url; await Api.upd('negocios', 'id=eq.kebab', { enlaces, tarjeta_movil: m === 'app' }); return { plastico: 'Guardado. El cliente escanea la suya de plástico', kiosco: 'Guardado. La app lleva a ese enlace', app: 'Guardado. La app ya da tarjetas' }[m]; };
    if (m === 'app') {
      const q = (await Api.rpc('admin_resumen', { p_negocio: 'kebab' })).moviles_libres;
      if (!q) return avisa('Faltan los números', 'La app da a cada cliente un número de tu lista, y no hay ninguno cargado. Cárgalos antes: los mismos que tenga el kiosco.', 'Cargar los números', () => { cerrarModal(); aNumeros(); }, false);
      return avisa('Que la dé la app', `Hay ${cuantos(q, 'número', 'números')} para dar. <b>Mosaico tiene que haber cargado los mismos en el kiosco:</b> si no, el kiosco no conoce la tarjeta del cliente. Pregúntaselo antes.`, 'Ya están en el kiosco', guarda, false);
    }
    // quien ya la recibió de la app la sigue viendo en su móvil, pero sin altas en la app tampoco se puede entrar desde otro: se dice antes
    const k = d === 'app' ? (await Api.sel('tarjetas', 'select=codigo&serie=eq.kebab&movil=is.true&estado=eq.activa&limit=1000')).length : 0;
    if (k) return avisa(`Cambiar a «${TM[m][0]}»`, `${k === 1 ? 'Un cliente ya tiene' : `${k > 999 ? 'Más de mil' : num(k)} clientes ya tienen`} una tarjeta dada por la app. ${k === 1 ? 'La sigue viendo en su móvil y le vale' : 'La siguen viendo en su móvil y les vale'} en el kiosco, pero desde otro móvil ya no ${k === 1 ? 'podrá' : 'podrán'} entrar.`, 'Cambiar', guarda, false);
    const t = await guarda(); cerrarModal(); toast(t); await G.pinta(); }, e.target);
};
// lleva a donde se cargan, con «Para el móvil» ya elegido
const aNumeros = G.aNumeros = () => { const b = $('#ser [data-v="kebab-movil"]'); if (!b) return; b.click(); $('#carga').scrollIntoView({ block: 'start' }); };

// Los números de una lista: uno en cada línea, o la columna de un archivo que los tenga. Lo que no está claro no entra, y se dice por qué.
// Excel enseña uno de 13 cifras como «9,63E+12»: ahí ya se han perdido las últimas, y quitando solo lo que no es una cifra pueden salir otras 13, que son de una tarjeta que no existe o de otra persona
const EXCEL = 'Excel lo ha acortado y le faltan cifras. Elige el archivo de la lista tal cual, sin abrirlo en Excel.', cuadra = (c) => [...c].reduce((t, x, i) => t + x * (i % 2 ? 3 : 1), 0) % 10 === 0;
G.leeNumeros = (texto, movil) => {
  const bien = [], mal = [], limpia = (t) => t.replace(/^[\s"'=]+|[\s"']+$/g, ''), corto = (t) => /\d\s?E\s?\+?\s?\d/i.test(t);
  const mira = (t) => {
    const c = t.replace(/[\s.-]/g, ''), n = c.replace(/\D/g, '').length;
    if (!/^\d{13}$/.test(c)) return mal.push([t, `Tiene ${cuantos(n, 'cifra', 'cifras')} y hacen falta 13.${n < 13 && !esKebab() ? ' Si empezaba por ceros, Excel se los ha quitado.' : ''}`]);
    if (movil && !c.startsWith('963')) return mal.push([t, 'No empieza por 963: no es una tarjeta del Kebab.']);
    // «9,63E+12» devuelto a número es 9630000000000, y su última cifra cuadra por casualidad
    if (/0{9}$/.test(c) || /0{6}$/.test(c) && (movil || !cuadra(c))) return mal.push([t, EXCEL]);
    if (movil && !cuadra(c)) return mal.push([t, 'La última cifra no cuadra con las demás: está mal copiado.']);
    bien.push(c);
  };
  // los de 13 cifras que hay en un trozo: con puntos en los miles, separado por espacios como en la tarjeta, o varios seguidos
  const saca = (t) => { const c = limpia(t); return /^\d([.,\s]\d{3}){4}$/.test(c) || /^\d{13}$/.test(c.replace(/[\s.-]/g, '')) ? [c.replace(/\D/g, '')] : (c.match(/\d+/g) || []).filter((x) => x.length === 13); };
  for (const l of texto.replace(/\ufeff/g, '').split(/\r\n|\r|\n/)) {
    if (!/\d/.test(l)) continue;                                                                       // la cabecera, o una línea vacía
    const cs = l.split(/[;\t]/).filter((c) => /\d/.test(c)), ma = cs.filter(corto), si = cs.filter((c) => !corto(c)).flatMap((c) => { const v = saca(c); return v.length ? v : c.split(',').flatMap(saca); });
    ma.forEach((c) => mal.push([limpia(c), EXCEL])); si.forEach(mira);
    if (si.length) (l.match(/\d+/g) || []).filter((x) => x.length > 9 && x.length !== 13).forEach(mira); // a uno de los de la línea le faltan o le sobran cifras
    else if (!ma.length) mira(limpia(cs[0]));
  }
  return { bien, mal };
};
// De los que ya estaban, cuántos son de la otra clase. La app no da los de plástico; y uno que da la app, impreso, sería la misma tarjeta para dos personas
const deLaOtra = async (cods, movil) => { const hay = new Set(cods); let n = 0, u = ''; for (;;) { const x = await Api.sel('tarjetas', `select=codigo&serie=eq.kebab&movil=is.${!movil}&order=codigo.asc&limit=1000${u && '&codigo=gt.' + u}`); n += x.filter((t) => hay.has(t.codigo)).length; if (x.length < 1000) return n; u = x[x.length - 1].codigo; } };
const CARGA = {
  kebab: ['Las impresas que das en la tienda. Pasa cada una por el lector, escribe sus números, uno en cada línea, o elige el archivo de la imprenta. Cada número tiene 13 cifras.', 'Elegir el archivo de la imprenta',
    'Las impresas que das en la tienda. Mientras los puntos los lleve el kiosco no hace falta cargarlas aquí: la app no las usa.'],
  'kebab-movil': ['Los que da la app, sin imprimir. Tienen que ser los mismos que Mosaico cargue en el kiosco. Pega la lista, uno en cada línea, o elige el archivo. Cada número tiene 13 cifras y empieza por 963.', 'Elegir el archivo de los números'],
};
G.cargaNumeros = (n) => `<div class="panel" id="carga"><h3>${esKebab() ? 'Cargar números de tarjeta' : 'Añadir tarjetas de plástico'}</h3>${esKebab() ? trozos('ser', [['kebab', 'De plástico'], ['kebab-movil', 'Para el móvil']], G.off || deDonde(n) === 'app' ? 'kebab-movil' : 'kebab') : ''}<p class="hint" id="caT" style="margin:${esKebab() ? '12px' : '-4px'} 0 12px">Pasa cada tarjeta por el lector, escribe sus números, uno en cada línea, o elige el archivo de la imprenta. Cada número tiene 13 cifras.</p>
   ${esKebab() ? '' : '<div class="bar"><select id="ser" aria-label="Qué tarjetas son"><option value="supermercado">Supermercado (roja)</option><option value="restaurante">Restaurantes (blanca)</option><option value="premium">Premium (dorada)</option><option value="personal">Personal (negra)</option></select></div>'}<label class="foto"><b id="csvT">Elegir el archivo de la imprenta</b><input type="file" id="csv" accept=".csv,.txt"></label>
   <textarea id="imp" rows="5" aria-label="Los números de las tarjetas" placeholder="${esKebab() ? '963' : '000'}0000000550"></textarea><button class="cta inline" id="bi" style="margin-top:10px">${esKebab() ? 'Cargarlos' : 'Añadirlas'}</button><div id="ir" role="status"></div></div>`;
// n: el Kebab como está ahora. alDia: vuelve a pintar las cifras y la lista
G.ponCarga = (n, alDia) => {
  const caja = $('#imp'), ser = $('#ser'), serie = () => (esKebab() ? $('[aria-pressed=true]', ser).dataset.v : ser.value), pinta = () => { const [t, f, k] = CARGA[serie()] || []; if (t) { $('#caT').textContent = G.off && k || t; $('#csvT').textContent = f; } };
  if (esKebab()) { ser.onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; $$('button', ser).forEach((x) => x.setAttribute('aria-pressed', x === b)); $('#ir').innerHTML = ''; pinta(); }; pinta(); }
  caja.oninput = () => { G.sucio = !!caja.value.trim(); };
  $('#csv').onchange = (e) => { const f = e.target.files[0]; if (f) seguro(async () => { const t = await new Response(f).text(); e.target.value = ''; if (/^PK\u0003|\u0000/.test(t)) throw new Error('Ese archivo es de Excel y aquí no se puede leer. Elige el que acaba en .csv, o copia la columna y pégala.');
    const l = t.split(/\r\n|\r|\n/).filter((x) => /\d/.test(x)); if (!l.length) throw new Error('Ese archivo no tiene números');
    // cargar una lista en el sitio de la otra no se puede deshacer. Si el archivo dice en su nombre para qué es (el de herramientas/numeros.py lo dice), se pone solo en el suyo
    const nom = f.name.normalize(), va = /m[oó]vil/i.test(nom) ? 'kebab-movil' : /pl[aá]stic|impren|impres/i.test(nom) ? 'kebab' : ''; if (esKebab() && va) $(`[data-v="${va}"]`, ser).click();
    caja.value = l.join('\n'); G.sucio = true; $('#ir').innerHTML = ''; $('#csvT').textContent = `${cuantos(l.length, 'línea leída', 'líneas leídas')}. Ahora toca «${$('#bi').textContent}»`; }); };
  $('#bi').onclick = (e) => seguro(async () => {
    const s = serie(), mov = s === 'kebab-movil', { bien, mal } = G.leeNumeros(caja.value, mov); if (!bien.length && !mal.length) throw new Error('Escribe o pasa antes algún número');
    const entra = async () => {
      const r = bien.length ? await Api.rpc('admin_importar_tarjetas', { p_codigos: bien, p_serie: s }) : { nuevas: 0, repetidas: 0, revisar: [] }; r.revisar.forEach((x) => mal.push([x, 'No es un número de tarjeta.']));
      const otra = r.repetidas && esKebab() ? await deLaOtra(bien, mov) : 0, por = new Map(); mal.forEach(([t, x]) => por.set(x, [...(por.get(x) || []), t]));
      // los que hay que revisar se quedan en la casilla, para corregirlos ahí mismo
      caja.value = mal.map(([t]) => t).join('\n'); G.sucio = false; pinta();
      $('#ir').innerHTML = `<p class="g-si"><b>${!r.nuevas ? 'No ha entrado ninguno nuevo.' : r.nuevas === 1 ? 'Ha entrado 1 número.' : `Han entrado ${num(r.nuevas)} números.`}</b>${r.repetidas ? ` ${r.repetidas === 1 ? '1 ya estaba.' : `${num(r.repetidas)} ya estaban.`}` : ''}</p>
       ${otra ? `<p class="g-nota">${mov ? `De los que ya estaban, ${num(otra)} ${otra === 1 ? 'es una tarjeta' : 'son tarjetas'} de plástico, y la app no ${otra === 1 ? 'la' : 'las'} da. Para el móvil hacen falta otros números.` : `De los que ya estaban, ${num(otra)} ${otra === 1 ? 'es' : 'son'} de los que da la app: no ${otra === 1 ? 'lo' : 'los'} des en plástico, o dos personas tendrán la misma tarjeta.`}</p>` : ''}
       ${mal.length ? `<p class="g-si"><b>${mal.length === 1 ? 'Hay 1 que revisar:' : `Hay ${num(mal.length)} que revisar:`}</b> no ${mal.length === 1 ? 'ha' : 'han'} entrado. ${mal.length === 1 ? 'Se queda' : 'Se quedan'} arriba, en la casilla.</p>${[...por].map(([x, l]) => `<div class="g-mal"><b>${l.slice(0, 5).map((t) => esc(t.slice(0, 40))).join(', ')}${l.length > 5 ? ` y ${num(l.length - 5)} más` : ''}</b><small>${x}</small></div>`).join('')}` : ''}
       ${mov && r.nuevas && deDonde(n) !== 'app' ? '<p class="info">Para que la app los dé, toca «Cambiar» arriba, en «La tarjeta en el móvil».</p>' : ''}`;
      await alDia(); $('#ir').scrollIntoView({ block: 'nearest' });
    };
    if (!esKebab() || !bien.length) return entra();
    // las dos listas del Kebab empiezan igual, y cargar una por la otra no se puede deshacer: se dice antes qué son
    avisa(mov ? `Cargar ${cuantos(bien.length, 'número', 'números')} para el móvil` : `Cargar ${cuantos(bien.length, 'tarjeta', 'tarjetas')} de plástico`, `${mov ? 'La app dará uno a cada cliente. <b>No pueden ser los de las tarjetas impresas:</b> dos personas tendrían la misma. Y Mosaico tiene que cargar los mismos en el kiosco.' : 'Son las impresas que das en la tienda, y la app no se las da a nadie. <b>Si es la lista para el móvil, cancela y elige «Para el móvil»:</b> después no se puede cambiar.'}${mal.length ? ` ${cuantos(mal.length, 'no vale y no entra', 'no valen y no entran')}: ahora ves cuáles.` : ''}`, mov ? 'No están impresas: cargar' : 'Son las impresas: cargar', async () => { cerrarModal(); await entra(); }, false); }, e.target);
  if (P.abre === 'numeros') { P.abre = ''; setTimeout(aNumeros); }                                     // después de que la pantalla suba arriba del todo, como hace siempre al entrar
};

// =====================================================================
// VENTAS
// =====================================================================
const N = { dias: 30 }, PLAZOS = [[7, '7 días'], [30, '30 días'], [90, '3 meses'], [365, '1 año']];
// un tope redondo para el eje, sin dejar media gráfica vacía: 150, 200, 300…
const tope = (m) => { if (m <= 0) return 1; const e = 10 ** Math.floor(Math.log10(m)); return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((x) => x * e).find((x) => x >= m); };
// Barras de una sola serie. Al pasar el dedo o el ratón se lee cada una arriba; con el teclado, con las flechas. Los números, también en tabla
// Con «40 mil €» a la derecha, o «25 sept» debajo, caben menos días: en un móvil estrecho se pisaban
function barras(id, l, { valor, leer, eje, vacio, cab }) {
  const m = Math.max(...l.map((x) => x.v), 0); if (!m) return `<p class="empty">${vacio}</p>`; const t = tope(m), mejor = l.findIndex((x) => x.v === m), largo = [t, t / 2].some((x) => eje(x).length > 7), cada = Math.max(1, Math.ceil(l.length / (largo || l.some((x) => x.k.length > 6) ? 5 : 6)));
  return `<div class="g-g${largo ? ' g-gm' : ''}" id="${id}" data-m="${mejor}"><p class="g-gl" aria-live="off"></p><div class="g-gz"><div class="g-gy"><span>${eje(t)}</span><span>${eje(t / 2)}</span><span>0</span></div><div class="g-gb" tabindex="0" role="img" aria-label="${esc(cab)}. Lo más alto: ${esc(leer(l[mejor])[1])}, ${esc(leer(l[mejor])[0])}">${l.map((x) => `<i><u style="height:${(x.v / t * 100).toFixed(2)}%"></u></i>`).join('')}</div></div>
   <div class="g-gx">${l.map((x, i) => `<span>${(l.length - 1 - i) % cada ? '' : esc(x.k)}</span>`).join('')}</div></div>
   <details class="mas"><summary>Ver los números</summary><table class="t">${l.filter((x) => x.v).map((x) => `<tr><td>${esc(leer(x)[1])}</td><td class="n">${valor(x)}</td></tr>`).join('')}</table></details>`;
}
function enciende(id, l, leer) {
  const g = document.getElementById(id); if (!g) return; const z = $('.g-gb', g), bs = $$('i', z), mejor = +g.dataset.m; let en = -1;
  const lee = (i, x) => { en = i; bs.forEach((b, j) => b.classList.toggle('on', j === i)); const [a, b] = leer(l[i]); const p = $('.g-gl', g); p.textContent = ''; const f = document.createElement('b'); f.textContent = a; p.append(f, ' ' + (x || '') + b); };
  const base = () => lee(mejor, 'Lo más alto: '); base(); z.onpointermove = z.onpointerdown = (e) => { const r = z.getBoundingClientRect(), i = Math.min(l.length - 1, Math.max(0, Math.floor((e.clientX - r.left) / r.width * l.length))); if (i !== en) lee(i); };
  z.onpointerleave = (e) => { if (e.pointerType === 'mouse') base(); }; z.onkeydown = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); lee(Math.min(l.length - 1, Math.max(0, en + d))); } };
}
// los días sin ventas también cuentan. Más de 60 días: por semanas. Un año: por meses
function reparte(r, dias) {
  const m = new Map(r.dias.map((x) => [x.d, x])), l = [], c = { day: 'numeric', month: 'short' }; for (let i = 0; i < dias; i++) { const d = new Date(r.desde + 'T12:00:00'); d.setDate(d.getDate() + i); const k = d.toLocaleDateString('sv-SE'), x = m.get(k) || { n: 0, c: 0 }; l.push({ d: k, n: x.n, v: x.c }); }
  if (dias <= 60) return l.map((x) => ({ ...x, k: dias <= 7 ? enDia(x.d, { weekday: 'short' }) : enDia(x.d, c), t: enDia(x.d, { weekday: 'short', ...c }) }));                    // corto: en el móvil tiene que caber en un renglón
  const g = new Map(); l.forEach((x, i) => { const k = dias > 200 ? x.d.slice(0, 7) : String(Math.floor((l.length - 1 - i) / 7)), y = g.get(k) || { d: x.d, n: 0, v: 0 }; y.n += x.n; y.v += x.v; y.f = x.d; g.set(k, y); });
  return [...g.values()].map((x) => (dias > 200 ? { ...x, k: enDia(x.d, { month: 'short' }), t: enDia(x.d, { month: 'long', year: 'numeric' }) } : { ...x, k: enDia(x.d, c), t: `del ${enDia(x.d, c)} al ${enDia(x.f, c)}` }));
}
V.ventas = async () => {
  const [r] = await Promise.all([Api.rpc('admin_ventas', { p_negocio: G.neg, p_dias: N.dias }), G.apagado()]);
  // con el kiosco no llega ninguna: en vez de ceros, se dice dónde se miran. Si este año hubo pedidos de la app, se siguen viendo
  if (G.kiosco && !r.pedidos && !(await Api.rpc('admin_ventas', { p_negocio: G.neg, p_dias: 365 })).pedidos) { B().innerHTML = `<h2 class="t">Ventas</h2>${enKiosco('Las ventas del Kebab se miran en HioPOS. A la app no le llega lo que se cobra allí: aquí no hay ninguna que contar.')}`; return; }
  const ke = esKebab(), que = ke ? ['pedido', 'pedidos'] : ['compra', 'compras'], st = (n, v, x = '') => `<div class="stat"><small>${n}</small><b>${v}</b>${x ? `<span>${x}</span>` : ''}</div>`;
  const l = reparte(r, N.dias), hs = r.horas.length ? Array.from({ length: r.horas[r.horas.length - 1].h - r.horas[0].h + 1 }, (_, i) => { const h = r.horas[0].h + i, x = r.horas.find((z) => z.h === h); return { h, v: x ? x.n : 0, k: String(h) }; }) : [], leeD = (x) => [din(x.v), `${x.t} · ${cuantos(x.n, ...que)}`], leeH = (x) => [cuantos(x.v, ...que), `de ${x.h}:00 a ${(x.h + 1) % 24}:00`];
  B().innerHTML = `<div class="g-cab"><div><h2 class="t">Ventas</h2><p class="hint">${ke ? `Los pedidos hechos con la app y cobrados.${G.kiosco ? ' Las ventas del kiosco se miran en HioPOS.' : ''}` : 'Las compras de tus socios, con su tarjeta o su móvil.'}</p></div></div>${trozos('gPl', PLAZOS.map(([k, t]) => [String(k), t]), String(N.dias))}
   <div class="stats" style="margin-top:14px">${st('Vendido', din(r.vendido))}${st(ke ? 'Pedidos' : 'Compras', num(r.cobrados))}${st('De media', din(r.medio))}${st('Clientes', num(r.clientes), r.repiten ? `${num(r.repiten)} ${r.repiten === 1 ? 'ha vuelto' : 'han vuelto'}` : '')}</div>
   <div class="dobla"><div class="panel"><h3>${N.dias > 200 ? 'Mes a mes' : N.dias > 60 ? 'Semana a semana' : 'Día a día'}</h3>${barras('gD', l, { valor: (x) => din(x.v), leer: leeD, eje: (x) => (x >= 100000 ? num(x / 100000) + ' mil' : (x / 100).toLocaleString('es-ES')) + ' €', vacio: `En estos días no hay ${que[1]}.`, cab: 'Lo vendido' })}</div>
   <div class="panel"><h3>A qué horas</h3>${barras('gH', hs, { valor: (x) => num(x.v), leer: leeH, eje: (x) => (Number.isInteger(x) ? num(x) : ''), vacio: 'Cuando haya ventas, aquí se ven las horas con más gente.', cab: 'Las horas' })}</div></div>
   <div class="dobla"><div class="panel g-lista"><h3>Lo que más se vende</h3>${r.productos.slice(0, 10).map((x) => (ke ? `<div class="g-p"><div class="g-pv">${foto(x.f)}<span><b>${junto(x.t)}</b><small>${din(x.c)}</small></span></div><span class="g-pe"><b>${num(x.n)}</b></span></div>` : `<div class="it"><span><b>${junto(bonito(x.t))}</b><small>${din(x.c)}</small></span><i><b>${num(x.n)}</b>${x.n === 1 ? 'vendido' : 'vendidos'}</i></div>`)).join('') || `<p class="empty">${ke ? 'Todavía no hay pedidos cobrados.' : 'Sale cuando la caja manda el detalle de los tickets.'}</p>`}</div>
   ${ke ? `<div class="panel"><h3>Lo demás</h3><div class="g-hi"><span>Con cupón o premio</span><b>${num(r.con_cupon)}</b></div><div class="g-hi"><span>Descontado</span><b>${din(r.descontado)}</b></div><div class="g-hi"><span>Cancelados</span><b>${num(r.cancelados)}</b></div><div class="g-hi"><span>No vinieron a por él</span><b>${num(r.no_recogidos)}</b></div></div>` : ''}</div>`;
  enciende('gD', l, leeD); enciende('gH', hs, leeH); $('#gPl').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) { N.dias = +b.dataset.v; B().classList.add('g-esp'); G.pinta().finally(() => B().classList.remove('g-esp')); } };
};

// =====================================================================
// HOY: lo que pasa y lo que falta por hacer
// =====================================================================
async function revisar() {
  const n = '&negocio=eq.' + G.neg, h = hoy(), aun = `&or=(hasta.is.null,hasta.gte.${h})`, r = [], [os, ps, ag, [t], pr] = await Promise.all([Api.sel('ofertas', 'select=titulo,cupon,activa,oculta,desde,hasta,foto_url,caja_ref,dto_tipo&activa=is.true&cliente_id=is.null' + aun + n), Api.sel('recompensas', 'select=nombre,stock&activa=is.true' + aun + n), esKebab() ? Api.sel('cat_agotados', 'select=que,hasta&hasta=is.null' + n) : [],
    Api.sel('negocios', 'select=pedidos,pedidos_pausa,horas,suma_puntos,tarjeta_movil,enlaces&id=eq.' + G.neg), esKebab() ? Api.sel('cat_productos', 'select=ref&activo=is.true&precio_cent=is.null' + n) : []]);
  const manda = esKebab() && MANDA(t.pedidos), sinP = esKebab() && !t.suma_puntos, vivas = os.filter((o) => !o.oculta && (!o.desde || o.desde <= h) && o.foto_url && !(sinP && o.cupon && !(manda && o.dto_tipo))), sinFoto = os.filter((o) => o.caja_ref && !o.oculta && !o.foto_url), fin = vivas.filter((o) => o.hasta && o.hasta <= hoy(1)), gasta = sinP ? [] : ps.filter((x) => x.stock <= 0);
  if (manda && t.pedidos_pausa) r.push(['Los pedidos están en pausa', 'Siguen así hasta que toques «Volver a recibir»', 'pedidos']);
  if (manda && !t.horas) r.push(['Falta el horario', 'La app no sabe cuándo está abierto y deja pedir siempre', 'horario']);
  if (esKebab() && deDonde(t) === 'app') { const q = (await Api.sel('tarjetas', `select=codigo&serie=eq.kebab&movil=is.true&estado=eq.disponible&limit=${POCOS}`)).length; if (q < POCOS) r.push([q ? `Quedan pocos números para la tarjeta del móvil: ${num(q)}` : 'No quedan números para la tarjeta del móvil', `${q ? '' : 'Nadie más puede hacérsela. '}Carga más, aquí y en el kiosco`, 'numeros']); }
  if (!vivas.length) r.push(['No hay ninguna oferta puesta', 'Pon una para que la vean al abrir la app', 'ofertas']);
  if (sinFoto.length) r.push([sinFoto.length === 1 ? 'Una oferta de la caja no tiene foto' : `${num(sinFoto.length)} ofertas de la caja no tienen foto`, 'Sin foto no salen en la app', 'ofertas']);
  fin.slice(0, 3).forEach((o) => r.push([`${o.titulo}`, `${o.cupon ? 'El cupón' : 'La oferta'} termina ${o.hasta === h ? 'hoy' : 'mañana'}`, 'ofertas'])); gasta.slice(0, 3).forEach((x) => r.push([x.nombre, 'Se ha acabado: quítalo o pon más', 'premios']));
  if (ag.length) r.push([cuantos(ag.length, 'cosa agotada', 'cosas agotadas') + ' sin fecha', 'Míralo por si ya hay', 'productos']); if (pr.length) r.push([cuantos(pr.length, 'producto sin precio', 'productos sin precio'), manda ? 'No se pueden pedir' : 'En la app salen sin él', 'productos']);
  return r;
}
V.hoy = async () => {
  // con el kiosco no llega nada de lo que se vende: ni se piden ni se enseñan ceros
  await G.apagado(); const { nombre, cuando, cosas, pts, tlf } = G, ke = esKebab(), ki = G.kiosco, ped = ke && !ki, [r, falta, v, vivas] = await Promise.all([Api.rpc('admin_hoy', { p_negocio: G.neg }), revisar(), ped ? Api.rpc('admin_ventas', { p_negocio: G.neg, p_dias: 1 }) : null, ped ? enMarcha() : null]);
  const st = (n, x) => `<div class="stat"><small>${n}</small><b>${x}</b></div>`, cocina = ped ? vivas.filter((k) => k.estado !== 'recibido').length : 0, compras = !ke || r.compras || r.ultimas.length, gente = !ki || G.kb.cuentas || r.socios > 0;
  const cifras = ped ? st('Pedidos de la app', num(v.pedidos)) + st('Vendido por la app', din(v.vendido)) + st('En marcha ahora', num(cocina)) + st('Se han apuntado', num(r.nuevos)) : ki ? (gente ? st('Se han apuntado', num(r.nuevos)) + st('Clientes en total', num(r.socios)) : '') : st('Se han apuntado', num(r.nuevos)) + st('Compras de socios', num(r.compras)) + st('Vendido a socios', din(r.vendido_cent)) + st('Socios en total', num(r.socios));
  B().innerHTML = `<h2 class="t">Hoy, ${enDia(hoy())}</h2>
   ${cifras ? `<div class="stats">${cifras}</div>` : ''}
   ${falta.length ? `<div class="panel g-falta"><h3>Para mirar hoy</h3>${falta.map(([t, x, a]) => `<button class="it" data-g="${['horario', 'numeros'].includes(a) ? a : 'ir:' + a}"><span><b>${junto(t)}</b><small>${esc(x)}</small></span></button>`).join('')}</div>` : ''}
   <div class="dobla">${compras ? `<div class="panel"><h3>Últimas compras</h3>${r.ultimas.map((m) => `<button class="it" data-g="ir:cliente-${m.cliente_id}"><span><b>${nombre(m)}</b><small>${[cuando(m.fecha), m.articulos ? cosas(m.articulos) : ''].filter(Boolean).join(' · ')}</small></span><i><b>${din(m.importe_cent)}</b>${m.puntos > 0 ? '+' + pts(m.puntos) : ''}</i></button>`).join('') || '<p class="empty">Todavía no ha comprado ningún socio.</p>'}</div>` : ''}
   ${gente ? `<div class="panel"><h3>Últimos que se han apuntado</h3>${r.altas.map((c) => `<button class="it" data-g="ir:cliente-${c.id}"><span><b>${nombre(c)}</b><small>${[cuando(c.alta), tlf(c.telefono)].filter(Boolean).join(' · ')}</small></span></button>`).join('') || '<p class="empty">Todavía no se ha apuntado nadie.</p>'}</div>` : ''}${ki ? enKiosco('Lo que se vende y los puntos se miran en HioPOS. Aquí se cuida lo que enseña la app: la carta, las ofertas y la tarjeta.') : ''}</div>`;
  toques({ horario() { P.abre = 'horas'; G.ir('pedidos'); }, numeros() { P.abre = 'numeros'; G.ir('tarjetas'); } });
};

// =====================================================================
// CUPONES Y PREMIOS que salen de la carta (los usan los formularios de admin.html)
// =====================================================================
const QUIEN = { todos: 'Todos los socios', con_ofertas: 'Los que aceptan ofertas', nuevos: 'Los nuevos: primeros 30 días', dormidos: 'Los que llevan un mes sin venir', cumple: 'En la semana de su cumpleaños', normal: 'Tarjeta normal', restaurante: 'Restaurantes', premium: 'Premium' };
G.quien = (o) => (o.segmento === 'todos' ? '' : QUIEN[o.segmento] || '');
const vale = (k) => !esKebab() || !['normal', 'restaurante', 'premium'].includes(k) && (!G.kiosco || k === 'todos' || G.kb.cuentas && ['con_ofertas', 'nuevos'].includes(k)); // con el kiosco no se sabe cuándo viene nadie ni su cumpleaños; y sin cuentas en la app, lo que no es para todos no lo ve nadie
G.segmentos = (v) => Object.entries(QUIEN).filter(([k]) => k === v || vale(k)).map(([k, t]) => `<option value="${k}"${k === v ? ' selected' : ''}>${k === 'todos' && G.kiosco ? 'Todos' : t}</option>`).join('');
G.opcionesCarta = (v, pri) => `<option value="">${pri}</option>` + K.s.map((f) => `<optgroup label="${esc(f.nombre)}">${K.de(f.ref).map((p) => `<option value="${esc(p.ref)}"${p.ref === v ? ' selected' : ''}>${esc(p.nombre)}${p.precio_cent != null ? ' · ' + din(p.precio_cent) : ''}</option>`).join('')}</optgroup>`).join('');
// el descuento que la app quita sola al hacer el pedido
G.dto = (s, o) => {
  const z = $('#dto', s); if (!z) return; const cu = $('#cu', s);
  z.innerHTML = `<label class="fld"><span>Qué se descuenta al pedir en la app</span><select id="dt"><option value="">${G.off ? 'Elige el descuento' : 'Nada: se hace en el mostrador'}</option><option value="importe">Euros menos</option><option value="porcentaje">Un tanto por ciento menos</option><option value="producto">Un producto gratis o a otro precio</option></select></label>
   <label class="fld" id="dpW"><span>Qué producto</span><select id="dp">${G.opcionesCarta(o.dto_producto, 'Elige el producto')}</select></label><div class="f2"><label class="fld" id="dvW"><span id="dvT"></span><input id="dv" inputmode="decimal" autocomplete="off"></label><label class="fld" id="dmW"><span>Pedido mínimo (€)</span><input id="dm" inputmode="decimal" placeholder="Sin mínimo" autocomplete="off" value="${o.dto_minimo ? pon(o.dto_minimo) : ''}"></label></div><p class="info" id="dx"></p>`;
  $('#dt', s).value = o.dto_tipo || ''; $('#dv', s).value = o.dto_valor == null ? '' : o.dto_tipo === 'porcentaje' ? o.dto_valor : pon(o.dto_valor);
  const pinta = () => { const t = $('#dt', s).value; z.hidden = !cu.checked; $('#prW', s).hidden = cu.checked && !!t; $('#dpW', s).hidden = t !== 'producto'; $('#dvW', s).hidden = $('#dmW', s).hidden = !t; $('#dvT', s).textContent = { importe: 'Cuántos euros menos', porcentaje: 'Cuánto por ciento', producto: 'A cuánto se queda (0 = gratis)' }[t] || ''; let d = null; try { d = G.dtoLee(s); } catch (e) {} $('#dx', s).textContent = d && d.dto_tipo ? 'El cliente ve: ' + pega(G.dtoDice(d)) : ''; };
  z.oninput = z.onchange = pinta; cu.addEventListener('change', pinta); pinta();
  // al elegir el producto se rellenan la foto y el nombre, si están vacíos
  $('#dp', s).addEventListener('change', (e) => { const p = K.plato(e.target.value); if (!p) return; if (!$('#fU').value && p.foto_url) { $('#fU').value = p.foto_url; $('#fT').style.backgroundImage = `url('${encodeURI(p.foto_url)}')`; $('b', $('#fT').parentNode).textContent = 'Cambiar la foto'; } if (!$('#ti', s).value) $('#ti', s).value = p.nombre; });
};
G.dtoDice = (d) => { const p = d.dto_producto && K.plato(d.dto_producto), m = d.dto_minimo ? ` en pedidos de ${din(d.dto_minimo)} o más` : ''; return d.dto_tipo === 'importe' ? `${din(d.dto_valor)} menos${m}` : d.dto_tipo === 'porcentaje' ? `${d.dto_valor} % menos${m}` : `${p ? p.nombre : 'el producto'} ${d.dto_valor ? 'por ' + din(d.dto_valor) : 'gratis'}${m}`; };
G.dtoLee = (s) => {
  const nada = { dto_tipo: null, dto_valor: null, dto_minimo: 0, dto_producto: null }, cu = $('#dt', s) && $('#cu', s).checked, t = cu ? $('#dt', s).value : ''; if (cu && !t && G.off) throw new Error('Elige qué se descuenta: con los puntos apagados, un cupón sin descuento no sale en la app'); if (!t) return nada;
  const v = $('#dv', s).value.trim(), d = { ...nada, dto_tipo: t, dto_minimo: cent($('#dm', s).value, 'El mínimo') || 0 };
  if (t === 'porcentaje') { const n = +v.replace('%', '').trim(); if (!(Number.isInteger(n) && n >= 1 && n <= 100)) throw new Error('Pon el tanto por ciento: de 1 a 100'); d.dto_valor = n; }
  else { d.dto_valor = cent(v, 'El descuento'); if (t === 'producto') { d.dto_producto = $('#dp', s).value || null; if (!d.dto_producto) throw new Error('Elige qué producto'); if (d.dto_valor == null) throw new Error('Pon a cuánto se queda. Si es gratis, pon 0'); const p = K.plato(d.dto_producto); if (p && p.precio_cent != null && d.dto_valor >= p.precio_cent) throw new Error('Tiene que quedarse más barato que ahora'); } else if (!d.dto_valor) throw new Error('Pon cuántos euros menos'); }
  return d;
};

// ---- los permisos de cada trabajador ----
const PUEDE = { puntos: ['Puntos y tarjetas', 'Pasar tarjetas, apuntar compras y dar premios'], pedidos: ['Pedidos', 'Cobrarlos, pasarlos a cocina y entregarlos'], agotar: ['Lo que se acaba', 'Marcar que algo no queda'], pausa: ['Pausar los pedidos', 'Dejar de recibirlos un rato si no se da abasto'] };
// Los que hacen algo ahora. En el Kebab con el kiosco nadie cobra ni atiende pedidos, y las tarjetas solo se miran si las da la app
const todosDe = (x) => Object.keys(PUEDE).filter((k) => x.negocio === 'kebab' || k === 'puntos'), sinCobrar = (x) => x.negocio === 'kebab' && G.kb.kiosco, valen = (x) => todosDe(x).filter((k) => !sinCobrar(x) || k === 'agotar' || k === 'puntos' && G.kb.cuentas), dicePuede = (x, k) => (k === 'puntos' && sinCobrar(x) ? ['Tarjetas', 'Buscar a un cliente y darle el código para entrar en la app'] : PUEDE[k]);
G.permisos = (x) => { const v = valen(x), l = x.permisos || Object.keys(PUEDE), si = v.filter((k) => l.includes(k)); return x.rol === 'admin' ? 'Todo' : si.length === v.length && !sinCobrar(x) ? 'Toda la caja' : si.map((k) => dicePuede(x, k)[0]).join(', ') || 'Nada'; };
G.cambiaPermisos = (x) => {
  const v = valen(x), l = x.permisos || Object.keys(PUEDE), s = modal(`<h3>Qué puede hacer ${esc(x.nombre)}</h3><p class="sub">Nunca puede cambiar precios, ofertas ni reglas de puntos, ni ver las ventas: eso es solo tuyo.</p>${v.map((k) => interruptor('pm-' + k, dicePuede(x, k)[0], l.includes(k), dicePuede(x, k)[1])).join('')}${sinCobrar(x) ? '<p class="info">No hay más que elegir: los pedidos y el cobro los lleva el kiosco.</p>' : ''}<button class="cta" id="ok">Guardar</button><button class="cta ghost" onclick="cerrarModal()">Cancelar</button>`);
  // los que ahora no salen se quedan como estaban
  $('#ok', s).onclick = (e) => seguro(async () => { const si = v.filter((k) => $('#pm-' + k, s).checked), van = todosDe(x).filter((k) => (v.includes(k) ? si : l).includes(k)), fija = () => Api.upd('staff', 'user_id=eq.' + x.user_id, { permisos: van.length === todosDe(x).length ? null : van });
    if (si.includes('pausa') && !si.includes('pedidos')) throw new Error('Para pausar los pedidos tiene que verlos: marca también «Pedidos»');
    if (!si.length) return avisa('Dejarle sin nada', `${esc(x.nombre)} podrá entrar, pero no tendrá nada que hacer.`, 'Dejarle sin nada', async () => { await fija(); return 'Guardado'; });
    await fija(); cerrarModal(); toast('Guardado'); G.pinta(); }, e.target);
};
G.cent = cent; G.precio = pon;
}
