/* App de puntos. La misma para las dos tiendas: cada página (index.html, kebab.html) dice cuál es con window.TIENDA.
   Los puntos los calcula siempre el servidor. Aquí solo se enseñan. */
{
const T = window.TIENDA, id = T.id, CLAVE = 'club.' + id + '.datos';
const guarda = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const lee = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const I = {
  inicio: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .7-1.5l7-6a2 2 0 0 1 2.6 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  premios: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.500-5a2.500 2.500 0 0 1 0 5"/>',
  codigo: '<rect width="5" height="5" x="3" y="3" rx="1"/><rect width="5" height="5" x="16" y="3" rx="1"/><rect width="5" height="5" x="3" y="16" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3M21 21v.01M12 7v3a2 2 0 0 1-2 2H7M3 12h.01M12 3h.01M12 16v.01M16 12h1M21 12v.01M12 21v-1"/>',
  ofertas: '<path d="M12.6 2.600A2 2 0 0 0 11.200 2H4a2 2 0 0 0-2 2v7.200a2 2 0 0 0 .6 1.400l8.700 8.700a2.400 2.400 0 0 0 3.400 0l6.600-6.600a2.400 2.400 0 0 0 0-3.400z"/><circle cx="7.5" cy="7.5" r=".6"/>',
  cuenta: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>', ir: '<path d="m9 18 6-6-6-6"/>'
};
const ico = (k) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;
const cent = (c) => (c % 100 ? eur(c) : c / 100 + ' €');
const pl = (n) => num(n) + (Math.abs(n) === 1 ? ' punto' : ' puntos');
const dia = (f) => new Date(/^\d{4}-\d\d-\d\d$/.test(f) ? f + 'T12:00' : f).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
const bonito = (n) => n.length === 13 ? `${n[0]} ${n.slice(1, 7)} ${n.slice(7)}` : n;
const hoy = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
const vigente = (x) => !x.hasta || x.hasta >= hoy();

let D = lee(CLAVE), pantalla = '', sinRed = false;
const yo = () => D && D.yo;

// ---------- datos ----------
let pidiendo = null;
function carga() {
  return pidiendo = pidiendo || (async () => {
    const antes = yo();
    try {
      const n = await Api.rpc('app_inicio', { p_negocio: id });
      sinRed = false; D = n; guarda(CLAVE, D); pinta();
      if (antes && n.yo && antes.id === n.yo.id) celebra(antes, n.yo);
      if (antes && !n.yo) { cierraCod(); toast('Entra otra vez con tu teléfono.', true); }
    } catch (e) { sinRed = !navigator.onLine || /fetch|network|load/i.test(e.message); pinta(); if (!sinRed && !D) toast(e.message, true); }
  })().finally(() => { pidiendo = null; });
}
function celebra(a, b) {
  const uno = a.movimientos[0] ? a.movimientos[0].id : 0, nuevos = b.movimientos.filter((m) => m.id > uno), suma = nuevos.filter((m) => m.puntos > 0).reduce((s, m) => s + m.puntos, 0);
  if (!suma) return;
  const premio = D.premios.find((p) => !p.agotado && p.puntos > a.puntos && p.puntos <= b.puntos);
  fiesta('+' + num(suma), suma === 1 ? 'punto para ti' : 'puntos para ti', premio && 'Ya puedes pedir: ' + premio.nombre);
}
function fiesta(grande, t, t2) {
  const e = document.createElement('div'); e.className = 'fiesta'; e.setAttribute('role', 'status');
  e.innerHTML = `<b class="${grande.length > 6 ? 't' : ''}">${esc(grande)}</b><p>${esc(t)}</p>${t2 ? `<p>${esc(t2)}</p>` : ''}`;
  document.body.append(e); const q = () => e.remove(); e.onclick = q; setTimeout(q, 2200);
  if (navigator.vibrate) try { navigator.vibrate(60); } catch (x) {}
}

// ---------- trozos de pantalla ----------
const foto = (u, alt) => `<img src="${esc(u)}" alt="${esc(alt || '')}" loading="lazy" decoding="async">`;
// las fotos de comida o de ambiente llenan el ancho; las de producto se ven enteras sobre su fondo
const llena = (u) => /tacos|kebabbox/.test(u || '');
function oferta(o, grande) {
  return `<article class="of ${grande ? 'gr' : ''}">${o.foto_url ? `<div class="im ${llena(o.foto_url) ? 'llena' : ''}">${foto(o.foto_url)}</div>` : ''}<div class="tx">
    ${o.precio_ahora ? `<p class="pvp"><b>${esc(o.precio_ahora)}</b>${o.precio_antes ? `<s>${esc(o.precio_antes)}</s>` : ''}</p>` : ''}<h3>${esc(o.titulo)}</h3>
    ${o.descripcion ? `<p>${esc(o.descripcion)}</p>` : ''}${o.condiciones ? `<p>${esc(o.condiciones)}</p>` : ''}${o.hasta ? `<p>Hasta el ${dia(o.hasta)}</p>` : ''}
    ${o.usado ? '<button type="button" class="b gris" disabled>Ya la has usado</button>' : `<button type="button" class="b ${o.activado ? 'puesta' : ''}" data-cupon="${o.id}" aria-pressed="${!!o.activado}">${o.activado ? 'Activada. Enseña tu código' : 'Activar'}</button>`}</div></article>`;
}
// lo próximo que puede conseguir: el siguiente premio o, si no hay, el siguiente descuento
function proximo(y) {
  const r = D.reglas, p = D.premios.filter((x) => !x.agotado && vigente(x) && x.puntos > y.puntos)[0];
  if (p) return { meta: p.puntos, falta: p.puntos - y.puntos, que: p.nombre };
  const m = Math.max(r.minimo_canje_puntos, (Math.floor(y.puntos / r.paso_canje_puntos) + 1) * r.paso_canje_puntos);
  return { meta: m, falta: m - y.puntos, que: cent(Math.floor(m * r.valor_punto_centimos)) + ' de descuento' };
}
const tramo = () => { const r = D.reglas; return { euros: cent(r.centimos_por_tramo), puntos: r.puntos_por_tramo, paso: r.paso_canje_puntos, vale: cent(Math.floor(r.paso_canje_puntos * r.valor_punto_centimos)) }; };
const empieza = () => D.reglas.empieza && D.reglas.empieza > hoy() ? 'Empieza el ' + dia(D.reglas.empieza) + '.' : '';
// lo que se lleva el cliente dicho en una frase: «Cada 10 €, 1 € para ti»
function lema() {
  const r = D.reglas, por = r.puntos_por_tramo * r.valor_punto_centimos / r.centimos_por_tramo; if (!por) return 'Tus compras te dan puntos';
  const gasta = 100 / por; return gasta <= 2000 && Number.isInteger(Math.round(gasta) / 100) && Math.abs(gasta - Math.round(gasta)) < .01 ? `Cada ${cent(Math.round(gasta))}, 1 € para ti` : 'Tus compras te dan puntos';
}

const V = {
  inicio() {
    const y = yo(), of = D.ofertas.filter(vigente), n = D.negocio, mens = [];
    if (D.reglas.mult_hoy > 1) mens.push({ titulo: D.reglas.mult_hoy == 2 ? 'Hoy, puntos dobles' : 'Hoy, puntos por ' + D.reglas.mult_hoy, texto: 'En todas tus compras de hoy.' });
    if (y && y.avisar_caducan && !D.mensajes.some((m) => /caducan/.test(m.titulo))) mens.push({ titulo: 'Tus puntos caducan pronto', texto: 'Tienes hasta el ' + dia(y.caducan) + '. Compra antes y no los pierdes.' });
    if (y && y.deuda) mens.push({ titulo: 'Debes ' + pl(y.deuda), texto: 'Son de una devolución. Se restan de tu próxima compra.' });
    mens.push(...D.mensajes.slice(0, 2));
    let a;
    if (y) {
      const p = proximo(y), pc = Math.min(100, Math.round(y.puntos / p.meta * 100));
      a = `<section class="blq rojo saldo"><h1 class="hola">Hola, ${esc(y.nombre.split(' ')[0])}</h1><div class="n"><b>${num(y.puntos)}</b><span>${y.puntos === 1 ? 'punto' : 'puntos'}<br>${cent(y.valor_cent)}</span></div>
        <div class="barra" role="progressbar" aria-valuenow="${pc}" aria-valuemin="0" aria-valuemax="100" aria-label="Lo que falta para el próximo premio"><i style="width:${pc}%"></i></div><p class="falta">Te ${p.falta === 1 ? 'falta' : 'faltan'} ${pl(p.falta)} para ${esc(p.que)}</p>${empieza() ? `<p class="falta">${empieza()}</p>` : ''}</section>`;
    } else a = `<section class="blq rojo"><h1 class="lema">${esc(lema())}</h1><p>Crea tu tarjeta gratis en el móvil. ${empieza()}</p><button type="button" class="b oro" data-do="alta">Crear mi tarjeta</button><button type="button" class="b hueco" data-do="entrar">Ya tengo cuenta</button></section>`;
    const tel = (n.telefono || '').replace(/\D/g, ''), e = n.enlaces || {}, mapa = /^https:/.test(e.maps) ? e.maps : 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(n.nombre + ', ' + (n.direccion || '').replace('·', ','));
    const pedir = { glovo: 'Pedir en Glovo', ubereats: 'Pedir en Uber Eats', justeat: 'Pedir en Just Eat', web: 'Ver la web', whatsapp: 'Escribir por WhatsApp' };
    return a + mens.map((m) => `<div class="nota"><b>${esc(m.titulo)}</b>${esc(m.texto)}</div>`).join('')
      + (of.length ? `<div class="tit"><h2 class="h">Ofertas</h2>${of.length > 3 ? `<button type="button" data-go="ofertas">Ver las ${of.length}</button>` : ''}</div>${of.slice(0, 3).map((o, i) => oferta(o, i === 0)).join('')}` : '')
      + ((n.menu || []).some((m) => m.filas) ? `<button type="button" class="foto carta" data-go="carta"><b class="h">La carta</b><span>Mira todos los platos y precios</span>${T.fotoCarta ? foto(T.fotoCarta) : ''}</button>` : '')
      + `<section class="blq azul-f donde"><h2 class="h">Dónde estamos</h2><p>${esc(n.direccion || '').split(' · ').join('<br>')}</p>${n.horario ? `<p>${esc(n.horario)}</p>` : ''}<a class="b oro" href="${esc(mapa)}" target="_blank" rel="noopener">Cómo llegar</a>${tel ? `<a class="b hueco" href="tel:+34${tel}">Llamar al ${esc(n.telefono)}</a>` : ''}${Object.entries(e).filter(([k, u]) => pedir[k] && /^https:\/\//.test(u)).map(([k, u]) => `<a class="b hueco" href="${esc(u)}" target="_blank" rel="noopener">${pedir[k]}</a>`).join('')}</section>`;
  },
  premios() {
    const y = yo(), t = tramo(), ps = D.premios.filter(vigente), niveles = [...new Set(ps.map((p) => p.puntos))];
    let h = `<div class="tit"><h1 class="h">Premios</h1></div><section class="blq oro-f"><p class="anton" style="font-size:44px">${pl(t.paso)} = ${t.vale}</p><p style="margin-top:8px;font-weight:700">${y && y.canjeable_puntos ? `Puedes gastar ${cent(y.canjeable_cent)} ya. Dilo en caja al pagar.` : 'Te los descontamos en caja cuando quieras.'}</p></section>`;
    if (!ps.length) return h + '<p class="vacio">Pronto pondremos regalos aquí. Mientras, tus puntos valen dinero en caja.</p>';
    for (const n of niveles) {
      const llega = y && y.puntos >= n;
      h += `<h2 class="nivel ${llega || !y ? '' : 'no'}"><b>${num(n)}</b>puntos</h2>` + ps.filter((p) => p.puntos === n).map((p) => {
        const va = llega && !p.agotado;
        return `<button type="button" class="pr" ${va || !y ? `data-premio="${p.id}"` : 'disabled'}><span class="im">${p.foto_url ? foto(p.foto_url) : `<b>${num(p.puntos)}</b>`}</span><span class="tx"><strong>${esc(p.nombre)}</strong><small>${p.agotado ? 'Agotado' : !y ? 'Crea tu tarjeta para pedirlo' : llega ? 'Ya lo tienes' : `Te ${n - y.puntos === 1 ? 'falta' : 'faltan'} ${pl(n - y.puntos)}`}</small></span>${va ? '<span class="ir">Pedir</span>' : ''}</button>`;
      }).join('');
    }
    return h;
  },
  ofertas() { const of = D.ofertas.filter(vigente); return `<div class="tit"><h1 class="h">Ofertas</h1></div>` + (of.map((o, i) => oferta(o, i === 0)).join('') || '<p class="vacio">Ahora mismo no hay ofertas.</p>'); },
  carta() {
    const m = (D.negocio.menu || []).filter((s) => s.filas), limpio = (p) => esc(String(p).replace(/\s+€/, ' €'));
    const lin = (f) => `<div class="lin"><span>${esc(f.nombre)}${f.detalle || f.desc ? `<small>${esc(f.detalle || f.desc)}</small>` : ''}</span><b>${limpio((f.precios || [])[0] || '')}</b></div>`;
    return `<div class="tit"><h1 class="h">La carta</h1></div><div class="irs">${m.map((s, i) => `<button type="button" data-ir="c${i}">${esc(s.corto || s.seccion)}</button>`).join('')}</div>` + m.map((s, i) => {
      const c = s.columnas || [];
      return `<section class="cs" id="c${i}"><div class="tt"><div><h2>${esc(s.seccion)}</h2>${s.nota && s.nota.length < 30 ? `<p>${esc(s.nota)}</p>` : ''}</div>${s.foto ? foto(s.foto) : ''}</div>`
        + (c.length > 1 ? s.filas.map((f) => `<div class="tab" style="--n:${c.length}"><span>${esc(f.nombre)}</span>${c.map((x, j) => `<div>${f.precios[j] ? `${esc(x)}<b>${limpio(f.precios[j])}</b>` : ''}</div>`).join('')}</div>`).join('') : s.filas.map(lin).join(''))
        + (s.sueltos || []).map(lin).join('') + (s.nota && s.nota.length >= 30 ? `<p class="pie-c">${esc(s.nota)}</p>` : '') + '</section>';
    }).join('');
  },
  cuenta() {
    const y = yo(), t = tramo(), r = D.reglas;
    const como = `<section class="blq"><h2 class="h">Cómo funciona</h2><div class="regla"><b>${esc(t.euros.replace(' €', ''))}<small>€</small></b><p>de compra te ${t.puntos === 1 ? 'da' : 'dan'} ${pl(t.puntos)}</p></div><div class="regla"><b>${num(t.paso)}<small>puntos</small></b><p>son ${t.vale} menos en tu compra</p></div>${r.caducidad_meses ? `<div class="regla"><b>${r.caducidad_meses}<small>meses</small></b><p>sin comprar, y los puntos caducan</p></div>` : ''}</section>`;
    if (!y) return `<div class="tit"><h1 class="h">Mi cuenta</h1></div><section class="blq rojo"><p class="lema" style="font-size:36px">Tu tarjeta, en el móvil</p><p>Tardas menos de un minuto.</p><button type="button" class="b oro" data-do="alta">Crear mi tarjeta</button><button type="button" class="b hueco" data-do="entrar">Ya tengo cuenta</button></section>${como}`;
    const nombre = { compra: (m) => 'Compra de ' + eur(m.importe_cent), descuento: (m) => 'Descuento de ' + eur(m.descuento_cent), canje: (m) => 'Premio: ' + (m.detalle || '').split(' · ')[0], bono: (m) => m.detalle || 'Regalo', ajuste: (m) => m.detalle || 'Corrección', caducidad: () => 'Puntos caducados', devolucion: (m) => 'Devolución' + (m.importe_cent ? ' de ' + eur(-m.importe_cent) : '') };
    const mv = y.movimientos, usados = y.canjes.filter((k) => k.estado === 'entregado'), av = Avisos.puede();
    const fila = (d, a, b) => `<button type="button" class="fila" data-do="${d}"><span class="tx"><strong>${a}</strong><small>${b}</small></span>${ico('ir')}</button>`;
    return `<div class="tit"><h1 class="h">Mi cuenta</h1></div>
      <section class="blq suave" style="padding-bottom:12px"><h2 class="h" style="font-size:32px">Tus puntos</h2>${mv.slice(0, V.todos ? 100 : 5).map((m) => `<div class="fila"><span class="tx"><strong>${esc(nombre[m.tipo](m))}</strong><small>${dia(m.fecha)}</small></span><b class="${m.puntos < 0 ? 'menos' : ''}">${m.puntos > 0 ? '+' : ''}${num(m.puntos)}</b></div>`).join('') || '<p style="padding:16px 0">Aquí verás tus compras.</p>'}${mv.length > 5 && !V.todos ? '<button type="button" class="b azul" data-do="todos" style="margin:12px 0">Ver todo</button>' : ''}</section>
      ${usados.length ? `<section class="blq" style="padding-bottom:0"><h2 class="h" style="font-size:32px">Premios usados</h2>${usados.slice(0, 20).map((k) => `<div class="fila"><span class="tx"><strong>${esc(k.recompensa)}</strong><small>${dia(k.entregado || k.creado)}</small></span><b class="menos">−${num(k.puntos)}</b></div>`).join('')}</section>` : ''}
      <section class="blq" style="padding-top:14px;padding-bottom:0"><button type="button" class="fila" role="switch" aria-checked="${!!(y.acepta_ofertas && (Avisos.on || !av))}" data-do="avisos"><span class="tx"><strong>Avísame de las ofertas</strong><small>${av ? (Avisos.on && y.acepta_ofertas ? 'Te llegan al móvil' : 'Ahora no te llegan') : 'Las verás al abrir la app'}</small></span><span class="sw"><i></i></span></button>
      ${fila('datos', 'Mis datos', 'Nombre, cumpleaños y borrar la cuenta')}${fila('salir', 'Salir', 'Entrar con otra cuenta')}</section>${como}`;
  }
};

// ---------- pintar y moverse ----------
function pinta() {
  const y = yo(), p = $('.pts');
  p.hidden = !D; p.textContent = y ? pl(y.puntos) : 'Crear tarjeta'; p.dataset.do = y ? '' : 'alta'; p.dataset.go = y ? 'premios' : '';
  $('.aviso').hidden = !sinRed; $('.aviso').textContent = y ? 'Sin internet. Tu código funciona igual.' : 'Sin internet.';
  if (!D) { $('main').innerHTML = sinRed ? '<p class="vacio">Para abrir la app por primera vez hace falta internet.</p><div class="blq"><button type="button" class="b" data-do="otra">Probar otra vez</button></div>' : ''; return; }
  $('main').innerHTML = V[pantalla]();
  if (cod && cod.tipo === 'tarjeta' && y) $('.sal', cod.el).textContent = pl(y.puntos);
}
function go(s, arriba = true) {
  if (s === 'codigo') return codigo();
  pantalla = typeof V[s] === 'function' ? s : 'inicio';
  $$('.nav button').forEach((b) => b.dataset.go === pantalla ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  pinta(); if (arriba) scrollTo(0, 0); if (location.hash !== '#' + pantalla) history.replaceState(null, '', '#' + pantalla);
}

// ---------- hojas ----------
function hoja(t, html) {
  cierraHoja(); const h = document.createElement('div'); h.className = 'hoja';
  h.innerHTML = `<div role="dialog" aria-modal="true" aria-label="${esc(t)}"><div class="top"><h2>${esc(t)}</h2><button type="button" class="x" data-do="cierra" aria-label="Cerrar">${ico('x')}</button></div>${html}</div>`;
  h.addEventListener('click', (e) => { if (e.target === h) cierraHoja(); }); document.body.append(h); return h;
}
function cierraHoja() { $$('.hoja').forEach((h) => h.remove()); }
// envía un formulario: enseña el fallo dentro de la hoja, no en otro sitio
function envia(h, fn) {
  $('form', h).addEventListener('submit', async (e) => {
    e.preventDefault(); const b = $('[type=submit]', h), er = $('.er', h); if (b.disabled) return; b.disabled = true; er.textContent = '';
    try { const r = await fn(new FormData(e.target)); if (r && r.error) er.textContent = r.error; }
    catch (x) { er.textContent = navigator.onLine && !/fetch|network|load failed/i.test(x.message) ? x.message[0].toUpperCase() + x.message.slice(1) : 'No hay internet. Prueba otra vez.'; }
    b.disabled = false; if (er.textContent) er.scrollIntoView({ block: 'nearest' });
  });
}
const tel = (v) => String(v || '').replace(/[^\d+]/g, '');
async function dentro(t) { cierraHoja(); D = null; guarda(CLAVE, null); await carga(); go('inicio'); if (t) fiesta(t, 'Ya tienes tu tarjeta', yo() && yo().puntos ? 'Te regalamos ' + pl(yo().puntos) : ''); }

function alta() {
  const h = hoja('Crea tu tarjeta', `<form novalidate><label class="cm">Tu nombre<input name="n" autocomplete="given-name" maxlength="60"></label><label class="cm">Tu teléfono<input name="t" type="tel" inputmode="tel" autocomplete="tel-national" maxlength="16"></label>
    <label class="cm">Tu cumpleaños <small>si quieres</small><input name="c" type="date" max="${hoy()}"></label>
    ${T.plastico ? '<label class="cm">Número de tu tarjeta de plástico <small>si tienes una</small><input name="p" inputmode="numeric" autocomplete="off" maxlength="17"></label><button type="button" class="b azul" data-do="escanea" style="margin-top:10px">Escanear la tarjeta</button>' : ''}
    <label class="ck"><input type="checkbox" name="d"><span>Acepto que guardéis mis datos para llevar mis puntos</span></label><label class="ck"><input type="checkbox" name="o"><span>Quiero recibir ofertas</span></label>
    <p style="margin-top:14px;font-size:15px;color:var(--gris)">Guardamos tu nombre, tu teléfono y tus compras con la tarjeta. No se los damos a nadie. Puedes borrarlo todo desde Mi cuenta.</p>
    <p class="er" role="alert"></p><button type="submit" class="b">Crear mi tarjeta</button><button type="button" class="b liso" data-do="entrar">Ya tengo cuenta</button></form>`);
  envia(h, async (f) => {
    if (!f.get('n').trim()) return { error: 'Escribe tu nombre.' };
    if (tel(f.get('t')).replace(/^(\+34|0034)/, '').length !== 9) return { error: 'Escribe un teléfono de 9 cifras.' };
    if (!f.get('d')) return { error: 'Marca que aceptas guardar tus datos.' };
    if (!Api.ses) await Api.entrarAnonimo();
    const r = await Api.rpc('app_alta', { p_nombre: f.get('n'), p_telefono: tel(f.get('t')), p_acepta_datos: true, p_acepta_ofertas: !!f.get('o'), p_negocio: id, p_cumple: f.get('c') || null, p_tarjeta: f.get('p') || null });
    if (r.error) return r; await dentro('¡Hola!');
  });
}
function entrar() {
  const h = hoja('Entra en tu cuenta', `<form novalidate><label class="cm">Tu teléfono<input name="t" type="tel" inputmode="tel" autocomplete="tel-national" maxlength="16"></label><label class="cm">Últimos 4 números de tu tarjeta<input name="u" inputmode="numeric" autocomplete="off" maxlength="6"></label>
    <p style="margin-top:12px;color:var(--gris)">¿Móvil nuevo y no te los sabes? Pide un código en la tienda y escríbelo aquí.</p><p class="er" role="alert"></p><button type="submit" class="b">Entrar</button><button type="button" class="b liso" data-do="alta">Crear una tarjeta</button></form>`);
  envia(h, async (f) => {
    const u = f.get('u').replace(/\D/g, ''); if (!/^(\d{4}|\d{6})$/.test(u)) return { error: 'Escribe los 4 últimos números o el código de 6.' };
    if (!Api.ses) await Api.entrarAnonimo();
    const r = await Api.rpc('app_vincular', { p_telefono: tel(f.get('t')), p_ultimos4: u, p_negocio: id }); if (r.error) return r; await dentro();
  });
}
function datos() {
  const y = yo(), h = hoja('Mis datos', `<form novalidate><label class="cm">Tu nombre<input name="n" value="${esc(y.nombre)}" maxlength="60"></label>${y.cumple ? `<p class="cm">Cumpleaños: ${dia(y.cumple)}</p>` : `<label class="cm">Tu cumpleaños <small>solo se pone una vez</small><input name="c" type="date" max="${hoy()}"></label>`}
    <p class="cm">Teléfono: ${esc(y.telefono || '')}<br><small>Para cambiarlo, dilo en la tienda.</small></p><p class="er" role="alert"></p><button type="submit" class="b">Guardar</button><button type="button" class="b liso" data-do="borrar">Borrar mi cuenta</button></form>`);
  envia(h, async (f) => { const r = await Api.rpc('app_datos', { p_nombre: f.get('n'), p_cumple: f.get('c') || null }); if (r.error) return r; cierraHoja(); toast('Guardado'); carga(); });
}
function borrar() {
  const h = hoja('¿Borrar tu cuenta?', `<form><p style="font-size:18px;font-weight:600">Se borran tus datos y pierdes ${pl(yo().puntos)}. No se puede deshacer.</p><p class="er" role="alert"></p><button type="submit" class="b">Sí, borrar mi cuenta</button><button type="button" class="b gris" data-do="cierra">No, dejarla</button></form>`);
  envia(h, async () => { await Avisos.quita(); await Api.rpc('app_borrar_cuenta'); await fuera(); toast('Cuenta borrada'); });
}
function salir() {
  const y = yo(), h = hoja('¿Salir?', `<form><p style="font-size:18px;font-weight:600">No pierdes tus puntos. Para volver a entrar: tu teléfono y los números <b>${esc((y.tarjeta || '').slice(-4))}</b>.</p><p class="er" role="alert"></p><button type="submit" class="b">Salir</button><button type="button" class="b gris" data-do="cierra">Quedarme</button></form>`);
  envia(h, async () => { await Avisos.quita(); await Api.salir(); await fuera(); });
}
async function fuera() { Api.save(null); D = null; guarda(CLAVE, null); cierraHoja(); await carga(); go('inicio'); }

// ---------- código a pantalla completa ----------
let cod = null, luz = null, brillo = null;
async function pantallaViva(on) {
  const B = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.ScreenBrightness; // solo en la app instalada desde la tienda
  try {
    if (on) { if (B && brillo == null) { brillo = (await B.getBrightness()).brightness; await B.setBrightness({ brightness: 1 }); } if (navigator.wakeLock && !luz) luz = await navigator.wakeLock.request('screen'); if (!cod) return pantallaViva(false); }
    else { if (B && brillo != null) { const b = brillo; brillo = null; await B.setBrightness({ brightness: b }); } if (luz) { const l = luz; luz = null; await l.release(); } }
  } catch (e) {}
}
function abreCod(tipo, titulo, html, cada) {
  cierraCod(); const e = document.createElement('div'); e.className = 'cod'; e.setAttribute('role', 'dialog'); e.setAttribute('aria-modal', 'true'); e.setAttribute('aria-label', titulo);
  e.innerHTML = `<h2>${esc(titulo)}</h2><button type="button" class="x" data-do="cierraCod" aria-label="Cerrar">${ico('x')}</button>${html}`; document.body.append(e);
  const yoMismo = cod = { tipo, el: e }; pantallaViva(true);
  // mira cada 3 segundos si la caja ya ha pasado el código, sin pisarse
  (async () => { while (cod === yoMismo) { await new Promise((r) => setTimeout(r, 3000)); if (cod === yoMismo && !document.hidden) try { await cada(); } catch (x) {} } })();
  $('.x', e).focus({ preventScroll: true });
}
function cierraCod() { if (!cod) return; clearInterval(cod.reloj); cod.el.remove(); cod = null; pantallaViva(false); }
function codigo() {
  const y = yo(); if (!y) return alta(); if (!y.tarjeta) return toast('Tu tarjeta está bloqueada. Pregunta en la tienda.', true);
  abreCod('tarjeta', y.nombre, `<div class="q">${codigoQRSVG(y.tarjeta)}</div><div class="r">${codigoBarrasSVG(y.tarjeta).replace(/<text.*<\/text>/, '').replace(/viewBox="0 0 (\S+) \d+"/, 'viewBox="0 0 $1 62" preserveAspectRatio="none"')}</div><p class="num">${bonito(y.tarjeta)}</p><p class="txt">Enséñalo ${T.donde} para sumar y gastar</p><p class="sal">${pl(y.puntos)}</p>`,
    async () => { const s = await Api.rpc('app_saldo'), z = yo(); if (s && z && s.ultimo !== (z.movimientos[0] || { id: 0 }).id) await carga(); });
}
function premio(pid) {
  if (!yo()) return alta(); const p = D.premios.find((x) => x.id == pid), min = D.reglas.minutos_canje;
  const h = hoja(p.nombre, `<form><p style="font-size:18px;font-weight:600">Cuesta ${pl(p.puntos)}. Pídelo cuando ya estés ${T.sitio}: el código dura ${min} minutos.</p><p class="er" role="alert"></p><button type="submit" class="b">Pedir ahora</button></form>`);
  envia(h, async () => { const k = await Api.rpc('app_canjear', { p_recompensa: p.id }); cierraHoja(); canje(k); });
}
function canje(k) {
  const fin = Date.now() + k.segundos * 1000; // con el reloj del servidor: el del móvil puede ir mal
  abreCod('premio', k.recompensa, `<div class="q">${codigoQRSVG(k.codigo)}</div><p class="let">${esc(k.codigo)}</p><p class="txt">Enséñalo ${T.donde}. Vale una sola vez.</p><p class="reloj" role="timer"></p>`, async () => {
    const e = await Api.rpc('app_canje_estado', { p_codigo: k.codigo });
    if (e === 'entregado') { cierraCod(); await carga(); fiesta('¡Tuyo!', k.recompensa); }
    else if (e === 'caducado' || e === 'anulado') { cierraCod(); toast('El código ha caducado. No se te ha quitado ningún punto.', true); }
  });
  const pone = () => { const s = Math.max(0, Math.ceil((fin - Date.now()) / 1000)); if (!cod) return; $('.reloj', cod.el).textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); if (!s) { cierraCod(); toast('El código ha caducado. No se te ha quitado ningún punto.', true); } };
  cod.reloj = setInterval(pone, 1000); pone();
}
async function cupon(b) {
  if (!yo()) return alta(); const o = D.ofertas.find((x) => x.id == b.dataset.cupon);
  if (o.activado) return codigo();
  await seguro(async () => { o.activado = (await Api.rpc('app_cupon', { p_oferta: o.id })).activado; guarda(CLAVE, D); pinta(); toast('Activada. Enseña tu código en caja.'); }, b);
}

// ---------- avisos en el móvil ----------
const Avisos = {
  on: false,
  puede: () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!CFG.vapidPublic && !window.Capacitor,
  async mira() { if (this.puede()) try { const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); this.on = !!s && Notification.permission === 'granted'; if (pantalla === 'cuenta') pinta(); } catch (e) {} },
  async pon() {
    if (await Notification.requestPermission() !== 'granted') throw new Error('Has bloqueado los avisos. Actívalos en los ajustes del móvil.');
    const k = CFG.vapidPublic, s = atob((k + '='.repeat((4 - k.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')), reg = await navigator.serviceWorker.ready;
    const j = (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(s, (c) => c.charCodeAt(0)) })).toJSON();
    await Api.rpc('app_push_guardar', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth }); this.on = true;
  },
  async quita() { if (!this.puede() || !this.on) return; try { const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (s) { await Api.rpc('app_push_borrar', { p_endpoint: s.endpoint }).catch(() => {}); await s.unsubscribe(); } } catch (e) {} this.on = false; },
  cambia(b) {
    const quiere = b.getAttribute('aria-checked') !== 'true';
    return seguro(async () => { if (quiere && this.puede()) await this.pon(); if (!quiere) await this.quita(); await Api.rpc('app_preferencias', { p_acepta_ofertas: quiere }); yo().acepta_ofertas = quiere; guarda(CLAVE, D); pinta(); toast(quiere ? 'Te avisaremos' : 'Ya no te avisamos'); carga(); }, b);
  }
};

const HACE = { alta, entrar, datos, borrar, salir, cierra: cierraHoja, cierraCod, otra: carga, todos() { V.todos = true; pinta(); }, avisos: (b) => Avisos.cambia(b),
  escanea: () => Camara.abre((x) => { const n = String(x).replace(/\D/g, ''); if (!/^963\d{10}$/.test(n)) return false; $('.hoja [name=p]').value = bonito(n); return true; }) };
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-go],[data-do],[data-cupon],[data-premio],[data-ir]'); if (!b) return; const d = b.dataset;
  if (d.do) HACE[d.do](b); else if (d.go) go(d.go); else if (d.cupon) cupon(b); else if (d.premio) premio(d.premio);
  else if (d.ir) $('#' + d.ir).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { cierraHoja(); cierraCod(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden) { luz = null; pantallaViva(false); } else { if (cod) pantallaViva(true); carga(); } });
