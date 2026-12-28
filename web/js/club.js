/* Las páginas lo piden como «js/club.js?2», igual que js/api.js: el navegador guarda 10 minutos el de antes, y una página nueva con el código viejo no arranca. Si cambia lo que se dicen la página y este archivo, se sube el número.
   La app de puntos. La usan las dos (Kebab y Supermercado), cada una con su página, sus datos y su aspecto: no comparten nada del cliente.
   La página pone antes window.CLUB = { club, nombre, idioma de los textos… } y después llama a Club.empieza().
   Los puntos los calcula siempre el servidor. Aquí solo se enseñan, y se guarda lo último visto para que abra al momento y sin internet. */
const lee = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const pon = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const plural = (n, uno, varios) => `${num(n)}\u00a0${n === 1 ? uno : varios}`; // pegado, como el precio: «10» no se queda solo al final de una línea
const euros = (c) => (c % 100 ? eur(c) : `${c / 100}\u00a0€`);
const hoyES = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
const dia = (f) => { const [a, m, d] = String(f).slice(0, 10).split('-'); return `${d}/${m}/${a}`; };
const quieto = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
const ICO = {
  inicio: '<path d="M3.5 11.5 12 4l8.5 7.5V20h-6v-5.5h-5V20h-6z"/>', premios: '<path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7C9 7 7 5.5 8 4s3.5 0 4 3c.5-3 3-4.5 4-3s-1 3-4 3"/>',
  codigo: '<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM18 18h3v3h-3zM19 13v2M13 19v2"/>', ofertas: '<path d="M20 12l-8 8-9-9V3h8z"/><circle cx="7.5" cy="7.5" r="1.3"/>',
  tickets: '<path d="M5.5 3h13v18l-2.6-1.8L13.3 21 12 20.1 10.7 21l-2.6-1.8L5.5 21zM9 8.5h6M9 12.5h6"/>', cuenta: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.5-4.5 3.5-7 8-7s7.5 2.5 8 7"/>', carta: '<path d="M6 3v7a2.5 2.5 0 0 0 5 0V3M8.5 12.5V21M18 21v-7h-3V7c0-2.5 1.2-4 3-4z"/>',
  pedir: '<path d="M5.5 8h13l1.2 12.5H4.3zM8.5 8V6.5a3.5 3.5 0 0 1 7 0V8"/>', volver: '<path d="M15 5l-7 7 7 7" stroke-linecap="round"/>', mas: '<path d="M12 5v14M5 12h14" stroke-linecap="round"/>', menos: '<path d="M5 12h14" stroke-linecap="round"/>',
  sitio: '<path d="M12 21.5s7-6.2 7-11.8a7 7 0 0 0-14 0c0 5.6 7 11.8 7 11.8z"/><circle cx="12" cy="9.5" r="2.5"/>', ok: '<path d="M5 12.5l4.5 4.5L19 7.5" stroke-linecap="round"/>', borra: '<path d="M5 7h14M9.5 7V4.5h5V7M7 7l1 13.5h8L17 7" stroke-linecap="round"/>', va: '<path d="M9 5l7 7-7 7" stroke-linecap="round"/>',
  busca: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500" stroke-linecap="round"/>', lista: '<path d="M9.500 6.500H20M9.500 12H20M9.500 17.500H20M4 6.500l1 1 1.800-2M4 12l1 1 1.800-2M4 17.500l1 1 1.800-2" stroke-linecap="round"/>'
};
const separa = (n) => (String(n).length === 13 ? `${n[0]} ${n.slice(1, 7)} ${n.slice(7)}` : String(n)); // el número de la tarjeta, como va escrito en ella
const ico = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true">${ICO[k]}</svg>`;

// «1 L», «500 g» o «Goul-Ih» no se parten en dos líneas
const uni = (t) => esc(t).replace(/(\d) (?=(?:[€%]|(?:L|l|kg|g|ml|und\.|unidades|puntos?)(?![\wáéíóúñ])))/g, '$1\u00a0')
  .replace(/(^|\s)([^\s<>]{1,9}-[^\s<>]{1,9})(?=\s|$)/g, '$1<span class="nb">$2</span>');
