// El súper por dentro: ofertas con su precio en grande, apartados, ideas para cocinar, lo que sueles llevar y tu lista de la compra.
// Los productos salen del catálogo que se lleva en Gestión. La lista se queda en el móvil: no se manda a ningún sitio.
{
const MON = '<i class="mon" aria-hidden="true"></i>', sinTilde = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const cents = (t) => { const m = /(\d+)(?:[,.](\d{1,2}))?\s*€/.exec(t || ''); return m ? +m[1] * 100 + +(m[2] || '0').padEnd(2, '0') : 0; };
const sobre = (t, ve, q) => `<div class="sobre"><h2>${t}</h2>${ve ? `<button class="enlace" data-ve="${ve}">${q || 'Ver todo'}</button>` : ''}</div>`;

// con voz, lo que ha pasado se lee; a la vista, da un salto el número de la lista
const di = (t) => { let e = $('#dice'); if (!e) { document.body.insertAdjacentHTML('beforeend', '<p id="dice" class="solo-voz" aria-live="polite"></p>'); e = $('#dice'); } e.textContent = ''; setTimeout(() => { e.textContent = t; }, 60); };
const bota = () => { if (!quieto()) $$('.lis').forEach((b) => b.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' })); };

// ---- la lista de la compra ----
const Lista = window.Lista = {
  K: 'clubSuhail.lista', L: lee('clubSuhail.lista') || [], esta(i) { return this.L.some((x) => x.i === i); },
  guarda() { pon(this.K, this.L.slice(0, 200)); Club.pinta(); }, quedan() { return this.L.filter((x) => !x.ok).length; },
  pon(x) { if (!x.t) return; const a = this.L.find((y) => y.i === x.i); if (a) a.ok = false; else this.L.unshift(x); }, quita(i) { this.L = this.L.filter((x) => x.i !== i); },
  cambia(x) { const ya = this.esta(x.i); if (ya) this.quita(x.i); else this.pon(x); this.guarda(); di(`${x.t}: ${ya ? 'quitado de tu lista' : 'apuntado en tu lista'}`); if (!ya) bota(); },
  texto() { return 'Lista de la compra\n' + this.L.filter((x) => !x.ok).map((x) => '- ' + x.t + (x.d ? ` (${x.d})` : '')).join('\n'); },
};
const deProd = (p) => ({ i: p.ref, t: p.nombre, d: p.detalle || '', f: p.foto || '' }), deOferta = (o) => ({ i: 'o' + o.id, t: o.titulo, d: o.cantidad || '', f: o.foto_url || '', p: o.precio_ahora || '' });

const S = window.Super = {
  hab: [],
  // el precio, como en los carteles: grande, con los céntimos arriba. Lo de antes y lo que baja, solo si se sabe
  pvp(o) {
    const m = /^(\D*?)\s*(\d+)(?:[,.](\d{1,2}))?\s*€(.*)$/.exec(o.precio_ahora || ''); if (!m) return o.precio_ahora ? `<span class="pt tx"><b>${esc(o.precio_ahora)}</b></span>` : '';
    return `<span class="pt" aria-label="${esc(o.precio_ahora)}${o.precio_antes ? `, antes ${esc(o.precio_antes)}` : ''}">${o.precio_antes ? `<s>${esc(o.precio_antes)}</s>` : m[1] ? `<i>${esc(m[1])}</i>` : ''}<b>${m[2]}${m[3] ? `<sup>${m[3].padEnd(2, '0')}</sup>` : ''}<u>€</u></b>${m[4].trim() ? `<i>${esc(m[4].trim())}</i>` : ''}</span>`;
  },
  baja(o) { const a = cents(o.precio_antes), b = cents(o.precio_ahora); return a > b && b ? Math.round((1 - b / a) * 100) : 0; },
  sello(o) { const n = this.baja(o); return o.etiqueta || o.solo_socios ? `<em class="et">${esc(o.etiqueta || 'Con tu tarjeta')}</em>` : n ? `<em class="et">−${n} %</em>` : ''; },
  oferta(o, grande) {
    const foto = Club.imagen(o.foto_url); return `<button class="of2${grande ? ' g' : ''}" data-oferta="${o.id}">${foto}${this.sello(o)}<span class="o-b"><span><b>${uni(o.titulo)}</b>${o.cantidad ? `<small>${uni(o.cantidad)}</small>` : ''}${Club.plazo(o) ? `<small class="pz">${Club.plazo(o)}</small>` : ''}</span>${this.pvp(o)}</span></button>`;
  },
  prod(p) {
    const ya = Lista.esta(p.ref), rb = p.antes ? `<s>${eur(p.antes)}</s> ` : ''; return `<article class="pp"><button class="pp-v" data-l="ver:${esc(p.ref)}"><span class="foto"><img src="${esc(Carta.mini(p.foto || 'img/logo-super.webp'))}" alt="" loading="lazy"></span><b>${uni(p.nombre)}</b>${p.detalle ? `<small>${uni(p.detalle)}</small>` : ''}${p.precio != null ? `<span class="pp-p">${rb}${eur(p.precio)}</span>` : ''}</button><button class="pp-m${ya ? ' ya' : ''}" data-l="pon:${esc(p.ref)}" aria-pressed="${ya}" aria-label="${ya ? 'Quitar de' : 'Apuntar en'} mi lista: ${esc(p.nombre)}">${ico(ya ? 'ok' : 'mas')}</button></article>`;
  },
  rejilla(l) { return `<div class="pps">${l.map((p) => this.prod(p)).join('')}</div>`; },
  tira(l) { return `<div class="tira tp">${l.map((p) => this.prod(p)).join('')}</div>`; },
  de(s) { return s.tipo === 'conjunto' ? (s.refs || []).map((r) => Carta.plato(r)).filter(Boolean) : Carta.de(s.ref); },
  familias() { return Carta.familias().filter((s) => this.de(s).length); }, ideas() { return Carta.D ? Carta.D.secciones.filter((s) => s.tipo === 'conjunto' && this.de(s).length > 1) : []; },
  cat(s) { return `<button data-ve="familia-${esc(s.ref)}"><span><img src="${esc(s.foto || '')}" alt="" loading="lazy"></span>${uni(s.corto || s.nombre)}</button>`; },

  // ---- trozos del inicio ----
  apartados() { const l = this.familias(); return l.length ? sobre('Qué hay en la tienda', 'familias') + `<div class="cats2">${l.map((s) => this.cat(s)).join('')}</div>` : ''; },
  paraCocinar() { const l = this.ideas(); return l.length ? sobre('Ideas para cocinar') + `<div class="vitr ide">${l.map((s) => `<button data-ve="idea-${esc(s.ref)}"><img src="${esc(s.foto || '')}" alt="" loading="lazy"><b>${uni(s.nombre)}</b><small>${S.de(s).length} productos</small></button>`).join('')}</div>` : ''; },
  recomienda() { const l = Carta.con('recomendado').slice(0, 12); return l.length > 1 ? sobre('Te recomendamos') + this.tira(l) : ''; },
  novedades() { const l = Carta.con('novedad').slice(0, 12); return l.length > 1 ? sobre('Novedades') + this.tira(l) : ''; },
  sueles() { const l = this.hab.filter((x) => x.foto).slice(0, 10); return l.length > 2 ? sobre('Lo que sueles llevar') + this.tira(l.map((x) => { const p = Carta.plato(x.ref); return p || { ref: x.ref, nombre: x.n, foto: x.foto, precio: null }; })) : ''; },
  ultimo(C) {
    const m = C.yo && C.yo.movimientos.find((x) => x.tipo === 'compra'); if (!m) return ''; const f = new Date(m.fecha).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', timeZone: 'Europe/Madrid' }).replace(',', '');
    return sobre('Tu última compra', 'tickets', 'Mis tickets') + `<button class="caja ult" data-ve="tickets-${m.id}"><span class="t-i">${ico('tickets')}</span><span><b>${eur(m.importe_cent)}</b><small>${f}${m.articulos ? ` · ${plural(m.articulos, 'producto', 'productos')}` : ''}</small></span>${m.puntos ? `<i aria-label="${plural(m.puntos, 'punto', 'puntos')}">+${num(m.puntos)}${MON}</i>` : ''}</button>`;
  },

  // ---- pantallas ----
  sinCarta: () => `<p class="caja nada">${Club.sinRed ? 'Necesitas internet para verlo la primera vez.' : 'Cargando…'}</p>`,
  lis() { const n = Lista.quedan(); return `<button class="lis" data-ve="lista" aria-label="Mi lista de la compra${n ? `, ${plural(n, 'cosa', 'cosas')}` : ''}">${ico('lista')}${n ? `<i>${n}</i>` : ''}</button>`; },
  cabeza(t, suLista) { return `<header class="arr2"><button class="volver" data-vuelve aria-label="Volver"></button><h1>${t}</h1>${suLista ? '' : this.lis()}</header>`; },
  raya(ref) { return `<div class="raya">${this.familias().map((s) => `<button data-l="fam:${esc(s.ref)}" aria-current="${s.ref === ref}">${uni(s.corto || s.nombre)}</button>`).join('')}</div>`; },
  ver(ref) {
    const p = Carta.plato(ref), of = p && (Club.D.ofertas || []).find((o) => !o.cupon && o.titulo === p.nombre); if (!p) return; const ya = Lista.esta(ref);
    modal(`<div class="ver"><span class="foto"><img src="${esc(p.foto || 'img/logo-super.webp')}" alt=""></span><h3>${uni(p.nombre)}</h3>${p.detalle ? `<p class="ca">${uni(p.detalle)}</p>` : ''}${of ? this.pvp(of) : p.precio != null ? `<p class="pvp"><b>${eur(p.precio)}</b>${p.antes ? `<s>${eur(p.antes)}</s>` : ''}</p>` : ''}${p.texto ? `<p class="mt">${esc(p.texto)}</p>` : ''}<button class="cta" data-l="pon:${esc(ref)}" onclick="cerrarModal()">${ya ? 'Quitar de mi lista' : 'Apuntar en mi lista'}</button><button class="cta dos" onclick="cerrarModal()">Cerrar</button></div>`);
  },
  resultados(q) { const k = sinTilde(q).split(/\s+/).filter(Boolean), l = Carta.D ? Carta.D.productos.filter((p) => { const t = sinTilde(`${p.nombre} ${p.detalle || ''} ${(Carta.seccion(p.seccion) || {}).nombre || ''}`); return k.every((x) => t.includes(x)); }) : []; return l.length ? this.rejilla(l.slice(0, 40)) : `<p class="nada">No lo encontramos aquí. Pregúntanos por <a href="https://wa.me/${CLUB.whatsapp}?text=${encodeURIComponent('Hola, ¿tenéis ' + q + '?')}" target="_blank" rel="noopener">WhatsApp</a>.</p>`; },
};

Object.assign(CLUB, {
  trae: async (C) => { await Promise.all([Carta.trae(), Api.ses ? Api.rpc('app_habituales').then((l) => { S.hab = l || []; pon('clubSuhail.sueles', S.hab); }, () => {}) : (S.hab = [])]); return {}; },
  padres: { familia: 'inicio', familias: 'inicio', idea: 'inicio', lista: 'inicio' },
  pantallas: {
    familias() { return S.cabeza('Qué hay en la tienda') + (Carta.D ? `<label class="busca">${ico('busca')}<input id="bq" type="search" placeholder="Busca un producto" aria-label="Busca un producto" autocomplete="off" enterkeyhint="search"></label><div id="bqR"><div class="cats3">${S.familias().map((s) => S.cat(s)).join('')}</div></div>` : S.sinCarta()); },
    _familia(ref) { const s = Carta.D && Carta.seccion(ref); if (!s) return S.cabeza('Qué hay en la tienda') + (Carta.D ? '<p class="caja nada">Ese apartado ya no está.</p>' : S.sinCarta()); return S.cabeza(uni(s.nombre)) + S.raya(ref) + S.rejilla(S.de(s)); },
    _idea(ref) { const s = Carta.D && Carta.seccion(ref); if (!s) return S.cabeza('Ideas para cocinar') + S.sinCarta(); const l = S.de(s), todo = l.every((p) => Lista.esta(p.ref)); return `<div class="ide-f"><img src="${esc(s.foto || '')}" alt=""><button class="volver" data-vuelve aria-label="Volver"></button>${S.lis()}</div><h1>${uni(s.nombre)}</h1><button class="cta${todo ? ' dos' : ''}" data-l="todo:${esc(ref)}">${todo ? 'Está todo en tu lista' : 'Apuntar todo en mi lista'}</button><div class="mt2">${S.rejilla(l)}</div>`; },
    lista() {
      const L = Lista.L, a = L.filter((x) => !x.ok), b = L.filter((x) => x.ok), fila = (x) => `<div class="li${x.ok ? ' ok' : ''}"><button class="li-m" data-l="marca:${esc(x.i)}" aria-pressed="${!!x.ok}" aria-label="${x.ok ? 'Me falta' : 'Ya lo llevo'}: ${esc(x.t)}">${x.ok ? ico('ok') : ''}</button>${x.f ? `<img src="${esc(Carta.mini(x.f))}" alt="" loading="lazy">` : ''}<span><b>${uni(x.t)}</b>${x.d || x.p ? `<small>${uni([x.d, x.p].filter(Boolean).join(' · '))}</small>` : ''}</span><button class="li-x" data-l="quita:${esc(x.i)}" aria-label="Quitar ${esc(x.t)}">${ico('borra')}</button></div>`;
      return S.cabeza('Mi lista', true) + `<form class="apunta" id="fLista"><input id="lT" maxlength="60" placeholder="Apunta algo: pan, leche…" aria-label="Apuntar algo en la lista" autocomplete="off" enterkeyhint="done"><button aria-label="Apuntar">${ico('mas')}</button></form>`
        + (L.length ? `${a.length ? `<section class="caja">${a.map(fila).join('')}</section>` : '<p class="caja nada">Ya lo llevas todo.</p>'}${b.length ? `<h2 class="mes">Ya lo llevo</h2><section class="caja">${b.map(fila).join('')}</section>` : ''}${a.length ? `<a class="cta sec" href="https://wa.me/?text=${encodeURIComponent(Lista.texto())}" target="_blank" rel="noopener">Mandarla por WhatsApp</a>` : ''}<button class="cta dos" data-l="vacia">Vaciar la lista</button>`
          : `<section class="nadal"><img src="img/puerta-super.webp" alt=""><h2>Tu lista está vacía</h2><p class="info">Escribe arriba lo que te hace falta, o toca + en los productos.</p><button class="cta" data-ve="familias">Ver qué hay en la tienda</button></section>`);
    },
  },
});
S.hab = Api.ses ? lee('clubSuhail.sueles') || [] : [];

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-l]'); if (!b) return; const [q, ...r] = b.dataset.l.split(':'), a = r.join(':'), suelto = () => { const i = document.activeElement; if (i && i.closest('#pantalla')) i.blur(); };
  if (q === 'ver') return S.ver(a); if (q === 'fam') { const x = $('.raya').scrollLeft; history.replaceState(history.state, '', '#familia-' + a); Club.en = 'familia-' + a; Club.pinta(); scrollTo(0, 0); const y = $('.raya'); if (y) { y.scrollLeft = x; const c = $('[aria-current=true]', y); if (c) c.scrollIntoView({ block: 'nearest', inline: 'center', behavior: quieto() ? 'auto' : 'smooth' }); } return; }
  suelto(); if (q === 'pon') { const p = Carta.plato(a) || S.hab.map((x) => ({ ref: x.ref, nombre: x.n, foto: x.foto })).find((x) => x.ref === a); if (p) Lista.cambia(deProd(p)); const v = $('#bq'); if (v && v.value) { $('#bqR').innerHTML = S.resultados(v.value); } return; }
  if (q === 'oferta') { const o = (Club.D.ofertas || []).find((x) => x.id === +a); if (o) Lista.cambia(deOferta(o)); return cerrarModal(); }
  if (q === 'todo') { const l = S.de(Carta.seccion(a)); if (l.every((p) => Lista.esta(p.ref))) return Club.ve('lista'); [...l].reverse().forEach((p) => Lista.pon(deProd(p))); Lista.guarda(); di('Todo apuntado en tu lista'); return bota(); }
  if (q === 'marca') { const x = Lista.L.find((y) => y.i === a); if (x) x.ok = !x.ok; return Lista.guarda(); } if (q === 'quita') { Lista.quita(a); return Lista.guarda(); }
  if (q === 'vacia') { const s = modal('<h3>¿Vaciar la lista?</h3><button class="cta" id="vSi">Vaciar</button><button class="cta dos" onclick="cerrarModal()">Dejarla</button>'); $('#vSi', s).onclick = () => { Lista.L = []; cerrarModal(); Lista.guarda(); }; }
});
document.addEventListener('submit', (e) => { if (e.target.id !== 'fLista') return; e.preventDefault(); const i = $('#lT'), t = i.value.trim(); if (!t) return; Lista.pon({ i: 'x' + sinTilde(t), t }); i.value = ''; i.blur(); Lista.guarda(); $('#lT').focus(); });
document.addEventListener('input', (e) => { if (e.target.id !== 'bq') return; const v = e.target.value.trim(); $('#bqR').innerHTML = v.length > 1 ? S.resultados(v) : `<div class="cats3">${S.familias().map((s) => S.cat(s)).join('')}</div>`; });
Carta.abre('supermercado');
}