addEventListener('online', carga); addEventListener('offline', () => { sinRed = true; pinta(); });
addEventListener('hashchange', () => go(location.hash.slice(1)));

$('#app').innerHTML = `<header class="cab"><button type="button" data-go="inicio" aria-label="Ir al inicio"><img src="${T.logo}" alt="${esc(T.nombre)}" width="90" height="56"></button><button type="button" class="pts" hidden></button></header><div class="aviso" role="status" hidden></div><main></main>
  <nav class="nav" aria-label="Secciones">${[['inicio', 'Inicio'], ['premios', 'Premios'], ['codigo', 'Mi código'], ['ofertas', 'Ofertas'], ['cuenta', 'Mi cuenta']].map(([k, t]) => `<button type="button" data-go="${k}" class="${k === 'codigo' ? 'qr-b' : ''}">${ico(k)}${t}</button>`).join('')}</nav>`;
const h0 = location.hash.slice(1); go(h0 === 'codigo' ? 'inicio' : h0 || 'inicio'); if (h0 === 'codigo' && yo()) codigo();
carga().then(() => Avisos.mira());
// en la app instalada: el botón de volver cierra lo que esté abierto, y una foto nueva que no venga dentro se coge de la web
if (window.Capacitor) {
  const P = Capacitor.Plugins || {};
  if (P.App) P.App.addListener('backButton', () => { if (cod) cierraCod(); else if ($('.hoja')) cierraHoja(); else if (pantalla !== 'inicio') go('inicio'); else P.App.exitApp(); });
  document.addEventListener('error', (e) => { const i = e.target, u = i.tagName === 'IMG' && i.getAttribute('src'); if (u && /^img\//.test(u) && CFG.web) i.src = CFG.web + u; }, true);
}
if ('serviceWorker' in navigator && !window.Capacitor) navigator.serviceWorker.register('sw.js').catch(() => {});
}