// Las páginas legales son de cada tienda. En la app de Android o iPhone se abren en la web, que siempre tiene la última versión.
const legal = (p) => `${window.Capacitor ? 'https://clubsuhail.com/' : ''}${p}-${CLUB.club === 'kebab' ? 'kebab' : 'supermercado'}.html`;
const enlaza = (p, t) => `<a href="${legal(p)}" target="_blank" rel="noopener">${t}</a>`;
// Al volver a dibujar, el botón que tenía el foco es otro: se busca el nuevo por su id o por sus datos. Sin esto, quien usa el teclado o un lector de pantalla se queda sin sitio
const senas = (a) => { const s = !a || a === document.body ? '' : a.id ? '#' + a.id : a.tagName === 'H1' ? 'h1' : [...a.attributes].filter((x) => /^(data-|href)/.test(x.name)).map((x) => `[${x.name}="${CSS.escape(x.value)}"]`).join(''); return s && (a.closest('.nav') ? '.nav ' : a.closest('#pantalla') ? '#pantalla ' : '') + s; };
const enfoca = (s, e) => { const b = s && $(s, e); if (!b) return; if (b.tagName === 'H1') { b.tabIndex = -1; b.style.outline = 'none'; } b.focus({ preventScroll: true }); };
const redibuja = (e, html) => { const a = document.activeElement, s = a !== e && e.contains(a) ? senas(a) : ''; e.innerHTML = html; enfoca(s, e); };
const Club = {
  D: {}, T: new Map(), en: 'inicio', seg: 'puntos', visto: null, alta: 'nueva', plastico: '', instalar: null, sinRed: false, vistas: new Set(),
  get K() { return 'clubSuhail.datos.' + CLUB.club; },
  get yo() { return this.D.yo || null; },
  /* Kebab con el club aún apagado (los puntos los lleva solo HioPOS): la app guarda el número de la tarjeta en el móvil y enseña su QR. */
  get cerrado() { return CLUB.club === 'kebab' && !(this.D.negocio && this.D.negocio.suma_puntos); },
  /* Los puntos los lleva el kiosco, y la app da la tarjeta para el móvil: su número sale de una lista que el kiosco también tiene */
  get movil() { return this.cerrado && !!(this.D.negocio && this.D.negocio.tarjeta_movil); },
  /* La app manda el pedido y lo cobra una persona. Si no, en el Kebab se pide y se paga en el kiosco: no hay caja ni mostrador, y las dudas son para el personal */
  get manda() { const n = this.D.negocio; return !!n && ['llegar', 'antes'].includes(n.pedidos); },
  get kiosco() { return this.cerrado && !this.manda; },
  /* ¿Se puede tener cuenta? Con los puntos encendidos o, en el Kebab, para tener la tarjeta en el móvil o para mandar pedidos */
  get cuentas() { return !this.cerrado || this.movil || this.manda; },
  /* Con los puntos en el kiosco, la de su cuenta solo se enseña si el kiosco la conoce (yo.movil): quien ya la tiene la sigue viendo aunque las nuevas se den ya de otra manera */
  get numero() { const y = this.yo || {}; return (this.cerrado ? Tarjeta.numero || (y.movil && y.tarjeta) : y.tarjeta) || ''; },
  /* Con su teléfono y estas 4 cifras vuelve a entrar. Las de plástico del súper no valen para eso: a esas se les da un código en caja */
  get llave() { const t = (this.yo && this.yo.tarjeta) || ''; return /^(962[5-9]|963)/.test(t) ? t.slice(-4) : ''; },

  async empieza() {
    this.D = lee(this.K) || {};
    this.esqueleto();
    const h = location.hash.slice(1);
    this.ve(CLUB.portada && !this.yo && (!Api.ses || this.D.cuando) && /^(inicio|portada)?$/.test(h) ? 'portada' : h, true); // la app del súper, sin cuenta, empieza por la portada
    addEventListener('hashchange', () => { if (this.abierto) this.cierraCodigo(); this.ve(location.hash.slice(1), true); });
    addEventListener('online', () => this.trae()); addEventListener('offline', () => { this.sinRed = true; this.pinta(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { this.trae(); if (this.abierto) this.despierta(); } });
    // hasta Chrome 107 el teclado encoge la página: el menú de abajo se subía encima de él y tapaba lo que se escribe. Mientras se escribe, se quita
    let alto = 0, ancho = 0; const teclea = () => { if (innerWidth !== ancho) { ancho = innerWidth; alto = 0; } alto = Math.max(alto, innerHeight); const a = document.activeElement; document.body.classList.toggle('teclea', innerHeight < alto - 120 && /^(INPUT|TEXTAREA)$/.test(a && a.tagName) && a.type !== 'checkbox'); };
    teclea(); addEventListener('resize', teclea); addEventListener('focusout', () => setTimeout(teclea, 500)); // con la espera, el menú no vuelve debajo del dedo que está tocando la casilla
    const pone = (e) => { this.instalar = e; this.pinta(); Cartera.cambia(); }; addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); if (Cartera.android) pone(e); }); addEventListener('appinstalled', () => { Cartera.puso = true; pone(null); }); // en un ordenador no se ofrece: la tarjeta se lleva en el móvil
    document.addEventListener('click', (e) => this.toca(e));
    const A = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.App; // el botón de volver de Android
    if (A) A.addListener('backButton', () => { const m = $('#mod'), c = $('#cam'); if (m && m.classList.contains('on')) cerrarModal(); else if (c && !c.hidden) Camara.cierra(); else if (this.abierto) this.cierraCodigo(); else if (!/^(inicio|portada)$/.test(this.en)) this.vuelve(); else A.exitApp(); });
    this.trae();
    setInterval(() => { if (['inicio', 'tickets'].includes(this.en) && !this.abierto && !this.cerrado) this.pulso(); }, 6000); // en la portada del súper está la tarjeta y en Tickets se espera el de la compra: llegan solos
    setTimeout(() => this.guardaApp(), 1500);
  },

  // Deja en el móvil lo que ha cargado esta página, para la próxima vez y para cuando no haya internet
  guardaApp() {
    if (!('serviceWorker' in navigator) || window.Capacitor) return; // la app de Android ya lo lleva todo dentro
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then((r) => {
      const de = (u) => new URL(u, location.href).href, yo = location.pathname.split('/').pop() || './';
      const usado = performance.getEntriesByType('resource').map((x) => x.name).filter((x) => x.startsWith(location.origin) && !/\/(rest|auth|functions)\/v1\//.test(x));
      r.active.postMessage({ guarda: [...new Set([de(yo), ...usado, ...(CLUB.guarda || []).map(de)])] });
    }).catch(() => {});
  },

  // ---- datos ----
  async trae(callado) {
    if (this.trayendo) return callado ? this.luego || (this.luego = this.trayendo.then(() => { this.luego = null; return this.trae(true); })) : this.trayendo; // tras pedir o activar algo hay que leer otra vez. Las que esperan se juntan en una, para que una lectura vieja no pise a la nueva
    return this.trayendo = (async () => {
      if (!Api.ses) Api.load(); // se ha podido apuntar en otra pestaña (el QR del cartel abre una cada vez): sin mirarlo, esta guardaba encima que no hay cuenta, y la próxima vez salía la portada
      const quien = () => ((Api.ses || {}).user || {}).id, era = quien(), antes = this.yo, hay = !!Api.ses, neg = CLUB.club, suyo = CLUB.trae ? CLUB.trae(this).catch(() => ({})) : {}; // la carta y los pedidos
      try {
        const [yo, reglas, premios, ofertas, negocio, mensajes] = await Promise.all([
          hay ? Api.rpc('app_yo') : null, Api.sel('reglas', `negocio=eq.${neg}&select=*`), Api.sel('recompensas', `negocio=eq.${neg}&activa=eq.true&select=*&order=puntos.asc,orden.asc`),
          Api.rpc('app_ofertas'), Api.sel('negocios', neg === 'kebab' ? 'id=eq.kebab&select=*' : 'id=neq.kebab&estado=eq.activo&select=*&order=orden.asc'), hay ? Api.rpc('app_mensajes').catch(() => []) : []]);
        const hoy = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' }), n = negocio.find((x) => x.id === neg), sinPuntos = neg === 'kebab' && !(n && n.suma_puntos), pide = n && ['llegar', 'antes'].includes(n.pedidos); // sin puntos, de los cupones solo quedan los que se descuentan solos al pedir por la app
        const lo = await suyo, suya = quien() === era; // si mientras se leía ha cerrado la sesión, ha borrado la cuenta o ha entrado otra persona, lo que llega ya no es de este móvil y no se guarda
        this.D = { yo: suya ? yo || null : this.D.yo || null, reglas: reglas[0], negocio: n, otros: negocio.filter((x) => x.id !== neg), mensajes: (suya ? mensajes : this.D.mensajes) || [], cuando: Date.now(),
          premios: premios.filter((x) => (!x.desde || x.desde <= hoy) && (!x.hasta || x.hasta >= hoy)), ofertas: ofertas.filter((x) => (neg === 'kebab') === (x.negocio === 'kebab') && !(x.cupon && sinPuntos && !(x.dto_tipo && pide))), ...Object.fromEntries((CLUB.suyo || []).map((k) => [k, this.D[k]])), ...(suya ? lo : null) };
        this.sinRed = false; this.fallos = 0; this.guarda();
        if (antes && !hay && !this.yo && !$('#toast.on')) toast(`Vuelve a entrar ${this.cerrado ? 'en tu cuenta' : 'para ver tus puntos'}`, true); // la sesión se perdió antes, y es ahora cuando se quita su tarjeta: que sepa por qué
        if (this.yo && antes && antes.id === this.yo.id) this.compara(antes, this.yo);
        const k = this.yo && /^tickets-(\d+)$/.exec(this.en); if (k) this.pideTicket(+k[1]); // el que no llegó, por no haber internet o porque la caja aún no lo había mandado, se pide otra vez
      } catch (e) {
        this.sinRed = !!e.red;
        if (e.red) { clearTimeout(this.otra); this.otra = setTimeout(() => { if (!document.hidden) this.trae(true); }, Math.min(60000, 3000 * 2 ** Math.min(this.fallos = (this.fallos || 0) + 1, 6) / 2)); } // vuelve a probar sola: 3 s, 6 s, 12 s… hasta un minuto
        // la sesión se ha perdido: el código guardado se sigue viendo, pero hay que volver a entrar para ver los puntos
        if (!e.red && !Api.ses && this.yo) toast(`Vuelve a entrar ${this.cerrado ? 'en tu cuenta' : 'para ver tus puntos'}`, true);
      }
      this.trayendo = null; this.pinta();
    })();
  },
  guarda() { pon(this.K, this.D); },
  async pulso() { // mientras se enseña la tarjeta o el código: ¿ha cambiado algo?
    if (!this.yo || !Api.ses || document.hidden) return;
    try { const p = await Api.rpc('app_pulso'); if (!p) return;
      const v = this.visto || { mov: Math.max(0, ...this.yo.movimientos.map((m) => m.id)), listos: p.listos }; this.visto = p; // la primera vez se compara con lo que ya se ve: una compra pequeña no da puntos, pero sí ticket
      if (v.mov !== p.mov || v.listos !== p.listos || p.puntos !== this.yo.puntos) await this.trae(true);
      if (this.sinRed) { this.sinRed = false; this.pinta(); }
    } catch (e) { if (e.red && !this.sinRed) { this.sinRed = true; this.pinta(); } }
  },
  compara(a, b) {
    const ult = Math.max(0, ...a.movimientos.map((m) => m.id)), hay = b.movimientos.filter((m) => m.id > ult), gana = hay.filter((m) => ['compra', 'bono'].includes(m.tipo)).reduce((s, m) => s + m.puntos, 0);
    const dado = b.canjes.find((k) => k.estado === 'entregado' && a.canjes.some((x) => x.codigo === k.codigo && x.estado === 'pendiente'));
    const r = this.D.reglas, d = this.descuento(), vale = (p) => (d && p >= d.puntos ? d.cent(Math.floor(p / d.paso) * d.paso) : 0), usa = hay.find((m) => m.tipo === 'descuento');
    if (usa) { this.nota = ''; this.fiesta('', 'Descuento usado', `${euros(usa.descuento_cent)} menos. Ahora tienes ${plural(b.puntos, 'punto', 'puntos')}`); } // y el código deja de pedir que se usen
    else if (gana > 0) { const nuevo = this.D.premios.filter((x) => x.stock > 0 && x.puntos > a.puntos && x.puntos <= b.puntos).pop(); this.fiesta(`+${num(gana)}`, gana === 1 ? 'punto' : 'puntos', nuevo ? `Ya puedes pedir: ${nuevo.nombre}` : vale(b.puntos) > vale(a.puntos) ? `Ya puedes usar ${euros(vale(b.puntos))} de descuento` : `Ahora tienes ${num(b.puntos)}`, nuevo && nuevo.foto_url); }
    else if (dado) { this.cierraCodigo(); this.fiesta('', dado.oferta_id ? 'Cupón usado' : '¡Que lo disfrutes!', dado.recompensa.replace('Cupón: ', '')); }
    else if (r && !this.cerrado && hay.some((m) => m.tipo === 'compra' && m.importe_cent >= r.minimo_compra_cent)) this.fiesta('', 'Compra apuntada', `Con ${euros(Math.max(r.centimos_por_tramo - b.resto_cent, r.minimo_compra_cent))} más ganas ${plural(r.puntos_por_tramo, 'punto', 'puntos')}`); // no llega para un punto, pero no se pierde: se guarda para la siguiente
  },
  fiesta(n, t, abajo, foto) {
    const v = $('#fiesta'); if (v) v.remove();
    const e = document.createElement('div'); e.id = 'fiesta'; e.setAttribute('role', 'status');
    e.innerHTML = `<div class="c">${n ? `<b>${esc(n)}</b>` : ''}<span>${esc(t)}</span>${foto ? `<img src="${esc(foto)}" alt="">` : ''}<p>${esc(abajo)}</p></div>`;
    const fuera = () => { e.classList.add('va'); setTimeout(() => e.remove(), quieto() ? 0 : 240); }; e.onclick = fuera; document.body.append(e); setTimeout(fuera, 2400);
    if (navigator.vibrate) try { navigator.vibrate(60); } catch (x) {}
  },

  // ---- pantallas ----
  nav() { // la barra de abajo. Cada app puede poner la suya
    const b = (k, t, c) => `<button data-ve="${k}">${ico(c || k)}${t}</button>`, l = this.listos().length, cod = (t) => `<button class="cod" data-codigo><span>${ico('codigo')}</span>${t}${l ? `<i aria-label="${l} por usar">${l}</i>` : ''}</button>`;
    return CLUB.nav ? CLUB.nav(this, b, cod) : `${b('inicio', 'Inicio')}${CLUB.tickets ? b('tickets', 'Tickets') : ''}${b('premios', 'Premios')}${cod('Mi código')}${b('ofertas', CLUB.rotulo || 'Cupones')}${b('cuenta', 'Mi cuenta')}`;
  },
  esqueleto() {
    $('.app').insertAdjacentHTML('beforeend', '<main id="pantalla"></main><nav class="nav" aria-label="Menú"></nav>');
    document.body.insertAdjacentHTML('beforeend', '<section id="codigo" role="dialog" aria-modal="true" aria-label="Mi código" hidden></section>');
  },
  // Una pantalla con varios casos lleva el suyo detrás: #tickets-12, #plato-kebab-pollo. Así funciona el botón de volver del móvil
  pantalla(p) {
    const P = CLUB.pantallas || {}, i = p.indexOf('-'), a = p.slice(0, i), con = p.slice(i + 1); if (p in {} || '_' + a in {} || (p === 'tickets' && !CLUB.tickets)) return null;
    if (this.P[p] || (P[p] && p[0] !== '_')) return { f: this.P[p] || P[p] }; if (i < 1) return null;
    return a === 'tickets' && CLUB.tickets && /^\d+$/.test(con) ? { f: this.ticket, con } : P['_' + a] ? { f: P['_' + a], con } : null;
  },
  ve(p, desdeHash) {
    cerrarModal(); const antes = this.puesto, act = document.activeElement; if (act && $('#pantalla').contains(act)) act.blur(); // al cambiar de pantalla se cierra el teclado
    if (p === 'codigo') { this.en = 'inicio'; this.pinta(); return this.abreCodigo(); }
    if (p === 'tarjeta' && !(this.cerrado && this.pantalla(p))) p = 'inicio'; if (p === 'puntos' || p === 'perfil') p = 'cuenta'; // nombres de antes
    if (!this.pantalla(p)) p = 'inicio';
    const de = this.en, A = this.altos; if (de !== p) A[de] = scrollY; const t = /^tickets-(\d+)$/.exec(p); if (t && de !== p) this.pideTicket(+t[1]);
    const i = p.indexOf('-'), abre = CLUB.abre && CLUB.abre[i < 0 ? p : p.slice(0, i)]; if (abre && de !== p) abre(i < 0 ? '' : p.slice(i + 1), !!desdeHash);
    this.en = p; this.pinta(); if (de !== p && !quieto()) { const m = $('#pantalla'); m.classList.remove('entra'); void m.offsetWidth; m.classList.add('entra'); } if (de !== p && (antes || de === 'portada')) enfoca('h1', $('#pantalla')); /* quien usa un lector de pantalla oye dónde está */ scrollTo(0, desdeHash || de.startsWith(p + '-') ? A[p] || 0 : 0); // al volver, donde estaba
    if (Date.now() - (this.D.cuando || 0) > 10000) this.trae(true); else if (p === 'tickets') this.pulso(); // recién pagado, el ticket ya está
    Capas.tras(() => { const n = (history.state || {}).n || 0; if (location.hash !== '#' + this.en) history[desdeHash || Capas.marca() ? 'replaceState' : 'pushState']({ n: desdeHash ? n : n + 1 }, '', '#' + this.en); }); // si se viene de una ventana, la pantalla nueva ocupa su sitio en el historial
  },
  altos: {},
  // Atrás: si se llegó desde otra pantalla de la app, a esa. Si se abrió con un enlace, a la que le toca
  vuelve() { const a = this.en.split('-')[0]; if ((history.state || {}).n > 0) history.back(); else this.ve(a === this.en ? 'inicio' : (CLUB.padres || {})[a] || (this.pantalla(a) ? a : 'inicio')); },
  pinta() {
    if (Api.ses && ((this.en === 'portada' && !this.D.cuando) || (/^(portada|entrar)$/.test(this.en) && this.yo))) { this.en = 'inicio'; history.replaceState(history.state, '', '#inicio'); } // ya ha entrado
    if (this.D.negocio && this.cerrado && (this.en === 'premios' || (this.en === 'entrar' && !this.cuentas))) { this.en = this.en === 'premios' ? 'carta' : 'inicio'; history.replaceState(history.state, '', '#' + this.en); } // sin puntos no hay premios ni alta: un enlace viejo no debe llegar ahí
    const { f, con } = this.pantalla(this.en), act = document.activeElement;
    if (act && $('#pantalla').contains(act) && /INPUT|SELECT|TEXTAREA/.test(act.tagName) && act.type !== 'checkbox') return; // está escribiendo: no se le toca
    let html = (this.sinRed && this.en !== 'entrar' ? `<p class="sin">Sin internet.${this.numero ? ' Tu código funciona igual.' : ''}</p>` : '') + f.call(this, con);
    if (this.sinRed) html = html.replace(/Cargando[^<]*…/g, 'Necesitas internet para verlo la primera vez.'); // en ninguna pantalla se queda «Cargando…» para siempre
    if (html !== this.puesto) { // si no ha cambiado nada no se toca: las fotos no parpadean y las tiras se quedan donde estaban
      const escrito = $$('#fEntrar [id],.datos [id]').filter((i) => /INPUT|SELECT/.test(i.tagName)).map((i) => [i.id, i.type === 'checkbox', i.type === 'checkbox' ? i.checked : i.value]), err = $('#aE,#pE'), pega = err && err.textContent; // si se repinta el alta, no se pierde lo que ya ha puesto
      const tiras = () => $$('#pantalla .vitr,#pantalla .tira,#pantalla .hero,#pantalla .cats'), van = document.body.dataset.en === this.en ? tiras().map((t) => t.scrollLeft) : []; // si se repinta la misma pantalla (se va o vuelve internet, llega una compra), las tiras se quedan donde las dejó el dedo
      redibuja($('#pantalla'), this.puesto = html); tiras().forEach((t, i) => { if (van[i]) t.scrollLeft = van[i]; });
      const p = { ...this.puestos, ...Object.fromEntries(escrito.map((x) => [x[0], x])) }; for (const [id, marca, v] of Object.values(p)) { const i = $('#pantalla #' + id); if (i) i[marca ? 'checked' : 'value'] = v; } this.puestos = $('#fEntrar') ? p : null; // al salir del alta se olvida: la casilla de las condiciones la marca quien se apunta, no el de antes
      if (pega && $('#' + err.id)) $('#' + err.id).textContent = pega; // el error de una pantalla no se pasa a otra
      const m = CLUB.alPintar && CLUB.alPintar[this.en.split('-')[0]]; if (m) m(con);
    }
    const nav = this.nav(), raiz = this.en.split('-')[0]; if (nav !== this.navPuesta) redibuja($('.nav'), this.navPuesta = nav);
    let on = raiz; while (on && !$(`.nav [data-ve="${on}"]`)) on = (CLUB.padres || {})[on]; document.body.dataset.en = raiz;
    $$('.nav [data-ve]').forEach((b) => b.setAttribute('aria-current', b.dataset.ve === on ? 'page' : 'false'));
    if (CLUB.arriba) CLUB.arriba(this);
    if (this.en === 'cuenta') this.push.estado();
    if (this.en === 'ofertas' && this.yo && !this.sinRed) for (const o of this.D.ofertas || []) if (!this.vistas.has(o.id)) { this.vistas.add(o.id); Api.rpc('app_oferta_evento', { p_id: o.id, p_tipo: 'vista' }).catch(() => {}); } // para el resumen del encargado
    if (this.abierto) this.pintaCodigo();
  },
  // ---- tickets: lo que se llevó en cada compra, como en el papel. Lo manda la caja ----
  pideTicket(id) {
    const T = this.T, u = this.D.ult; if (u && u.id === id) T.set(id, { detalle: u.d }); // la última compra ya está en el móvil: se abre al momento y sin internet
    const t = T.get(id); if (t && t.detalle) return; if (t && t.mal) T.delete(id);
    Api.rpc('app_ticket', { p_id: id }).then((t) => T.set(id, t || {}), (e) => T.has(id) || T.set(id, { mal: e.red ? 'Necesitas internet para ver este ticket.' : 'No se ha podido abrir. Prueba otra vez.' })).then(() => { if (this.en === 'tickets-' + id) this.pinta(); });
  },
  ticket() {
    const id = +this.en.slice(8), y = this.yo, m = y && y.movimientos.find((x) => x.id === id && x.tipo === 'compra'), t = this.T.get(id), vuelve = `<button class="volver" data-vuelve>Tickets</button>${m ? `<h1 class="solo-voz">Ticket del ${new Date(m.fecha).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long' })}</h1>` : ''}`;
    if (!m) return `<h1>Tickets</h1>${y ? '<p class="caja nada">Ese ticket no está en tu cuenta.</p>' : CLUB.bienvenida(this)}`;
    if (!t || t.mal) return `${vuelve}<p class="caja nada">${t ? t.mal : 'Cargando…'}</p>`;
    const d = t.detalle, e = (c) => eur(c).slice(0, -2), n = this.D.negocio || {}, kg = (q) => q.toLocaleString('es-ES', { minimumFractionDigits: 3 });
    const l = (a, b, c) => `<p${c ? ` class="${c}"` : ''}><span>${a}</span><span>${b}</span></p>`, dev = y.movimientos.filter((x) => x.tipo === 'devolucion' && x.origen === id), q = this.queda(m, d);
    return `${vuelve}<article class="caja tk"><header><img src="${CLUB.logo}" alt="${esc(CLUB.nombre)}" width="99" height="62"><p>${esc(CLUB.titular)}${CLUB.nif ? '<br>NIF ' + esc(CLUB.nif) : ''}${n.direccion ? '<br>' + esc(n.direccion).replace(' · ', '<br>') : ''}</p><p><time>${new Date(m.fecha).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '')}</time>${d && d.n ? `<br>Ticket ${esc(d.n)}` : ''}</p></header>
      ${d ? `<ul>${d.l.map((x) => `<li><i>${x.kg ? '' : num(x.q)}</i><b>${uni(bonito(x.n))}</b><span>${e(x.i)}</span>${x.kg ? `<small>${kg(x.q)} kg x ${e(x.p)} €/kg</small>` : x.q > 1 ? `<small>${num(x.q)} x ${e(x.p)}</small>` : ''}${x.o ? `<small class="o">Oferta</small><small class="m">-${e(x.o)}</small>` : ''}</li>`).join('')}</ul>` : `<p class="solo">${Date.now() - new Date(m.fecha) < 9e5 ? 'De momento' : 'De esta compra'} solo tenemos el total.</p>`}
      <div class="t">${d && d.cupon ? l('Cupón', '-' + e(d.cupon)) : ''}${d && d.con_puntos ? l('Con tus puntos', '-' + e(d.con_puntos)) : ''}${l('Total', eur(d ? d.total : m.importe_cent), 'g')}${d ? (d.pago === 'tarjeta' ? l('Tarjeta', e(d.total)) : d.pago === 'efectivo' ? l('Efectivo', e(d.entrega || d.total)) + (d.cambio ? l('Cambio', e(d.cambio)) : '') : d.pago === 'pendiente' ? l('Pendiente de pago', e(d.total)) : '') : ''}${dev.map((x) => l(`Devuelto el ${dia(x.fecha)}`, '-' + e(-x.importe_cent))).join('')}</div>
      ${q.ahorro ? `<p class="ah">Has ahorrado ${eur(q.ahorro)}</p>` : ''}${d && d.iva ? `<table><tr><th>IVA</th><th>Base</th><th>Cuota</th></tr>${d.iva.map((v) => `<tr><td>${num(v.t)} %</td><td>${e(v.b)}</td><td>${e(v.c)}</td></tr>`).join('')}</table>` : ''}
      ${q.puntos ? `<p class="gana">${CLUB.pts ? '<i class="mon" aria-hidden="true"></i>' : ''}+${plural(q.puntos, 'punto', 'puntos')}</p>` : ''}${d && d.codigo ? `<footer>${codigoBarrasSVG(d.codigo)}<b>${esc(d.codigo)}</b><p>Para cambios y devoluciones, enséñalo en caja.</p></footer>` : ''}</article>`;
  },
  // Lo que queda de una compra tras sus devoluciones, y lo ahorrado en ella contando los puntos, como el papel de la caja y el total del año: que la tarjeta, Inicio, la lista y el ticket digan lo mismo
  queda(m, d) {
    const l = this.yo.movimientos.filter((x) => x.tipo === 'devolucion' && x.origen === m.id), c = l.reduce((s, x) => s - x.importe_cent, 0), nada = l.length && c >= m.importe_cent;
    return { dev: c ? `devuelto ${eur(c)}` : '', puntos: nada ? 0 : Math.max(0, l.reduce((s, x) => s + x.puntos, m.puntos)), ahorro: nada || !d ? 0 : Math.max(0, d.ahorro || d.cupon || 0) + (d.con_puntos || 0) };
  },
  // Los avisos de la tienda, dos semanas y con su fecha: el que dice «mañana cerramos» confunde al día siguiente. El de los puntos que caducan no sale aquí: ya lo dice la tarjeta, y solo mientras es verdad
  avisos() { return (this.D.mensajes || []).filter((m) => !m.cliente_id && Date.now() - new Date(m.creado) < 13e8).slice(0, 2); },
  // Los premios y cupones que se pueden enseñar en caja. No salen los que ya van en un pedido ni el premio para el que ya no quedan puntos: allí tampoco valdrían
  listos() { const t = this.D.cuando || 0, y = this.yo; return y && !this.cerrado ? y.canjes.filter((k) => k.estado === 'pendiente' && (k.segundos == null || t + k.segundos * 1000 > Date.now()) && !this.enPedido(k) && (!k.recompensa_id || k.cobrado || k.puntos <= y.puntos)) : []; },
  enPedido(k) { return (this.D.comandas || []).find((c) => c.vale === k.recompensa && ['recibido', 'preparando', 'listo'].includes(c.estado)); },
  pedida(id) { const k = this.yo && this.yo.canjes.find((z) => z.recompensa_id === id && z.estado === 'pendiente' && this.enPedido(z)); return k && this.enPedido(k); },
  verPedido: (c, clase) => `<button class="${clase}" data-ve="comanda-${c.id}">Va en tu pedido</button>`,
  descuento() { const r = this.D.reglas; return r ? { puntos: Math.max(1, Math.ceil(r.minimo_canje_puntos / r.paso_canje_puntos)) * r.paso_canje_puntos, paso: r.paso_canje_puntos, cent: (p) => Math.floor(p * Number(r.valor_punto_centimos)) } : null; },
  // cómo se ganan, con lo que el encargado tenga puesto en Gestión: la compra mínima siempre, y los días de puntos dobles o triples solo en «Cómo funciona», para que arriba la frase sea corta
  gana(dias) {
    const r = this.D.reglas, S = r.multiplicador_dias || {}, F = r.fechas_dobles || {}, hoy = hoyES(), mas = (n, t) => { const l = [...Object.keys(S).filter((d) => +S[d] === n).map((d) => 'los ' + ['domingos', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados'][d]), ...Object.keys(F).filter((f) => +F[f] === n && f >= hoy).sort().slice(0, 3).map((f) => 'el\u00a0' + dia(f).slice(0, 5))]; return l.length ? ` Puntos ${t} ${l.join(', ').replace(/, ([^,]*)$/, ' y $1')}.` : ''; };
    return `Ganas ${plural(r.puntos_por_tramo, 'punto', 'puntos')} por cada ${r.centimos_por_tramo === 100 ? 'euro' : euros(r.centimos_por_tramo)}${r.minimo_compra_cent ? `, en compras de ${euros(r.minimo_compra_cent)} o más` : ''}.${dias ? mas(2, 'dobles') + mas(3, 'triples') : ''}`;
  },
  masHoy() { const r = this.D.reglas || {}, h = hoyES(), n = Math.max(+(r.multiplicador_dias || {})[new Date(h).getUTCDay()] || 1, +(r.fechas_dobles || {})[h] || 1); return n > 1 ? `<p class="aviso">Hoy, puntos ${n > 2 ? 'triples' : 'dobles'}.</p>` : ''; },
  regla(dias) { const d = this.descuento(); return !d ? '' : `${this.gana(dias)} Con ${num(d.puntos)}\u00a0puntos tienes ${euros(d.cent(d.puntos))} de descuento.`; },
  // lo que hay que comprar para tener el primer descuento: 50 €. Si el encargado pone una compra mínima no se dice, porque ya no es verdad siempre
  compraPara() { const r = this.D.reglas, d = this.descuento(); return d && !r.minimo_compra_cent && d.puntos % r.puntos_por_tramo === 0 ? euros(Math.ceil(d.puntos / r.puntos_por_tramo) * r.centimos_por_tramo) : ''; },
  // la regla contada en euros, que es como la dice la tienda
  trato() { const d = this.descuento(), x = this.compraPara(); return x ? `Por cada ${x} de compra, ${euros(d.cent(d.puntos))} de descuento.` : this.regla(); },
  como() { const r = this.D.reglas; return `<section class="caja"><div class="b"><h2>Cómo funciona</h2><p class="mt">Enseña tu código al pagar. ${this.regla(true)}${CLUB.tope ? ` Se puede pagar con puntos ${CLUB.tope}.` : ''}</p>${r && r.caducidad_meses ? `<p class="mt info">${r.caducidad_por_punto ? `Cada punto caduca a los ${r.caducidad_meses} meses de ganarlo.` : `Los puntos caducan si pasas ${r.caducidad_meses} meses sin comprar.`}</p>` : ''}</div></section>`; },
  proximo() { // el siguiente premio que aún no alcanza; si no hay premios, el siguiente descuento
    const p = this.yo.puntos, x = (this.D.premios || []).find((y) => y.puntos > p && y.stock > 0); if (x) return { n: x.puntos, t: x.nombre, f: x.foto_url };
    const d = this.descuento(); if (!d) return null; const n = p < d.puntos ? d.puntos : (Math.floor(p / d.paso) + 1) * d.paso; return { n, t: `${euros(d.cent(n))} de descuento`, desde: p < d.puntos ? 0 : n - d.paso };
  },
  botonCupon(o) {
    if (!o.cupon) return ''; const k = this.yo && this.yo.canjes.find((x) => x.oferta_id === o.id && !['anulado', 'caducado'].includes(x.estado)), c = k && k.estado === 'pendiente' && this.enPedido(k); // el que caducó se puede volver a activar si el cupón sigue puesto
    return k && k.estado === 'entregado' ? '<button class="cta dos" disabled>Usado</button>' : c ? this.verPedido(c, 'cta sec') : k ? `<button class="cta sec" data-codigo="${esc(k.codigo)}"><svg viewBox="0 0 24 24" role="img" aria-label="Activado" class="ok"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>Ver código</button>` : this.yo && this.primera(o) ? `<button class="cta luego" disabled>Se activa con tu ${this.estreno}</button>` : `<button class="cta" data-activa="${o.id}">Activar</button>`;
  },
  // ¿Le falta comprar una vez para usarlo? La base solo lo perdona en los de clientes nuevos y en el que es para una persona
  get estreno() { return this.cerrado ? 'primer pedido' : 'primera compra'; }, // sin puntos, la app no se entera de lo que se compra en el mostrador: solo de sus pedidos
  primera(o) { return !['nuevos', 'cliente'].includes(o.segmento) && !(this.yo && this.yo.ha_comprado !== false); },
  // Lo que quita un cupón del pedido sale de su descuento, no del precio escrito a mano: si se cambia uno, el otro se queda viejo
  precio(o) {
    const v = o.dto_valor, t = o.dto_tipo === 'importe' ? '−' + euros(v) : o.dto_tipo === 'porcentaje' ? `−${v} %` : o.dto_tipo ? (v ? euros(v) : 'Gratis') : o.precio_ahora;
    return t ? `<p class="pvp"><b>${esc(t)}</b>${o.precio_antes && !o.dto_tipo ? `<s>${esc(o.precio_antes)}</s>` : ''}</p>` : '';
  },
  // De qué lo quita y desde cuánto: «Patatas fritas, en pedidos de 8 € o más»
  aQue(o) {
    if (!o.dto_tipo) return ''; const p = o.dto_producto && typeof Carta === 'object' && Carta.plato(o.dto_producto), n = p && !o.titulo.toLowerCase().includes(p.nombre.toLowerCase()) ? p.nombre : '', m = o.dto_minimo ? `en pedidos de ${euros(o.dto_minimo).replace(' ', '\u00a0')} o\u00a0más` : { importe: 'en tu pedido', porcentaje: 'en todo tu pedido' }[o.dto_tipo], s = [n, m].filter(Boolean).join(', ');
    return s && s[0].toUpperCase() + s.slice(1);
  },
  plazo(o) { if (!o.hasta) return ''; const d = Math.round((new Date(o.hasta) - new Date(new Date().toLocaleDateString('sv-SE'))) / 864e5); return d < 0 ? 'Ya ha terminado' : !d ? 'Último día' : d === 1 ? 'Hasta mañana' : d <= 7 ? `Quedan ${d} días` : `Hasta el ${dia(o.hasta)}`; },
  // la foto manda: al tocarla se abre en grande con sus condiciones
  etiqueta: (o) => (o.etiqueta || o.solo_socios ? `<span class="et">${esc(o.etiqueta || 'Con tu código')}</span>` : ''),
  oferta(o) { return `<article class="caja of${o.cupon ? ' cu' : ''}"><button class="abre" data-oferta="${o.id}">${this.imagen(o.foto_url)}${this.etiqueta(o)}<span class="b"><b class="h">${uni(o.titulo)}</b>${o.cantidad ? `<small class="ca">${uni(o.cantidad)}</small>` : ''}${this.precio(o).replace(/<(\/?)p/g, '<$1span')}${this.aQue(o) ? `<small>${uni(this.aQue(o))}</small>` : ''}${this.plazo(o) ? `<small>${this.plazo(o)}</small>` : ''}</span></button>${this.botonCupon(o)}</article>`; },
  verOferta(id) {
    const o = (this.D.ofertas || []).find((x) => x.id === id); if (!o) return;
    modal(`<div class="ver">${this.imagen(o.foto_url)}${this.etiqueta(o)}<h3>${uni(o.titulo)}</h3>${o.cantidad ? `<p class="ca">${uni(o.cantidad)}</p>` : ''}${this.precio(o)}${this.aQue(o) ? `<p class="mt">${esc(this.aQue(o))}.</p>` : ''}${o.solo_socios && !this.cerrado ? '<p class="info mt">Enseña tu código al pagar.</p>' : ''}${o.descripcion ? `<p class="mt">${esc(o.descripcion)}</p>` : ''}${o.condiciones ? `<p class="info mt">${esc(o.condiciones)}</p>` : ''}${o.hasta ? `<p class="info mt">Hasta el ${dia(o.hasta)}.</p>` : ''}${this.botonCupon(o)}${o.cupon ? this.requisitos([[this.cerrado ? 'Tener cuenta' : 'Ser socio', this.yo], ...(['nuevos', 'cliente'].includes(o.segmento) ? [] : [[`Tu ${this.estreno}`, !this.primera(o)]]), ['Una vez por persona', this.yo]]) : ''}<button class="cta dos" onclick="cerrarModal()">Cerrar</button></div>`);
  },
  // Lo que hace falta, con su marca verde si ya se cumple
  requisitos(l) { return `<ul class="req">${l.map(([t, si]) => `<li class="${si ? 'si' : ''}">${t}<svg viewBox="0 0 24 24" role="img" aria-label="${si ? 'Cumplido' : 'Pendiente'}"><circle cx="12" cy="12" r="11"/>${si ? '<path d="M7 12.5l3.4 3.4L17 9"/>' : ''}</svg></li>`).join('')}</ul>`; },
  verPremio(id) {
    const x = (this.D.premios || []).find((z) => z.id === id), y = this.yo; if (!x) return; const p = y ? y.puntos : 0, k = this.listos().find((z) => z.recompensa_id === id), c = this.pedida(id), falta = x.puntos - p;
    modal(`<div class="ver">${this.imagen(x.foto_url)}<h3>${uni(x.nombre)}</h3><p class="cu2">${CLUB.pts ? '<i class="mon" aria-hidden="true"></i> ' : ''}<b>${num(x.puntos)}</b> puntos</p>${x.hasta ? `<p class="info mt">Hasta el ${dia(x.hasta)}.</p>` : ''}
      ${c ? this.verPedido(c, 'cta sec') : k ? `<button class="cta sec" onclick="cerrarModal()" data-codigo="${esc(k.codigo)}">Ver código</button>` : !y ? `<button class="cta" data-ve="entrar">${CLUB.unete || 'Hazte socio gratis'}</button>` : x.stock <= 0 ? '<button class="cta" disabled>Agotado</button>' : falta > 0 ? `<button class="cta" disabled>Te ${falta === 1 ? 'falta' : 'faltan'} ${plural(falta, 'punto', 'puntos')}</button>` : `<button class="cta" data-pide="${x.id}">Pedir</button>`}
      ${this.requisitos([['Ser socio', y], [`Tener ${plural(x.puntos, 'punto', 'puntos')}`, y && falta <= 0]])}<button class="cta dos" onclick="cerrarModal()">Cerrar</button></div>`);
  },
  // Los premios por puntos, con el descuento del club el primero de su nivel
  niveles() {
    const d = this.descuento(), L = {}; for (const x of this.D.premios || []) (L[x.puntos] = L[x.puntos] || []).push(x);
    if (d) (L[d.puntos] = L[d.puntos] || []).unshift({ dto: true, nombre: `${euros(d.cent(d.puntos))} de descuento`, puntos: d.puntos, stock: 1, corto: euros(d.cent(d.puntos)) });
    return L;
  },
  ficha(x) {
    const y = this.yo, p = y ? y.puntos : 0, k = this.listos().find((z) => z.recompensa_id === x.id && !x.dto), c = !x.dto && this.pedida(x.id), ok = y && p >= x.puntos && x.stock > 0;
    const va = y && !ok && !k && !c && x.stock > 0 ? `<span class="poco" aria-hidden="true"><i style="width:${Math.max(4, Math.min(100, (p / x.puntos) * 100))}%"></i></span>` : '';
    return `<article class="caja pr${ok || k || c || !y ? '' : ' no'}">${x.dto ? `<span class="foto eu"><b>${x.corto}</b><i>menos en tu compra</i></span>` : `<button class="vf" data-premio="${x.id}" aria-label="Ver ${esc(x.nombre)}">${this.imagen(x.foto_url)}</button>`}<div class="b"><p class="nm">${uni(x.nombre)}</p>${x.hasta ? `<small>${this.plazo(x)}</small>` : ''}${CLUB.pts && y ? `<p class="pts"><i class="mon" aria-hidden="true"></i> ${num(x.puntos)}\u00a0puntos</p>` : ''}${c ? this.verPedido(c, 'boton sec') : k ? `<button class="boton sec" data-codigo="${esc(k.codigo)}">Ver código</button>` : x.stock <= 0 ? '<p class="falta">Agotado</p>' : !y ? `<p class="falta">${plural(x.puntos, 'punto', 'puntos')}</p>` : ok ? (x.dto ? `<button class="boton" data-dto="${x.puntos}">Usar</button>` : `<button class="boton" data-pide="${x.id}">Pedir</button>`) : `<p class="falta">Te ${x.puntos - p === 1 ? 'falta' : 'faltan'} ${plural(x.puntos - p, 'punto', 'puntos')}</p>${va}`}</div></article>`;
  },
  // Foto de producto (se ve entera) o foto de ambiente (llena el hueco: «-ll»). Si el producto viene cortado por abajo («-ap»), se apoya en el borde. Sin foto, el logo.
  imagen(u) { return u ? `<span class="foto${/tacos|\/fotos\/(?!caja\/)|-ll\./.test(u) ? ' llena' : /-ap\./.test(u) ? ' apoya' : ''}"><img src="${esc(u)}" alt="" loading="lazy"></span>` : `<span class="foto logo"><img src="${CLUB.club === 'kebab' ? 'img/logo-kebab.webp' : 'img/logo-super.svg'}" alt="" loading="lazy"></span>`; },

  // «inicio» y «ofertas» las pone cada página
  P: {
    premios() {
      const d = this.descuento(), L = this.niveles(), ficha = (x) => this.ficha(x);
      return `<h1>Premios</h1>${this.yo ? '' : '<button class="cta" style="margin-bottom:16px" data-ve="entrar">Hazte socio gratis</button>'}`
        + Object.keys(L).map(Number).sort((a, b) => a - b).map((n) => `<div class="nivel"><b>${num(n)}</b><span>puntos</span></div><div class="rej${L[n].length === 1 ? ' una' : ''}">${L[n].map(ficha).join('')}</div>`).join('') + (d ? '' : '<p class="caja nada">Cargando…</p>');
    },
    tickets() {
      const y = this.yo; if (!y) return `<h1>Tickets</h1>${CLUB.bienvenida(this)}`;
      const L = y.movimientos.filter((m) => m.tipo === 'compra'), M = new Map(), hora = (f, o) => new Date(f).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', ...o });
      for (const m of L) { const k = hora(m.fecha, { month: 'long', year: 'numeric' }).replace(' de ', ' '); M.set(k, [...(M.get(k) || []), m]); }
      const fila = (m) => { const q = this.queda(m); return `<button class="fila va" data-ve="tickets-${m.id}"><div><b>${hora(m.fecha, { weekday: 'long', day: 'numeric' }).replace(',', '')}</b><small>${[hora(m.fecha, { hour: '2-digit', minute: '2-digit' }), m.articulos ? plural(m.articulos, 'producto', 'productos') : '', q.dev].filter(Boolean).join(' · ')}</small></div><span class="v">${eur(m.importe_cent)}${q.puntos ? `<small>+${plural(q.puntos, 'punto', 'puntos')}</small>` : ''}</span></button>`; };
      return `<h1>Tickets</h1>${y.ahorro_cent > 0 ? `<p class="aho"><b>${eur(y.ahorro_cent)}</b><span>has ahorrado este año<small>Con ofertas, cupones y puntos</small></span></p>` : ''}${L.length ? [...M].map(([k, l]) => `<h2 class="mes">${k}</h2><section class="caja">${l.map(fila).join('')}</section>`).join('') : `<section class="nadal"><img src="${CLUB.pronto}" alt=""><h2>Aún no tienes tickets</h2><p class="info">Enseña tu código al pagar y cada compra saldrá aquí.</p><button class="cta" data-codigo>Ver mi código</button></section>`}`;
    },
    cuenta() {
      const y = this.yo, donde = CLUB.donde ? CLUB.donde(this) : '';
      const suyo = CLUB.miCuenta ? CLUB.miCuenta(this) : '', legales = `<section class="caja">${[['condiciones', CLUB.condiciones || 'Condiciones del club'], ['privacidad', 'Privacidad'], ['ayuda', 'Ayuda'], ...(y ? [] : [['borrar-cuenta', this.cerrado ? 'Borrar mis datos' : 'Cómo borrar mi cuenta']])].map(([p, t]) => `<a class="fila" href="${legal(p)}" target="_blank" rel="noopener"><b>${t}</b></a>`).join('')}</section>`;
      const inst = this.numero ? '' : Cartera.suelto('sec'); // con tarjeta ya va debajo de su número
      if (this.cerrado && !y) return `<h1>Mi cuenta</h1>${suyo}${this.numero || !CLUB.hazte ? '' : CLUB.hazte(this)}${Tarjeta.cuenta()}${inst}${donde}${legales}`;
      if (!y) return `<h1>Mi cuenta</h1>${CLUB.bienvenida(this)}${suyo}${inst}${donde}${legales}`;
      // qué pasó en cada línea; debajo, cuánto fue o por qué, y la fecha
      const que = (m) => ({ compra: ['Compra', eur(m.importe_cent)], devolucion: ['Devolución', eur(-m.importe_cent)], descuento: [`Descuento de ${euros(m.descuento_cent)}`], canje: [`Premio: ${m.detalle}`], bono: [m.detalle || 'Regalo'], ajuste: ['Corrección', m.detalle], caducidad: ['Puntos caducados'] })[m.tipo];
      const vacio = (t, ve, b) => `<div class="nada"><p>${t}</p><button class="enlace" ${ve === 'codigo' ? 'data-codigo' : `data-ve="${ve}"`}>${b}</button></div>`;
      const mv = (m, v, solo) => { const [t, d] = que(m); return `<div class="fila"><div><b>${esc(t)}</b><small>${d && !solo ? esc(d) + ' · ' : ''}${fechaHora(m.fecha)}</small></div>${v}</div>`; };
      const compras = y.movimientos.filter((m) => m.tipo === 'compra' || m.tipo === 'devolucion'), usados = y.canjes.filter((k) => k.estado === 'entregado');
      const diez = (l) => l.slice(0, 10).join('') + (l.length > 10 ? `<details><summary class="fila"><b>Ver más</b></summary>${l.slice(10).join('')}</details>` : ''); // con un año de compras había que bajar cinco pantallas o más para llegar a lo demás de la cuenta
      const lista = { puntos: diez(y.movimientos.map((m) => mv(m, `<span class="v ${m.puntos > 0 ? 'mas' : 'menos'}">${m.puntos > 0 ? '+' : ''}${num(m.puntos)}</span>`))) || vacio('Aquí verás los puntos que ganas y los que gastas.', 'codigo', 'Ver mi código'),
        compras: diez(compras.map((m) => mv(m, `<span class="v">${eur(m.importe_cent)}${m.puntos ? `<small>${m.puntos > 0 ? '+' : ''}${plural(m.puntos, 'punto', 'puntos')}</small>` : ''}</span>`, true))) || vacio('Enseña tu código al pagar y tus compras saldrán aquí.', 'codigo', 'Ver mi código'),
        premios: diez(usados.map((k) => `<div class="fila"><div><b>${esc(k.recompensa)}</b><small>${fechaHora(k.entregado)}</small></div>${k.puntos ? `<span class="v menos">${plural(k.puntos, 'punto', 'puntos')}</span>` : ''}</div>`)) || vacio('Aquí saldrán los premios que ya has usado.', 'premios', 'Ver los premios') }[this.seg];
      const cum = y.cumple && y.cumple.split('-').reverse().join('/');
      const puntos = this.cerrado ? Tarjeta.cuenta() : `<section class="caja"><div class="seg" role="tablist">${[['puntos', 'Puntos'], ...(CLUB.tickets ? [] : [['compras', 'Compras']]), ['premios', 'Premios']].map(([k, t]) => `<button role="tab" data-seg="${k}" aria-selected="${this.seg === k}">${t}</button>`).join('')}</div>${lista}</section>`;
      return `<h1>${esc(y.nombre)}</h1>${suyo}${puntos}
        <section class="caja">${this.cerrado ? '' : `<div class="fila"><div><b>Mi tarjeta</b><small>${esc(y.tarjeta ? separa(y.tarjeta) : `Sin tarjeta. ${CLUB.club === 'kebab' ? 'Pregunta al personal' : 'Pídela en caja'}.`)}</small></div></div>${Cartera.boton(y.tarjeta, y.nombre)}`}<div class="fila"><div><b>Teléfono</b><small>Acaba en ${esc(y.telefono_fin || '')}</small></div></div>${this.llave && this.cerrado ? `<div class="fila"><div><b>Para entrar desde otro móvil</b><small>Tu teléfono y estas 4 cifras: ${this.llave}</small></div></div>` : ''}
        ${cum ? `<div class="fila"><div><b>Cumpleaños</b><small>${esc(cum)}</small></div></div>` : this.cerrado || !(this.D.reglas && this.D.reglas.puntos_cumple) ? '' : `<button class="fila" data-cumple><div><b>Añadir mi cumpleaños</b><small>${this.D.reglas && this.D.reglas.puntos_cumple ? `Te regalamos ${plural(this.D.reglas.puntos_cumple, 'punto', 'puntos')} ese día` : 'Día y mes'}</small></div></button>`}
        <label class="fila"><div><b>Quiero recibir ofertas</b><small>En la app, con avisos y por WhatsApp. Lo puedes quitar cuando quieras</small></div><input type="checkbox" class="inter" id="optIn" ${y.acepta_ofertas ? 'checked' : ''}></label>
        ${window.Capacitor || !this.push.vale() ? '' : `<label class="fila"><div><b>Avisos en el móvil</b><small id="pushTxt">${this.cerrado ? `${this.manda ? 'De tus pedidos' : 'De la tienda'}. Las ofertas, solo si las quieres` : CLUB.avisos || 'De tus puntos y premios. Las ofertas, solo si las quieres'}</small></div><input type="checkbox" class="inter" id="pushOn"></label>`}</section>
        ${this.cerrado || CLUB.comoEn ? '' : this.como()}${inst}${donde}
        <section class="caja"><button class="fila" data-salir><b>Cerrar sesión</b></button><button class="fila" data-borrar><b>Borrar mi cuenta</b></button></section>${legales}`;
    },
    entrar() {
      const nueva = this.alta === 'nueva', meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
      const r = this.D.reglas || {}, tj = this.cerrado && (this.kiosco || this.en === 'tarjeta'), pedidos = this.cerrado && !tj && !this.movil, [antes, luego] = CLUB.alta(this, nueva); // tj: el alta es para tener la tarjeta. pedidos: la cuenta es solo para pedir, y no hay tarjeta que enseñar
      // las condiciones se abren desde la letra pequeña, no desde la casilla: al tocar su texto para marcarla se abría otra página, y la casilla seguía vacía
      return `${antes}<form class="b" id="fEntrar" style="padding-top:2px" novalidate>
        ${nueva ? `<label class="fld"><span>Nombre</span><input id="aN" autocomplete="given-name" maxlength="60"></label>` : ''}
        <label class="fld"><span>Teléfono móvil</span><input id="aT" type="tel" inputmode="tel" autocomplete="tel" maxlength="24"></label>
        ${nueva ? `${r.puntos_cumple && !this.cerrado ? `<div class="fld"><span>Cumpleaños${r.puntos_cumple ? `, y te regalamos ${plural(r.puntos_cumple, 'punto', 'puntos')}` : ''}</span><div class="dos2"><select id="aD" aria-label="Día"><option value="">Día</option>${Array.from({ length: 31 }, (_, i) => `<option>${i + 1}</option>`).join('')}</select><select id="aM" aria-label="Mes"><option value="">Mes</option>${meses.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('')}</select></div><p class="info">Es opcional. Solo lo usamos para tu regalo.</p></div>` : ''}
        ${CLUB.club === 'kebab' && !this.cerrado ? `<p class="aviso" id="plast">${this.plast ? `Usarás tu tarjeta ${esc(this.plast)}. <button type="button" class="enlace" style="color:inherit" data-plastico="no">No usarla</button>` : '¿Tienes la tarjeta de plástico? <button type="button" class="enlace" style="color:inherit" data-plastico="qr">Escanéala</button> o <button type="button" class="enlace" style="color:inherit" data-plastico="mano">escribe su número</button>'}</p>` : ''}
        <label class="chk"><input type="checkbox" id="aC"><span>Tengo ${CLUB.edad} años o más y acepto las condiciones${this.cerrado ? '' : ' del club'}.</span></label>
        <label class="chk"><input type="checkbox" id="aO"><span>Quiero recibir ofertas de ${esc(CLUB.nombre)} en la app, con avisos y por WhatsApp. Puedo quitarlo cuando quiera.</span></label>
        <p class="info mt">${esc(CLUB.titular || CLUB.nombre)} usa tu nombre${tj ? ` y tu teléfono para darte tu tarjeta${this.manda ? ' y preparar tus pedidos' : ''}` : `, teléfono y ${this.cerrado ? 'pedidos para prepararlos' : `compras para llevar tus puntos${CLUB.club === 'kebab' ? ' y preparar tus pedidos' : ''}`}`}. Puedes verlos, corregirlos o borrarlos cuando quieras. Lee las ${enlaza('condiciones', 'condiciones')} y la ${enlaza('privacidad', 'política de privacidad')}.</p>`
        : `<label class="fld"><span>${pedidos ? 'Código para entrar' : 'Las 4 últimas cifras de tu tarjeta'}</span><input id="aU" inputmode="numeric" autocomplete="one-time-code" maxlength="16"></label><p class="info mt">${pedidos ? 'Está en Mi cuenta de tu otro móvil: son 4 cifras. Si no lo tienes, pide uno de 6 en el mostrador.' : `Están en la foto de tu tarjeta, debajo del QR. ${this.kiosco ? 'Si no la tienes, pide un código al personal y escríbelo aquí.' : CLUB.club === 'kebab' ? 'Si no la tienes, pide un código en caja y escríbelo aquí.' : '<b>Si es de plástico o no la tienes, pide un código en caja</b> y escríbelo aquí.'}`}</p>`}
        <p class="err" id="aE" role="alert"></p><button class="cta">${!nueva ? 'Entrar' : tj ? 'Crear mi tarjeta' : 'Crear mi cuenta'}</button></form>${luego}`;
    }
  },

  // ---- Mi código ----
  abreCodigo(cual) {
    if (!this.numero) return this.yo && !this.cerrado ? toast(`No tienes ninguna tarjeta activa. ${CLUB.club === 'kebab' ? 'Pregunta al personal' : 'Pídela en caja'}.`, true) : this.ve(this.cerrado ? 'tarjeta' : 'entrar');
    if (!this.abierto) this.vino = senas(document.activeElement) || (cual ? `#pantalla [data-codigo="${cual}"]` : ''); $('.app').inert = true; // lo de detrás no se toca con el teclado
    this.abierto = true; this.cual = cual || 'tarjeta'; this.visto = null; $('#codigo').hidden = false; if (CLUB.arriba) CLUB.arriba(this); /* la barra del móvil, del color del código */ Capas.abre(); document.body.style.overflow = 'hidden'; this.pintaCodigo(); this.despierta();
    clearInterval(this.reloj); this.reloj = setInterval(() => this.tic(), 1000);
    clearInterval(this.oye); if (!this.cerrado) { this.pulso(); this.oye = setInterval(() => this.pulso(), 2500); }
    $('#codigo .x').focus();
  },
  cierraCodigo() { this.abierto = false; this.brillo(false); $('#codigo').hidden = true; document.body.style.overflow = ''; clearInterval(this.reloj); clearInterval(this.oye); if (this.luz) this.luz.release().catch(() => {}); this.luz = null; $('.app').inert = false; Capas.cierra(); this.pinta(); enfoca(this.vino); },
  // En la app de Android sube el brillo al máximo mientras se enseña el código. Una web no puede: por eso el código va grande sobre blanco.
  async brillo(alto) {
    const B = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.ScreenBrightness; if (!B) return;
    try { if (alto && this.brilloAntes == null) { this.brilloAntes = (await B.getBrightness()).brightness; await B.setBrightness({ brightness: 1 }); } else if (!alto && this.brilloAntes != null) { const b = this.brilloAntes; this.brilloAntes = null; await B.setBrightness({ brightness: b }); } } catch (e) {}
  },
  async despierta() { this.brillo(true); try { if (navigator.wakeLock) this.luz = await navigator.wakeLock.request('screen'); } catch (e) {} }, // que no se apague la pantalla en caja
  pintaCodigo() {
    const c = $('#codigo'), L = this.listos(); if (this.cual !== 'tarjeta' && !L.some((k) => k.codigo === this.cual)) { this.cual = 'tarjeta'; }
    const k = L.find((x) => x.codigo === this.cual), cod = k ? k.codigo : this.numero, barras = CLUB.barras, y = this.yo;
    if (!cod) return this.cierraCodigo(); // se ha cerrado la sesión o se han apagado los puntos con el código abierto: no se deja la hoja vacía
    const g = k || this.nota ? '' : Cartera.boton(cod, y && y.nombre), firma = [cod, L.map((x) => x.codigo), y && y.puntos, this.sinRed, this.nota, g].join(); if (firma === this.firma && c.firstChild) return; this.firma = firma;
    c.classList.toggle('barras', !!barras); // al ir a usar los puntos no sale el botón de guardarla: está en la caja, y sin él cabe todo
    redibuja(c, `<div class="arr"><h2>${k ? 'Enseña este código' : this.cerrado ? 'Mi tarjeta' : 'Mi código'}</h2><button class="x" data-cierra aria-label="Cerrar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button></div>
      ${L.length ? `<div class="cuales" role="tablist"><button role="tab" data-cual="tarjeta" aria-selected="${!k}">Sumar puntos</button>${L.map((x) => `<button role="tab" data-cual="${esc(x.codigo)}" aria-selected="${k === x}">${esc(x.recompensa.replace('Cupón: ', ''))}</button>`).join('')}</div>` : ''}
      <div class="qr">${codigoQRSVG(cod)}<p class="num${k ? ' letras' : ''}">${esc(separa(cod))}</p>${barras ? `<div class="bar">${codigoBarrasSVG(cod)}</div>` : ''}
      ${k ? `<p class="que">${esc(k.recompensa.replace('Cupón: ', ''))}</p><p class="reloj" id="reloj"></p>${k.oferta_id || k.cobrado ? '' : `<button class="enlace" style="color:#444" data-quita="${esc(k.codigo)}">No lo quiero</button>`}` : `${y && y.nombre && !this.cerrado ? `<p class="soc">${esc(y.nombre)}</p>` : ''}<p class="que">${esc(this.nota || CLUB.ensena)}</p>`}</div>${g}
      <div class="abj">${this.sinRed ? '<p class="info">Sin internet. El código funciona igual.</p>' : ''}${y && !this.cerrado ? `<b>${num(y.puntos)}</b> ${y.puntos === 1 ? 'punto' : 'puntos'}${y.puntos ? ` · Valen ${eur(y.valor_cent)}` : ''}` : ''}</div>`);
    if (!c.contains(document.activeElement) && !$('#mod.on')) $('.x', c).focus(); this.tic();
  },
  tic() {
    const r = $('#reloj'); if (!r) return; const k = this.yo.canjes.find((x) => x.codigo === this.cual); if (!k) return;
    if (k.oferta_id) { r.textContent = k.expira ? `Vale hasta el ${dia(new Date(new Date(k.expira) - 6e7).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' }))}` : 'Vale una vez'; return; }
    if (k.segundos == null) { r.textContent = 'Vale una vez'; return; }
    const s = Math.floor((this.D.cuando + k.segundos * 1000 - Date.now()) / 1000);
    if (s <= 0) { toast('Ese código ha caducado. Pide el premio otra vez: no has perdido puntos.'); this.cual = 'tarjeta'; this.firma = ''; this.pintaCodigo(); return; }
    r.textContent = `Vale una vez. Caduca en ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  },

  // ---- toques ----
  toca(e) {
    const b = e.target.closest('button,[data-ve]'); if (!b) return; const d = b.dataset;
    if (d.ve) { e.preventDefault(); return this.ve(d.ve); }
    if ('codigo' in d) { this.nota = ''; return this.abreCodigo(d.codigo); }
    if ('dto' in d) { this.nota = `Di en caja: «quiero usar ${plural(+d.dto, 'punto', 'puntos')}». Son ${euros(this.descuento().cent(+d.dto))} menos`; return this.abreCodigo(); }
    if ('cierra' in d) return this.cierraCodigo();
    if ('vuelve' in d) return this.vuelve();
    if (d.cual) { this.cual = d.cual; this.nota = ''; return this.pintaCodigo(); }
    if (d.seg) { this.seg = d.seg; return this.pinta(); }
    if (d.alta) { const er = $('#aE'); if (er) er.textContent = ''; this.alta = d.alta; return this.pinta(); }
    if (d.oferta || d.premio) { const t = b.closest('.caja'), c = t && getComputedStyle(t).backgroundColor; if (d.oferta) this.verOferta(+d.oferta); else this.verPremio(+d.premio); if (c) $('#mod .sheet').style.setProperty('--ficha', c); return; } // en grande, con el mismo color de su ficha
    if (d.pide) return seguro(async () => { let k; try { k = await Api.rpc('app_canjear', { p_recompensa: +d.pide }); } finally { cerrarModal(); await this.trae(true); } this.nota = ''; this.abreCodigo(k.codigo); }, b); // si no se puede (agotado, sin puntos), la lista se pone al día
    if (d.activa) { if (!this.yo) { this.ve('entrar'); return toast('Crea tu cuenta para usar los cupones'); } return seguro(async () => { const k = await Api.rpc('app_activar', { p_oferta: +d.activa }); cerrarModal(); await this.trae(true); toast('Cupón activado'); enfoca(`#pantalla [data-codigo="${k.codigo}"]`); }, b); }
    if (d.quita) return seguro(async () => { await Api.rpc('app_anular', { p_codigo: d.quita }); this.cual = 'tarjeta'; await this.trae(true); }, b);
    if (d.plastico === 'qr') return leerQR('Pon el QR de la tarjeta dentro del cuadro', (t) => Tarjeta.comprueba(t), (por) => this.plasticoAMano(por)).then((n) => { if (n) this.conPlastico(n); });
    if (d.plastico === 'mano') return this.plasticoAMano();
    if (d.plastico === 'no') return this.conPlastico(null);
    if ('instala' in d) { const i = this.instalar; this.instalar = null; return seguro(async () => { if (i) await i.prompt(); if (i && ((await i.userChoice) || {}).outcome === 'accepted') Cartera.puso = true; }).then(() => { this.pinta(); Cartera.cambia(); }); } // si dice que no, el navegador lo vuelve a ofrecer
    if ('cumple' in d) return this.cumple();
    if ('salir' in d) return this.pregunta('¿Cerrar sesión?', this.llave ? `Para volver a entrar necesitas tu teléfono y ${this.cerrado && !this.movil ? 'este código' : 'las 4 últimas cifras de tu tarjeta'}: ${this.llave}.${CLUB.club === 'kebab' ? '' : ' Si no te deja, pide un código en caja.'}` : `Para volver a entrar, ${this.kiosco ? 'pregunta al personal del Kebab' : 'pide un código en caja con tu tarjeta'}.`, 'Cerrar sesión', async () => { await Api.salir(); this.olvida(); });
    if ('borrar' in d) return this.pregunta('¿Borrar tu cuenta?', `Se borran tus datos${this.kiosco ? ' y tu tarjeta se quita de la app' : this.cerrado || !(this.yo.puntos > 0) ? '' : this.yo.puntos === 1 ? ' y pierdes tu punto' : ` y pierdes tus ${num(this.yo.puntos)}\u00a0puntos`}.${this.kiosco ? '' : ' Guardamos las compras sin tu nombre hasta 6 años.'} No se puede deshacer.`, 'Borrar mi cuenta', async () => { await Api.rpc('app_borrar_cuenta'); await Api.salir(); this.olvida(); toast('Cuenta borrada'); });
  },
  olvida() { this.T.clear(); this.D.yo = null; this.D.mensajes = []; for (const k of CLUB.suyo || []) this.D[k] = null; this.guarda(); this.ve(CLUB.portada ? 'portada' : 'inicio'); this.trae(true); },
  pregunta(t, p, si, hace) { const s = modal(`<h3>${esc(t)}</h3><p>${esc(p)}</p><button class="cta" id="si">${esc(si)}</button><button class="cta dos" onclick="cerrarModal()">Volver</button>`); $('#si', s).onclick = (e) => seguro(async () => { await hace(); cerrarModal(); }, e.target); }, // «Volver» y no «Cancelar»: al cancelar un pedido, ese era el botón equivocado
  cumple() {
    const s = modal(`<h3>Tu cumpleaños</h3><p class="info">Míralo bien: ${CLUB.club === 'kebab' ? 'para cambiarlo después, pregunta al personal' : 'luego solo se cambia en caja'}.</p><div class="fld dos2"><input id="cD" inputmode="numeric" maxlength="2" placeholder="Día" aria-label="Día"><input id="cM" inputmode="numeric" maxlength="2" placeholder="Mes" aria-label="Mes"></div><button class="cta" id="si">Guardar</button>`);
    $('#si', s).onclick = (e) => seguro(async () => { await Api.rpc('app_datos', { p_cumple: this.mmdd($('#cD', s).value, $('#cM', s).value) }); cerrarModal(); await this.trae(true); }, e.target);
  },
  // La tarjeta de plástico con la que se abre la cuenta: la que acaba de leer o la que ya tenía guardada en el móvil, si no ha dicho que no
  get plast() { return this.plastico === null ? '' : this.plastico || Tarjeta.numero; },
  conPlastico(n) { this.plastico = n; const er = $('#aE'); if (er) er.textContent = ''; this.pinta(); enfoca('#plast button'); },
  plasticoAMano(por) {
    const s = modal(`<h3>Tu tarjeta</h3>${por ? `<p>${esc(por)}</p>` : ''}<label class="fld"><span>El número está debajo del QR</span><input id="pN" inputmode="numeric" autocomplete="off" maxlength="17" placeholder="9 630000 000000"></label><button class="cta" id="si">Usar esta tarjeta</button><button class="cta dos" onclick="cerrarModal()">Cancelar</button>`);
    $('#si', s).onclick = (e) => seguro(async () => { const n = Tarjeta.comprueba($('#pN', s).value); cerrarModal(); this.conPlastico(n); }, e.target);
  },
  mmdd(d, m) { if (!d && !m) return null; d = +d; m = +m; if (!(m >= 1 && m <= 12 && d >= 1 && d <= new Date(2024, m, 0).getDate())) throw new Error('Revisa el día y el mes de tu cumpleaños.'); return `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; },
  async entra(f) {
    const v = (id) => (($('#' + id, f) || {}).value || '').replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (x) => x.charCodeAt(0) & 15), er = $('#aE', f), b = $('.cta', f), tel = v('aT').replace(/\D/g, '').replace(/^(00)?34(?=\d{9}$)/, ''), falta = (id, t) => Object.assign(new Error(t), { id });
    er.textContent = ''; b.before(er); $$('[aria-invalid]', f).forEach((i) => i.removeAttribute('aria-invalid')); b.disabled = true;
    try {
      let r; const nueva = this.alta === 'nueva';
      if (nueva && v('aN').trim().length < 2) throw falta('aN', 'Escribe tu nombre.');
      if (tel.length < 9) throw falta('aT', 'Escribe tu teléfono, con sus 9 cifras.');
      if (nueva) {
        if (!/^[6-9]\d{8}$/.test(tel)) throw falta('aT', 'Pon un teléfono de España: son 9 cifras y empieza por 6, 7, 8 o 9.');
        const cumple = this.mmdd(v('aD'), v('aM')); if (!$('#aC', f).checked) throw falta('aC', 'Acepta las condiciones para seguir.');
        await Api.refreshIfNeeded(true); if (!Api.ses) await Api.entrarAnonimo(); // la sesión de quien se dio de baja ya no se renueva, y la cuenta hecha con ella se cerraría sola en una hora: se mira antes de usarla
        r = await Api.rpc('app_alta', { p_nombre: v('aN').trim(), p_telefono: tel, p_acepta_datos: true, p_acepta_ofertas: $('#aO', f).checked, p_cumple: cumple, p_club: CLUB.club, p_codigo: CLUB.club === 'kebab' && !this.cerrado ? this.plast || null : null });
        if (r && /teléfono ya tiene/.test(r.error)) { this.alta = 'ya'; document.activeElement.blur(); this.pinta(); throw falta('aU', `Ese teléfono ya tiene ${this.kiosco ? 'tarjeta' : 'cuenta'}. Escribe ${this.manda && this.cerrado && !this.movil ? 'tu código para entrar' : 'las 4 últimas cifras de tu tarjeta'}.`); } // el teléfono se queda puesto
        if (r && this.plast && /tarjeta no se puede usar/.test(r.error)) throw new Error('Esa tarjeta no se puede usar. Pregunta al personal, o toca «No usarla» y sigue sin ella.');
      } else {
        const n = v('aU').replace(/\D/g, ''), u = n.length === 13 ? n.slice(-4) : n; if (u.length !== 4 && u.length !== 6) throw falta('aU', this.kiosco ? 'Escribe las 4 cifras o el código que te han dado.' : 'Escribe el código: 6 cifras si te lo dan en caja, 4 si son las de tu tarjeta.');
        await Api.refreshIfNeeded(true); if (!Api.ses) await Api.entrarAnonimo(); // la sesión de quien se dio de baja ya no se renueva, y la cuenta hecha con ella se cerraría sola en una hora: se mira antes de usarla
        r = await Api.rpc('app_vincular', { p_telefono: tel, p_ultimos4: u, p_club: CLUB.club });
      }
      if (r && r.error) throw new Error(r.error);
      if (nueva) { this.D.yo = { movimientos: [], canjes: [], movil: this.movil, ...r }; this.guarda(); } // la cuenta ya está hecha: si se va la cobertura antes de leerla, su tarjeta sale igual y no se le pide que se haga otra
      await this.dentro(r.tarjeta);
    } catch (e) {
      // la cuenta pudo quedar hecha aunque la respuesta no llegara: se mira antes de decir que ha fallado
      if (Api.ses && !this.yo && (e.red || /ya tiene una cuenta/.test(e.message))) { document.activeElement.blur(); await this.trae(true); if (this.yo) return this.dentro(this.numero); }
      const er = $('#aE'), i = e.id && $('#' + e.id); if (i) { i.closest('label').after(er); i.setAttribute('aria-invalid', 'true'); i.focus(); } if (er) er.textContent = e.message;
    } finally { const b = $('#fEntrar .cta'); if (b) b.disabled = false; }
  },
  async dentro(tarjeta) {
    const nueva = this.alta === 'nueva'; document.activeElement.blur(); await this.trae(true); const va = this.tras; this.tras = null; this.ve(va || (this.movil ? 'tarjeta' : 'inicio')); enfoca('h1', $('#pantalla'));
    if (!nueva || !tarjeta || (va && !/^(tarjeta|kiosco)$/.test(va)) || (this.cerrado && !this.movil)) return; // quien estaba pidiendo por la app sigue con su pedido
    const g = Cartera.boton(tarjeta, this.yo.nombre); // lo primero, llevársela en el móvil. En la app ya puesta no hace falta: ahí se dice con qué se entra desde otro
    modal(`<h3>${this.cerrado ? 'Ya tienes tu tarjeta' : 'Ya eres socio'}</h3>${CLUB.tarjeta ? CLUB.tarjeta(this.yo.nombre, tarjeta) : ''}<p>${this.cerrado ? 'Pásala por el lector del kiosco.' : 'Enseña tu código al pagar y suma puntos.'}</p>${g || `<p>Para entrar desde otro móvil: tu teléfono y estas 4 cifras, <b>${esc(tarjeta.slice(-4))}</b>.</p>`}<button class="cta${g ? ' dos' : ''}" onclick="cerrarModal()${va === 'kiosco' ? '">Seguir con mi pedido' : ';Club.abreCodigo()">Ver mi código'}</button>`);
  },

  // ---- avisos en el móvil ----
  push: {
    vale: () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && CFG.vapidPublic,
    async estado() {
      const c = $('#pushOn'); if (!c) return; // donde el móvil no los admite (un iPhone sin la app puesta, por ejemplo), la fila no sale
      try { const reg = await navigator.serviceWorker.getRegistration(), s = reg && await reg.pushManager.getSubscription(); if ($('#pushOn')) $('#pushOn').checked = !!s && Notification.permission === 'granted'; } catch (e) {}
    },
    async cambia(c) {
      const reg = await navigator.serviceWorker.ready;
      if (!c.checked) { const s = await reg.pushManager.getSubscription(); if (s) { await Api.rpc('app_push_borrar', { p_endpoint: s.endpoint }).catch(() => {}); await s.unsubscribe(); } return toast('Avisos quitados'); }
      try { await this.activa(); toast('Avisos activados'); } catch (e) { c.checked = false; throw e; }
    },
    async activa() {
      if (await Notification.requestPermission() !== 'granted') throw new Error('Los avisos están bloqueados. Actívalos en los ajustes del móvil.');
      const p = '='.repeat((4 - CFG.vapidPublic.length % 4) % 4), k = Uint8Array.from(atob((CFG.vapidPublic + p).replace(/-/g, '+').replace(/_/g, '/')), (x) => x.charCodeAt(0));
      const j = (await (await navigator.serviceWorker.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k })).toJSON();
      await Api.rpc('app_push_guardar', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
    }
  }
};
document.addEventListener('submit', (e) => { if (e.target.id === 'fEntrar') { e.preventDefault(); Club.entra(e.target); } });
// En cuanto lo corrige, el error se quita: con la casilla ya marcada no puede seguir diciendo que la marque
for (const t of ['input', 'change']) document.addEventListener(t, ({ target: i }) => { const f = i.closest('#fEntrar'), mal = f && $('[aria-invalid]', f); if (f && (!mal || mal === i)) { $('#aE', f).textContent = ''; i.removeAttribute('aria-invalid'); } });
// una foto que no llega (sin internet) deja su hueco limpio, sin el dibujo de foto rota. iOS 12 y 13 no entienden .webp: ahí el logo del Kebab va en png. Y se repasan las que fallaron antes de llegar a esta línea
const sinFoto = (i) => { if (/logo-kebab\.webp$/.test(i.src)) i.src = i.src.replace(/webp$/, 'png'); else i.style.visibility = 'hidden'; };
document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') sinFoto(e.target); }, true); $$('img').forEach((i) => { if (/\.webp$/.test(i.src) && i.complete && !i.naturalWidth) sinFoto(i); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if ($('#mod.on')) cerrarModal(); else if (Club.abierto) Club.cierraCodigo(); } });
document.addEventListener('change', (e) => {
  if (e.target.id === 'optIn') seguro(async () => { const v = e.target.checked; try { await Api.rpc('app_preferencias', { p_acepta_ofertas: v }); Club.yo.acepta_ofertas = v; Club.guarda(); toast(v ? 'Recibirás nuestras ofertas' : 'Ya no te enviaremos ofertas'); } catch (x) { e.target.checked = !v; throw x; } });
  if (e.target.id === 'pushOn') seguro(() => Club.push.cambia(e.target));
});

/* La tarjeta de plástico del Kebab guardada solo en este móvil. Su número: 963 + 9 cifras + la de control (como un EAN-13). */
const Tarjeta = {
  clave: 'clubSuhail.kebab', memoria: '',
  get numero() { if (CLUB.club !== 'kebab') return ''; let n = this.memoria; try { n = localStorage.getItem(this.clave) || n; } catch (e) {} return /^963\d{10}$/.test(n) ? n : ''; },
  set numero(v) { this.memoria = v; try { v ? localStorage.setItem(this.clave, v) : localStorage.removeItem(this.clave); } catch (e) {} },
  comprueba(t) {
    const n = String(t || '').replace(/[\s.-]/g, ''), c = [...n.slice(0, 12)].reduce((s, x, i) => s + x * (i % 2 ? 3 : 1), 0);
    if (/^963\d{10}$/.test(n) && (c + +n[12]) % 10 === 0) return n;
    throw new Error(/^(962|0{8})/.test(n) ? 'Esa es la tarjeta del Supermercado. Busca la del Kebab.' : 'Ese número no es de una tarjeta del Kebab. Míralo debajo del QR.');
  },
  guarda(t) { if (document.activeElement) document.activeElement.blur(); this.numero = this.comprueba(t); Club.pinta(); scrollTo(0, 0); toast('Tarjeta guardada'); },
  cuenta() { const n = Club.numero, y = Club.yo; return n ? `<section class="caja"><div class="fila"><div><b>Mi tarjeta</b><small>${esc(separa(n))}</small></div></div>${Cartera.boton(n, y && y.nombre)}${this.numero ? '<button class="fila" data-kb="quitar"><b>Quitar esta tarjeta</b></button>' : ''}</section>` : `<section class="caja"><button class="fila va" data-ve="tarjeta-plastico"><div><b>Tarjeta de plástico del Kebab</b><small>Guárdala en el móvil</small></div>${ico('va')}</button></section>`; }
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-kb]'); if (!b) return; const q = b.dataset.kb;
  if (q === 'camara') leerQR('Pon el QR de la tarjeta dentro del cuadro', (t) => Tarjeta.comprueba(t)).then((n) => { if (n) Tarjeta.guarda(n); });
  if (q === 'guardar') seguro(async () => Tarjeta.guarda($('[data-kbn]').value));
  if (q === 'quitar') Club.pregunta('¿Quitar la tarjeta?', 'Solo se quita de este móvil. No pierdes los puntos y la puedes volver a guardar cuando quieras.', 'Quitar', async () => { Tarjeta.numero = ''; Club.pinta(); });
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-kbn]')) $('[data-kb=guardar]').click(); });
