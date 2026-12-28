// El súper por dentro: las ofertas con su precio en grande, tu última compra y tu lista.
// La lista se queda en el móvil: solo sale de él si el cliente la comparte.
{
const sinTilde = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// «3,99 €/kg» son 399 céntimos y «/kg». «2x9 €» o «Desde 9,99 €» no son un precio suelto: no se comparan con otro
const cents = (t) => { const m = /^\s*(\d+)(?:[,.](\d{1,2}))?\s*€\s*(.*)$/.exec(t || ''); return m ? [+m[1] * 100 + +(m[2] || '0').padEnd(2, '0'), m[3].trim()] : [0, '']; };
const sobre = (t, ve) => `<div class="sobre"><h2>${t}</h2>${ve ? `<button class="enlace" data-ve="${ve}">Ver todo</button>` : ''}</div>`;

// con voz, lo que ha pasado se lee; a la vista, da un salto el número de la lista
const di = (t) => { let e = $('#dice'); if (!e) { document.body.insertAdjacentHTML('beforeend', '<p id="dice" class="solo-voz" aria-live="polite"></p>'); e = $('#dice'); } e.textContent = ''; setTimeout(() => { e.textContent = t; }, 60); };
const bota = () => { if (!quieto()) $$('.lis').forEach((b) => b.animate && b.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' })); };

// ---- la lista de la compra ----
const Lista = window.Lista = {
  K: 'clubSuhail.lista', L: lee('clubSuhail.lista') || [], esta(i) { return this.L.some((x) => x.i === i); }, clave: (t) => 'x' + sinTilde(t).trim(),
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
const deOferta = (o) => ({ i: 'o' + o.id, t: o.titulo, d: o.cantidad || '', f: o.foto_url || '' });

const S = window.Super = {
  sobre, ya: false, // si ha tocado «Entrar»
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

  // ---- en el inicio, la última compra: el principio del ticket, para reconocerla de un vistazo. Los productos los manda la caja un poco después de cobrar ----
  compra() { return Club.yo && Club.yo.movimientos.find((x) => x.tipo === 'compra'); }, // la base los manda del último al primero
  ultima() {
    const m = this.compra(); if (!m) return this.pasos(!Club.yo);
    const u = Club.D.ult, d = u && u.id === m.id ? u.d : null, q = Club.queda(m, d), n = d ? d.l.length : 0, l = d ? d.l.slice(0, n > 4 ? 3 : 4) : [], mas = n - l.length, c = (x) => eur(x).slice(0, -2), art = d ? d.l.reduce((s, x) => s + (x.kg ? 1 : Math.max(1, Math.round(x.q))), 0) : m.articulos;
    return sobre('Tu última compra', 'tickets') + `<button class="caja uc" data-ve="tickets-${m.id}"><span class="a"><b>${new Date(m.fecha).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '')}</b><b>${eur(d ? d.total : m.importe_cent)}</b></span><span class="a"><small>${[art && plural(art, 'producto', 'productos'), q.dev].filter(Boolean).join(' · ')}</small>${q.puntos ? `<small class="g">+${plural(q.puntos, 'punto', 'puntos')}</small>` : ''}</span>${n ? `<span class="l">${l.map((x) => `<span>${uni(bonito(x.n))}</span><span>${c(x.i - (x.o || 0))}</span>`).join('')}${mas ? `<span class="m">y ${mas} más</span>` : ''}</span>` : ''}${q.ahorro ? `<span class="ah">Has ahorrado ${eur(q.ahorro)}</span>` : ''}</button>`;
  },
  // se guarda con lo demás, para que salga al abrir y sin internet. Si la caja aún no lo ha mandado, se pregunta otra vez cada poco, un rato
  pideUltima(n = 0) {
    const m = this.compra(), D = Club.D; if (!m || !Api.ses || (D.ult && D.ult.id === m.id) || (!n && this.espera === m.id)) return; this.espera = m.id;
    Api.rpc('app_ticket', { p_id: m.id }).then((t) => { if (t && t.detalle) { Club.D.ult = { id: m.id, d: t.detalle }; Club.T.set(m.id, t); Club.guarda(); Club.pinta(); } else if (n < 9) return setTimeout(() => this.pideUltima(n + 1), 12000); this.espera = 0; }, () => { this.espera = 0; });
  },
  // cómo va esto, en tres pasos y con los números de la tienda: a quien aún no tiene cuenta y a quien aún no ha comprado con ella
  pasos(sin) {
    const r = Club.D.reglas, d = Club.descuento(); if (!r) return '';
    const l = [sin && ['Crea tu cuenta', 'Con tu nombre y tu teléfono. Es gratis.'], ['Enseña tu código al pagar', Club.gana(true)], ['Paga menos', `Con ${plural(d.puntos, 'punto', 'puntos')}${Club.compraPara() ? `, que son ${Club.compraPara()} de compra,` : ''} tienes ${euros(d.cent(d.puntos))} de descuento.`], !sin && ['Mira tus tickets', 'Cada compra se queda en la app, con todo lo que llevaste.']].filter(Boolean);
    return `<section class="caja mt3"><div class="b"><h2>Cómo funciona</h2><ol class="pasos">${l.map(([t, x]) => `<li><b>${t}</b>${x}</li>`).join('')}</ol>${sin ? '<button class="cta" data-ve="entrar">Crear mi cuenta</button>' : ''}</div></section>`;
  },

  // ---- pantallas ----
  lis(t) { const n = Lista.quedan(); return `<button class="lis${t ? ' t' : ''}" data-ve="lista" aria-label="Mi lista de la compra${n ? `, ${plural(n, 'cosa', 'cosas')}` : ''}">${ico('lista')}${t ? '<span>Mi lista</span>' : ''}${n ? `<i>${n}</i>` : ''}</button>`; },
  // lo que suele llevar, para apuntarlo con un toque. Lo que ya está en la lista no se repite
  sueles() { const y = Club.yo, s = Club.D.sueles; return y && s && s.de === y.id ? s.l.filter((x) => !Lista.L.some((y) => [y.t, `${y.t} ${y.d || ''}`].some((t) => Lista.clave(t) === Lista.clave(x.n)))).slice(0, 8) : []; },
};

Object.assign(CLUB, {
  suyo: ['sueles', 'ult'], // se guardan con lo demás de su cuenta, y al cerrar la sesión se va con ello
  abre: { entrar: (con, vuelve) => { if (!vuelve) Club.alta = S.ya ? 'ya' : 'nueva'; S.ya = false; }, // «Entrar» abre donde se entra y «Crear mi cuenta», donde se crea
    lista: () => { const y = Club.yo; if (y && Api.ses) Api.rpc('app_habituales').then((l) => { Club.D.sueles = { de: y.id, l: (l || []).map((x) => ({ n: bonito(x.n) })) }; Club.guarda(); if (Club.en === 'lista') Club.pinta(); }, () => {}); } },
  padres: { lista: 'inicio' }, alPintar: { inicio: () => S.pideUltima(), tickets: () => S.pideUltima() },
  pantallas: {
    lista() { // el precio de una oferta sale solo mientras dura
      const L = Lista.L, a = L.filter((x) => !x.ok), b = L.filter((x) => x.ok), s = S.sueles(), hay = !!Club.yo && (Club.D.ofertas || []).some((o) => !o.cupon), vale = (x) => ((Club.D.ofertas || []).find((o) => 'o' + o.id === x.i) || {}).precio_ahora, fila = (x) => `<div class="li${x.ok ? ' ok' : ''}"><button class="li-m" data-l="marca:${esc(x.i)}" aria-pressed="${!!x.ok}"><i>${x.ok ? ico('ok') : ''}</i>${x.f ? `<img src="${esc(x.f)}" alt="" loading="lazy">` : ''}<span><b>${uni(x.t)}</b>${x.d || vale(x) ? `<small>${uni([x.d, vale(x)].filter(Boolean).join(' · '))}</small>` : ''}</span></button><button class="li-x" data-l="quita:${esc(x.i)}" aria-label="Quitar ${esc(x.t)}">${ico('borra')}</button></div>`;
      return `<header class="arr2"><button class="volver" data-vuelve aria-label="Volver"></button><h1>Mi lista</h1></header><form class="apunta" id="fLista"><input id="lT" maxlength="60" placeholder="Apunta: pan, leche…" aria-label="Apuntar algo en la lista" autocomplete="off" enterkeyhint="done"><button aria-label="Apuntar">${ico('mas')}</button></form>`
        + (L.length ? `${a.length ? `<section class="caja">${a.map(fila).join('')}</section>` : '<p class="caja nada">Ya lo llevas todo.</p>'}${b.length ? `<h2 class="mes">Ya lo llevo</h2><section class="caja">${b.map(fila).join('')}</section>` : ''}` : s.length ? '' : `<section class="nadal"><img src="img/puerta-super.webp" alt=""><h2>Tu lista está vacía</h2><p class="info">Escribe arriba lo que te hace falta${hay ? ' o apunta una oferta' : ''}.</p>${hay ? '<button class="cta" data-ve="ofertas">Ver las ofertas</button>' : ''}</section>`)
        + (s.length ? `<h2 class="mes">Lo que más compras</h2><div class="sue">${s.map((x) => `<button data-l="suele:${esc(x.n)}">${ico('mas')}<span>${uni(x.n)}</span></button>`).join('')}</div>` : '')
        + (L.length ? `${a.length ? '<button class="cta" data-l="comparte">Compartir la lista</button>' : ''}<button class="cta dos" data-l="vacia">Vaciar la lista</button>` : '');
    },
  },
});

// dos toques seguidos en el mismo sitio son uno: el segundo caía en lo que el primero acababa de mover, abrir o cerrar, y borraba otra cosa de la lista, la vaciaba sin que se viera la pregunta o cerraba la oferta
let toque = {}; document.addEventListener('click', (e) => { const m = e.target.closest('#mod'); if (e.detail && e.timeStamp - toque.t < 400 && Math.hypot(e.clientX - toque.x, e.clientY - toque.y) < 24 && (m || toque.m || e.target.closest('.li,.sue'))) return e.stopPropagation(); toque = { t: e.timeStamp, x: e.clientX, y: e.clientY, m }; }, true);
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-l]'); if (!b) return; const [q, ...r] = b.dataset.l.split(':'), a = r.join(':'), i = document.activeElement, n = $$(`[data-l^="${q}:"]`).indexOf(b); if (i && (e.detail ? i.closest('#pantalla') : i.id === 'lT')) i.blur();
  const sigue = () => { if (e.detail) return; const l = $$(`[data-l^="${q}:"]`), s = l[n] || l[n - 1]; if (s) s.focus({ preventScroll: true }); else enfoca('h1', $('#pantalla')); }; // quien usa el teclado o un lector de pantalla sigue por la lista: el que ha tocado ya no está ahí. Con el dedo no, que el iPhone dibujaría un recuadro
  if (q === 'oferta') { const o = (Club.D.ofertas || []).find((x) => x.id === +a); if (o) Lista.cambia(deOferta(o), true); return cerrarModal(); }
  if (q === 'suele') { Lista.cambia({ i: Lista.clave(a), t: a }); return sigue(); }
  if (q === 'marca' || q === 'quita') { const x = Lista.L.find((y) => y.i === a); if (!x) return Club.pinta(); if (q === 'marca') x.ok = !x.ok; else Lista.quita(a); Lista.guarda(); di(`${x.t}: ${q === 'quita' ? 'Quitado de tu lista' : x.ok ? 'Ya lo llevas' : 'Te hace falta'}`); return sigue(); }
  if (q === 'comparte') return Lista.comparte();
  if (q === 'vacia') { const s = modal('<h3>¿Vaciar la lista?</h3><button class="cta" id="vSi">Vaciar</button><button class="cta dos" onclick="cerrarModal()">Dejarla</button>'); $('#vSi', s).onclick = () => { Lista.L = []; cerrarModal(); Lista.guarda(); scrollTo(0, 0); di('Tu lista está vacía'); enfoca('h1', $('#pantalla')); }; }
});
document.addEventListener('submit', (e) => { if (e.target.id !== 'fLista') return; e.preventDefault(); const i = $('#lT'), t = i.value.trim(); if (!t) return; Lista.pon({ i: Lista.clave(t), t }); i.value = ''; i.blur(); Lista.guarda(); $('#lT').focus(); di(`${t}: Apuntado en tu lista`); });
}
