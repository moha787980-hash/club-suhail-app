// El súper por dentro: ofertas con su precio en grande, apartados, ideas para cocinar, lo que sueles llevar y tu lista de la compra.
// Los productos salen del catálogo que se lleva en Gestión. La lista se queda en el móvil: solo sale de él si el cliente la comparte.
{
const sinTilde = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// «3,99 €/kg» son 399 céntimos y «/kg». «2x9 €» o «Desde 9,99 €» no son un precio suelto: no se comparan con otro
const cents = (t) => { const m = /^\s*(\d+)(?:[,.](\d{1,2}))?\s*€\s*(.*)$/.exec(t || ''); return m ? [+m[1] * 100 + +(m[2] || '0').padEnd(2, '0'), m[3].trim()] : [0, '']; };
const sobre = (t, ve) => `<div class="sobre"><h2>${t}</h2>${ve ? `<button class="enlace" data-ve="${ve}">Ver todo</button>` : ''}</div>`;

// con voz, lo que ha pasado se lee; a la vista, da un salto el número de la lista
const di = (t) => { let e = $('#dice'); if (!e) { document.body.insertAdjacentHTML('beforeend', '<p id="dice" class="solo-voz" aria-live="polite"></p>'); e = $('#dice'); } e.textContent = ''; setTimeout(() => { e.textContent = t; }, 60); };
const bota = () => { if (!quieto()) $$('.lis').forEach((b) => b.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' })); };

// ---- la lista de la compra ----
const Lista = window.Lista = {
  K: 'clubSuhail.lista', L: lee('clubSuhail.lista') || [], esta(i) { return this.L.some((x) => x.i === i); },
  guarda() { pon(this.K, this.L.slice(0, 200)); Club.pinta(); }, quedan() { return this.L.filter((x) => !x.ok).length; },
  pon(x) { if (!x.t) return; this.quita(x.i); this.L.unshift(x); }, quita(i) { this.L = this.L.filter((x) => x.i !== i); }, // si ya estaba, sube y vuelve a hacer falta
  cambia(x, dilo) { const ya = this.esta(x.i), t = `${ya ? 'Quitado de' : 'Apuntado en'} tu lista`; if (ya) this.quita(x.i); else this.pon(x); this.guarda(); di(`${x.t}: ${t}`); if (dilo) toast(t); if (!ya) bota(); },
  texto() { return 'Lista de la compra\n' + this.L.filter((x) => !x.ok).map((x) => '- ' + x.t + (x.d ? ` (${x.d})` : '')).join('\n'); },
  // con lo que ya trae el móvil: su menú de compartir o, si no lo tiene, copiada para pegarla donde se quiera
  async comparte() {
    const t = this.texto(); if (navigator.share) try { return await navigator.share({ text: t }); } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(t); } catch (e) { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;top:0;opacity:0'; document.body.append(a); a.select(); const si = document.execCommand('copy'); a.remove(); if (!si) return toast('No se ha podido compartir', true); }
    toast('Lista copiada. Pégala donde quieras');
  },
};
addEventListener('storage', (e) => { if (e.key === Lista.K) { Lista.L = lee(Lista.K) || []; Club.pinta(); } }); // abierta en dos sitios a la vez (el navegador y la app instalada): es una sola lista
const deProd = (p) => ({ i: p.ref, t: p.nombre, d: p.detalle || '', f: p.foto || '' }), deOferta = (o) => ({ i: 'o' + o.id, t: o.titulo, d: o.cantidad || '', f: o.foto_url || '' });

const S = window.Super = {
  sobre, hab: [], q: '', ya: false, // lo que suele llevar, lo que está buscando y si ha tocado «Entrar»
  // el precio, como en los carteles: grande, con los céntimos arriba. Lo de antes y lo que baja, solo si se sabe
  pvp(o) {
    if (!o.precio_ahora) return ''; const antes = this.antes(o), m = /^(\D*?)\s*(\d+)(?:[,.](\d{1,2}))?\s*€(.*)$/.exec(o.precio_ahora), i = (t) => (t && t.trim() ? `<i>${esc(t.trim())}</i>` : '');
    return `<span class="pt${m ? '' : ' tx'}" role="img" aria-label="${esc(o.precio_ahora)}${antes ? `, antes ${esc(antes)}` : ''}">${antes ? `<s>${esc(antes)}</s>` : ''}${m ? `<span>${i(m[1])}<b>${m[2]}${m[3] ? `<sup>${m[3].padEnd(2, '0')}</sup>` : ''}<u>€</u></b>${i(m[4])}</span>` : `<b>${esc(o.precio_ahora)}</b>`}</span>`;
  },
  // lo que baja sale de los dos precios que se ven, si son de lo mismo. Hacia abajo: nunca promete más de lo que es
  baja(o) { const [a, x] = cents(o.precio_antes), [b, y] = cents(o.precio_ahora); return a && b && x === y ? Math.floor((a - b) * 100 / a) : null; },
  antes(o) { const n = this.baja(o); return n == null || n > 0 ? o.precio_antes || '' : ''; }, // si no era más caro, el de antes no sale
  sello(o) { const n = this.baja(o); return o.etiqueta || n > 0 ? `<em class="et">${o.etiqueta ? esc(o.etiqueta) : `−${n} %`}</em>` : ''; },
  oferta(o, grande) {
    const hasta = Club.plazo(o); return `<button class="of2${grande ? ' g' : ''}" data-oferta="${o.id}">${Club.imagen(o.foto_url)}${this.sello(o)}<span class="o-b"><span><b>${uni(o.titulo)}</b>${o.cantidad ? `<small>${uni(o.cantidad)}</small>` : ''}${o.solo_socios ? '<small class="so">Solo para socios</small>' : ''}${hasta ? `<small class="pz">${hasta}</small>` : ''}</span>${this.pvp(o)}</span></button>`;
  },
  // lo que hay que saber antes de ir a por ella
  letra(o) { const hasta = Club.plazo(o); return `${o.solo_socios ? `<p class="so mt">Solo para socios. ${Club.numero ? 'Enseña tu código al pagar.' : 'Hazte socio: es gratis.'}</p>` : ''}${o.condiciones ? `<p class="info mt">${uni(o.condiciones)}</p>` : ''}${hasta ? `<p class="pz mt">${hasta}</p>` : ''}`; },
  verOferta(o) {
    const nuevo = o.solo_socios && !Club.numero; modal(`<div class="ver">${Club.imagen(o.foto_url)}${this.sello(o)}<h3>${uni(o.titulo)}</h3>${o.cantidad ? `<p class="ca">${uni(o.cantidad)}</p>` : ''}${this.pvp(o)}${o.descripcion ? `<p class="mt">${uni(o.descripcion)}</p>` : ''}${this.letra(o)}${nuevo ? '<button class="cta" onclick="cerrarModal()" data-ve="entrar">Crear mi cuenta</button>' : ''}<button class="cta${nuevo ? ' dos' : ''}" data-l="oferta:${o.id}">${Lista.esta('o' + o.id) ? 'Quitar de mi lista' : 'Apuntar en mi lista'}</button><button class="cta dos" onclick="cerrarModal()">Cerrar</button></div>`);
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
  recomienda() { const h = this.hab.map((x) => x.ref), l = Carta.con('recomendado').filter((p) => !h.includes(p.ref)).slice(0, 12); return l.length > 1 ? sobre('Te recomendamos') + this.tira(l) : ''; },
  novedades() { const l = Carta.con('novedad').slice(0, 12); return l.length > 1 ? sobre('Novedades') + this.tira(l) : ''; },
  sueles() { const l = this.hab.filter((x) => x.foto).slice(0, 10); return l.length > 2 ? sobre('Lo que sueles llevar') + this.tira(l.map((x) => { const p = Carta.plato(x.ref); return p || { ref: x.ref, nombre: x.n, foto: x.foto, precio: null }; })) : ''; },

  // ---- pantallas ----
  sinCarta: () => `<p class="caja nada">${Club.sinRed ? 'Necesitas internet para verlo la primera vez.' : 'Cargando…'}</p>`,
  lis(t) { const n = Lista.quedan(); return `<button class="lis${t ? ' t' : ''}" data-ve="lista" aria-label="Mi lista de la compra${n ? `, ${plural(n, 'cosa', 'cosas')}` : ''}">${ico('lista')}${t ? '<span>Mi lista</span>' : ''}${n ? `<i>${n}</i>` : ''}</button>`; },
  cabeza(t, suLista) { return `<header class="arr2"><button class="volver" data-vuelve aria-label="Volver"></button><h1>${t}</h1>${suLista ? '' : this.lis()}</header>`; },
  raya(ref) { return `<div class="raya">${this.familias().map((s) => `<button data-l="fam:${esc(s.ref)}" aria-current="${s.ref === ref}">${uni(s.corto || s.nombre)}</button>`).join('')}</div>`; },
  ver(ref) {
    const p = Carta.plato(ref), of = p && (Club.D.ofertas || []).find((o) => !o.cupon && o.titulo === p.nombre); if (!p) return; const ya = Lista.esta(ref);
    modal(`<div class="ver"><span class="foto"><img src="${esc(p.foto || 'img/logo-super.webp')}" alt=""></span><h3>${uni(p.nombre)}</h3>${p.detalle ? `<p class="ca">${uni(p.detalle)}</p>` : ''}${of ? this.pvp(of) + this.letra(of) : p.precio != null ? `<p class="pvp"><b>${eur(p.precio)}</b>${p.antes ? `<s>${eur(p.antes)}</s>` : ''}</p>` : ''}${p.texto ? `<p class="mt">${esc(p.texto)}</p>` : ''}<button class="cta" data-l="pon:${esc(ref)}" onclick="cerrarModal()">${ya ? 'Quitar de mi lista' : 'Apuntar en mi lista'}</button><button class="cta dos" onclick="cerrarModal()">Cerrar</button></div>`);
  },
  // por como empieza cada palabra, sin acentos y en singular: primero, los que lo llevan en el nombre; luego, los de ese apartado
  resultados(q) {
    const plano = (t) => ' ' + sinTilde(t).replace(/[^a-z0-9]+/g, ' ').replace(/\bcous ?cous/g, 'cuscus').trim(), k = (plano(q).trim() || q).split(/\s+/).map((x) => ' ' + (x.length > 4 ? x.replace(/s$/, '') : x)), suyo = (p) => plano(`${p.nombre} ${p.detalle || ''}`), con = (f) => (Carta.D ? Carta.D.productos : []).filter((p) => { const t = f(p); return k.every((x) => t.includes(x)); });
    const l = [...new Set([...con(suyo), ...con((p) => suyo(p) + plano((Carta.seccion(p.seccion) || {}).nombre))])];
    const of = (Club.D.ofertas || []).filter((o) => { const t = plano(`${o.titulo} ${o.cantidad || ''}`); return !o.cupon && k.every((x) => t.includes(x)); }), son = l.filter((p) => !of.some((o) => o.titulo === p.nombre)); // lo que está en oferta, lo primero y con su precio
    return of.length + l.length ? (of.length ? `<div class="ofs">${of.map((o) => this.oferta(o)).join('')}</div>` : '') + (son.length ? this.rejilla(son.slice(0, 40)) : '') : `<p class="nada">No sale aquí, pero puede que lo tengamos. Pregúntanos por <a href="https://wa.me/${CLUB.whatsapp}?text=${encodeURIComponent('Hola, ¿tenéis ' + q + '?')}" target="_blank" rel="noopener">WhatsApp</a>.</p>`;
  },
  busca() { return this.q.length > 1 ? this.resultados(this.q) : `<div class="cats3">${this.familias().map((s) => this.cat(s)).join('')}</div>`; },
};

Object.assign(CLUB, {
  trae: async (C) => { await Promise.all([Carta.trae(), Api.ses ? Api.rpc('app_habituales').then((l) => { S.hab = l || []; pon('clubSuhail.sueles', S.hab); }, () => {}) : (S.hab = [], pon('clubSuhail.sueles'))]); return {}; }, // al salir no se queda en el móvil lo que compraba
  abre: { familias: (con, vuelve) => { if (!vuelve) S.q = ''; }, // al volver atrás, la búsqueda sigue donde estaba
    entrar: (con, vuelve) => { if (!vuelve) Club.alta = S.ya ? 'ya' : 'nueva'; S.ya = false; } }, // «Entrar» abre donde se entra y «Crear mi cuenta», donde se crea
  padres: { familia: 'inicio', familias: 'inicio', idea: 'inicio', lista: 'inicio' },
  pantallas: {
    familias() { return S.cabeza('Qué hay en la tienda') + (Carta.D ? `<label class="busca">${ico('busca')}<input id="bq" type="search" placeholder="Busca un producto" aria-label="Busca un producto" autocomplete="off" enterkeyhint="search" value="${esc(S.q)}"></label><div id="bqR">${S.busca()}</div>` : S.sinCarta()); },
    _familia(ref) { const s = Carta.D && Carta.seccion(ref); if (!s) return S.cabeza('Qué hay en la tienda') + (Carta.D ? '<p class="caja nada">Ese apartado ya no está.</p>' : S.sinCarta()); return S.cabeza(uni(s.nombre)) + S.raya(ref) + S.rejilla(S.de(s)); },
    _idea(ref) { const s = Carta.D && Carta.seccion(ref), l = s ? S.de(s) : []; if (!l.length) return S.cabeza('Ideas para cocinar') + (Carta.D ? '<p class="caja nada">Esa idea ya no está.</p>' : S.sinCarta()); const todo = l.every((p) => Lista.esta(p.ref)); return `<div class="ide-f"><img src="${esc(s.foto || '')}" alt=""><button class="volver" data-vuelve aria-label="Volver"></button>${S.lis()}</div><h1>${uni(s.nombre)}</h1><button class="cta${todo ? ' dos' : ''}" data-l="todo:${esc(ref)}">${todo ? 'Ver mi lista' : 'Apuntar todo en mi lista'}</button><div class="mt2">${S.rejilla(l)}</div>`; },
    lista() { // el precio de una oferta sale solo mientras dura
      const L = Lista.L, a = L.filter((x) => !x.ok), b = L.filter((x) => x.ok), vale = (x) => ((Club.D.ofertas || []).find((o) => 'o' + o.id === x.i) || {}).precio_ahora, fila = (x) => `<div class="li${x.ok ? ' ok' : ''}"><button class="li-m" data-l="marca:${esc(x.i)}" aria-pressed="${!!x.ok}"><i>${x.ok ? ico('ok') : ''}</i>${x.f ? `<img src="${esc(Carta.mini(x.f))}" alt="" loading="lazy">` : ''}<span><b>${uni(x.t)}</b>${x.d || vale(x) ? `<small>${uni([x.d, vale(x)].filter(Boolean).join(' · '))}</small>` : ''}</span></button><button class="li-x" data-l="quita:${esc(x.i)}" aria-label="Quitar ${esc(x.t)}">${ico('borra')}</button></div>`;
      return S.cabeza('Mi lista', true) + `<form class="apunta" id="fLista"><input id="lT" maxlength="60" placeholder="Apunta: pan, leche…" aria-label="Apuntar algo en la lista" autocomplete="off" enterkeyhint="done"><button aria-label="Apuntar">${ico('mas')}</button></form>`
        + (L.length ? `${a.length ? `<section class="caja">${a.map(fila).join('')}</section>` : '<p class="caja nada">Ya lo llevas todo.</p>'}${b.length ? `<h2 class="mes">Ya lo llevo</h2><section class="caja">${b.map(fila).join('')}</section>` : ''}${a.length ? '<button class="cta" data-l="comparte">Compartir la lista</button>' : ''}<button class="cta dos" data-l="vacia">Vaciar la lista</button>`
          : `<section class="nadal"><img src="img/puerta-super.webp" alt=""><h2>Tu lista está vacía</h2><p class="info">Escribe arriba lo que te hace falta, o toca + en los productos.</p><button class="cta" data-ve="familias">Ver qué hay en la tienda</button></section>`);
    },
  },
});
S.hab = Api.ses ? lee('clubSuhail.sueles') || [] : [];

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-l]'); if (!b) return; const [q, ...r] = b.dataset.l.split(':'), a = r.join(':'), suelto = () => { const i = document.activeElement; if (i && i.closest('#pantalla')) i.blur(); };
  if (q === 'ver') return S.ver(a); if (q === 'fam') { const x = $('.raya').scrollLeft; history.replaceState(history.state, '', '#familia-' + a); Club.en = 'familia-' + a; Club.pinta(); scrollTo(0, 0); const y = $('.raya'); if (y) { y.scrollLeft = x; const c = $('[aria-current=true]', y); if (c) c.scrollIntoView({ block: 'nearest', inline: 'center', behavior: quieto() ? 'auto' : 'smooth' }); } return; }
  suelto(); if (q === 'pon') { const p = Carta.plato(a) || S.hab.map((x) => ({ ref: x.ref, nombre: x.n, foto: x.foto })).find((x) => x.ref === a); if (p) Lista.cambia(deProd(p), b.closest('.ver')); return; }
  if (q === 'oferta') { const o = (Club.D.ofertas || []).find((x) => x.id === +a); if (o) Lista.cambia(deOferta(o), true); return cerrarModal(); }
  if (q === 'todo') { const l = S.de(Carta.seccion(a)); if (l.every((p) => Lista.esta(p.ref))) return Club.ve('lista'); [...l].reverse().forEach((p) => Lista.pon(deProd(p))); Lista.guarda(); di('Todo apuntado en tu lista'); return bota(); }
  if (q === 'marca') { const x = Lista.L.find((y) => y.i === a); if (x) x.ok = !x.ok; return Lista.guarda(); } if (q === 'quita') { Lista.quita(a); return Lista.guarda(); }
  if (q === 'comparte') return Lista.comparte();
  if (q === 'vacia') { const s = modal('<h3>¿Vaciar la lista?</h3><button class="cta" id="vSi">Vaciar</button><button class="cta dos" onclick="cerrarModal()">Dejarla</button>'); $('#vSi', s).onclick = () => { Lista.L = []; cerrarModal(); Lista.guarda(); scrollTo(0, 0); }; }
});
document.addEventListener('submit', (e) => { if (e.target.id !== 'fLista') return; e.preventDefault(); const i = $('#lT'), t = i.value.trim(); if (!t) return; Lista.pon({ i: 'x' + sinTilde(t), t }); i.value = ''; i.blur(); Lista.guarda(); $('#lT').focus(); });
document.addEventListener('input', (e) => { if (e.target.id !== 'bq') return; S.q = e.target.value.trim(); $('#bqR').innerHTML = S.busca(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'bq') e.target.blur(); }); // cierra el teclado y deja ver lo encontrado
Carta.abre('supermercado');
}
