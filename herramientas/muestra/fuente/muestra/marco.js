/* Va delante de todo en cada pantalla de la muestra: la app del cliente, la tienda y Gestión, que son las de verdad, sin tocar.
   Ellas no saben que están en una muestra. Lo que en la calle les da internet o el móvil (el servidor, la memoria, la cámara, la impresora…)
   aquí se lo da la portada, que es la página de fuera y la que tiene la base de datos. Se hablan con mensajes. */
(() => {
  'use strict';
  let YO = {}; try { YO = JSON.parse(window.name) || {}; } catch (e) { /* una página abierta encima de otra: condiciones, ayuda… */ }
  const cual = YO.marco || '';                                                    // movil, tienda, gestion o caja
  const di = (que, x) => parent.postMessage({ muestra: que, ...x }, '*');
  const aviso = (t) => di('aviso', { t });
  const define = (de, que, d) => { try { Object.defineProperty(de, que, { configurable: true, ...d }); } catch (e) { /* este navegador no deja: se queda como estaba */ } };

  // ---------- La memoria del móvil: solo mientras la muestra está abierta. Si la página se recarga, la lleva el nombre del marco ----------
  const cosas = new Map(Object.entries(YO.guarda || {}));
  if (YO.sesion && !cosas.has(YO.sesion.clave)) cosas.set(YO.sesion.clave, YO.sesion.valor);   // en la tienda y en Gestión se entra solo
  let apuntado = false;
  const apunta = () => { if (cual && !apuntado) { apuntado = true; queueMicrotask(() => { apuntado = false; window.name = JSON.stringify({ ...YO, guarda: Object.fromEntries(cosas) }); }); } };
  const memoria = {
    getItem: (k) => (cosas.has(String(k)) ? cosas.get(String(k)) : null),
    setItem: (k, v) => { cosas.set(String(k), String(v)); apunta(); },
    removeItem: (k) => { if (YO.sesion && k === YO.sesion.clave && cosas.has(k)) aviso('En la muestra se vuelve a entrar solo, sin contraseña.'); cosas.delete(String(k)); apunta(); },
    clear: () => { cosas.clear(); apunta(); },
    key: (i) => [...cosas.keys()][i] ?? null,
    get length() { return cosas.size; },
  };
  define(window, 'localStorage', { get: () => memoria });
  define(window, 'sessionStorage', { get: () => memoria });

  // ---------- Internet: lo que va al servidor lo contesta la portada; lo demás no sale ----------
  const esperan = new Map(); let ultimo = 0, refrescando = 0;
  const pide = (que, x) => new Promise((bien) => { esperan.set(++ultimo, bien); di(que, { n: ultimo, ...x }); });
  const deVerdad = window.fetch.bind(window);
  window.fetch = async (u, o = {}) => {
    const url = String((u && u.url) || u), ruta = /\/(?:rest|auth|functions|storage)\/v1\/.*/.exec(url);
    if (!ruta) {
      const a = new URL(url, location.href);
      if (a.origin === location.origin || a.protocol === 'blob:' || a.protocol === 'data:') return deVerdad(u, o);
      throw new TypeError('En la muestra no hay internet');
    }
    const r = await pide('pide', { metodo: String(o.method || 'GET').toUpperCase(), url: ruta[0], cabeceras: Object.fromEntries(new Headers(o.headers || {})), cuerpo: o.body, callado: refrescando > 0 });
    return new Response(r.estado === 204 ? null : r.cuerpo, { status: r.estado, headers: { 'Content-Type': 'application/json' } });
  };

  // ---------- El botón de volver: cada pantalla lleva su propia cuenta. Si no, «atrás» en el móvil movería la tienda ----------
  const pon = history.replaceState.bind(history); let pila = [], aqui = 0;
  try { if (cual) pon(history.state && { ...history.state, n: 0 }, ''); } catch (e) { /* nada */ }
  pila.push({ estado: history.state, url: location.href });
  const anota = (estado) => { pila.length = ++aqui; pila.push({ estado, url: location.href }); };
  const salta = (d) => {
    const a = aqui + d; if (!d || a < 0 || a >= pila.length) return;
    setTimeout(() => {
      const antes = location.href; aqui = a; pon(pila[a].estado, '', pila[a].url);
      dispatchEvent(new PopStateEvent('popstate', { state: pila[a].estado }));
      if (location.href !== antes) dispatchEvent(new HashChangeEvent('hashchange', { oldURL: antes, newURL: location.href }));
    });
  };
  define(history, 'pushState', { value: (estado, t, url) => { pon(estado, '', url); anota(estado); } });
  define(history, 'replaceState', { value: (estado, t, url) => { pon(estado, '', url); pila[aqui] = { estado, url: location.href }; } });
  define(history, 'back', { value: () => salta(-1) });
  define(history, 'forward', { value: () => salta(1) });
  define(history, 'go', { value: (d) => salta(Number(d) || 0) });
  addEventListener('hashchange', (e) => { if (e.isTrusted) anota(history.state); }, true);

  // ---------- La pantalla que no se ve (otra pestaña de la muestra) se porta como un móvil guardado en el bolsillo ----------
  let tapada = !!YO.tapada;
  const real = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');
  define(document, 'hidden', { get: () => tapada || !!(real && real.get.call(document)) });
  define(document, 'visibilityState', { get: () => (document.hidden ? 'hidden' : 'visible') });

  // ---------- Lo que no puede funcionar dentro de un marco ----------
  try { delete Navigator.prototype.serviceWorker; } catch (e) { /* nada */ }
  define(navigator, 'standalone', { value: true });                                // como si la app ya estuviera puesta con las demás
  define(navigator, 'wakeLock', { value: undefined });                             // dentro de un marco no se puede tener la pantalla siempre encendida
  define(navigator, 'share', { value: undefined });                                // el menú de compartir del móvil no sale dentro de un marco: la app copia el texto
  window.Worker = undefined;                                                       // la pantalla de la tienda sabe seguir sin él
  // el cursor solo lo mueve la pantalla que se está usando, y con el dedo no se saca el teclado sin pedirlo
  const enfoca = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (o) { if (document.hasFocus() && !(cual === 'caja' && matchMedia('(pointer:coarse)').matches)) enfoca.call(this, o); };

  // la caja es de ordenador y tiene letra pequeña: sin esto, el iPhone agranda toda la página al ir a escribir en ella
  if (cual === 'caja') addEventListener('pointerdown', (e) => { const i = e.target.closest && e.target.closest('input,select,textarea'); if (i && e.pointerType === 'touch' && parseFloat(getComputedStyle(i).fontSize) < 16) i.style.fontSize = '16px'; }, true);

  // La foto de la tarjeta se dibuja con el logo, y dentro de un marco cerrado el navegador lo toma por el de otra página: no deja sacar la foto con él y saldría sin logo.
  // Escrito aquí mismo (lo pone el montador) no es de ninguna página, y se puede
  const LOGO = '{{logo}}', Foto = window.Image;
  if (cual === 'movil') {
    window.Image = function (...a) { const i = new Foto(...a); define(i, 'src', { get: () => i.getAttribute('src') || '', set: (u) => i.setAttribute('src', /img\/logo-\w+\.webp$/.test(u) ? LOGO : u) }); return i; };
    window.Image.prototype = Foto.prototype;
  }

  // Una página o un papel, encima de la pantalla, con su botón de volver
  let encima = null;
  const quita = () => { if (encima) encima.remove(); encima = null; };
  const ponEncima = (dentro) => {
    quita(); encima = document.createElement('div'); encima.id = 'muestra-encima';
    const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Volver'; b.onclick = quita; encima.append(b, dentro); document.body.append(encima);
  };
  const abre = (url, titulo) => { const m = document.createElement('iframe'); m.title = titulo; m.src = url; ponEncima(m); };
  // el papel de cocina se enseña como saldría: con las normas que la propia página tiene para imprimir
  window.print = () => {
    const papel = document.querySelector('#papel'); if (!papel) return aviso('En la muestra no se imprime.');
    const hojas = [...document.styleSheets].flatMap((h) => { try { return [...h.cssRules]; } catch (e) { return []; } });
    const css = hojas.filter((r) => r.media && /print/.test(r.media.mediaText)).flatMap((r) => [...r.cssRules]).map((r) => r.cssText).filter((t) => t.startsWith('#papel')).join('\n').replaceAll('#papel', '#muestra-papel');
    const d = document.createElement('div'); d.className = 'mesa'; d.innerHTML = `<style>${css}</style><div id="muestra-papel">${papel.innerHTML}</div><p>Así sale por la impresora de la cocina.</p>`; ponEncima(d);
  };
  window.open = (url) => {
    if (/#visor$/.test(String(url))) abre(url, 'La pantalla que ve el cliente'); else aviso('Eso se abre en otra ventana, y en la muestra no puede.');
    return null;
  };
  const SOLO = `Esta muestra es solo del ${YO.negocio === 'kebab' ? 'Kebab' : 'Supermercado'}.`;
  addEventListener('click', (e) => {
    const hace = (f) => { e.preventDefault(); e.stopPropagation(); f(); }, otra = e.target.closest && e.target.closest('[data-neg]');
    if (otra && otra.dataset.neg !== YO.negocio) return hace(() => aviso(SOLO));                          // en Gestión, el botón de la otra tienda
    const a = e.target.closest && e.target.closest('a[href]'); if (!a) return;
    const u = new URL(a.getAttribute('href'), location.href);
    if (/^(tel|sms|mailto):$/.test(u.protocol) || u.hostname === 'wa.me') return hace(() => aviso('En la muestra no se llama ni se escribe a nadie.'));
    if (u.origin !== location.origin) { a.target = '_blank'; a.rel = 'noopener'; return; }                 // un sitio de fuera: se abre aparte
    const pagina = u.pathname.split('/').pop();
    if (!cual) { if (/^(index|kebab|caja|admin)\.html$/.test(pagina)) hace(() => di('cierra')); return; }     // las páginas de encima, entre ellas
    if (pagina === location.pathname.split('/').pop()) { if (u.hash) hace(() => { const antes = location.href; history.pushState(null, '', u.hash); dispatchEvent(new HashChangeEvent('hashchange', { oldURL: antes, newURL: location.href })); }); return; }
    if (pagina === 'caja.html') return hace(() => di('ve', { a: 'tienda' }));
    if (pagina === 'admin.html') return hace(() => di('ve', { a: 'gestion' }));
    if (/^(index|kebab)\.html$/.test(pagina)) return hace(() => aviso(SOLO));
    if (pagina.endsWith('.html')) hace(() => abre(u.href, a.textContent.trim()));
  }, true);

  document.write(`<style>
    html{touch-action:manipulation}
    ${cual === 'movil' ? 'html{scrollbar-width:none}html::-webkit-scrollbar{display:none}' : ''}
    #muestra-encima{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;background:#fff;color:#16181d;font:500 16px/1.4 system-ui,sans-serif}
    #muestra-encima>button{flex:none;align-self:flex-start;min-height:48px;padding:0 18px;border:0;background:none;color:#0b57c9;font:600 17px/1 system-ui,sans-serif;cursor:pointer}
    #muestra-encima>iframe{flex:1;width:100%;border:0;border-top:1px solid #d9dde4}
    #muestra-encima>.mesa{flex:1;overflow:auto;padding:22px 16px;border-top:1px solid #d9dde4;background:#e6e8ec;text-align:center}
    #muestra-papel{margin:0 auto 14px;padding:14px 12px;background:#fff;text-align:left}
  </style>`);

  // ---------- Lo que hay que esperar a que la página haya cargado ----------
  addEventListener('DOMContentLoaded', () => {
    // la cámara: se «lee» lo que está enseñando el móvil de al lado, o una tarjeta de plástico de prueba
    if (typeof leerQR === 'function') window.leerQR = async (titulo, valida) => {
      const r = await pide('camara', {}); aviso(r.t); if (!r.codigo) return null;
      try { return valida ? valida(r.codigo) : r.codigo; } catch (e) { aviso(e.message); return null; }
    };
    // una foto subida se queda en la portada, y las pantallas la enseñan desde ahí
    if (typeof Api !== 'undefined' && Api.subirFoto) Api.subirFoto = async (f) => {
      const r = await pide('foto', { archivo: f, nombre: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${(f.type || 'image/jpeg').split('/')[1].replace('jpeg', 'jpg')}`, cabeceras: Object.fromEntries(new Headers(Api.headers())) });
      if (!r.url) throw new Error('No se ha podido subir la foto. Prueba otra vez.'); return r.url;
    };
    if (typeof Club !== 'undefined' && Club.push && Club.push.estado) {
      const estado = Club.push.estado;
      Club.push.estado = async function () { await estado.call(this); const t = document.querySelector('#pushTxt'); if (t) t.textContent = 'En la muestra no llegan avisos al móvil'; };
    }
    di('lista'); if (cual === 'tienda') comoSePide().then((x) => { puesto = x; }, () => {});   // para notar luego si el encargado lo cambia
    if (!COMO[cual]) return;
    new MutationObserver(cuenta).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'aria-checked', 'aria-current'] });
    for (const x of ['input', 'change']) addEventListener(x, cuenta, true); cuenta();
  });

  // ---------- Lo que se ve en esta pantalla, para que la guía de arriba sepa por dónde va ----------
  const uno = (s) => document.querySelector(s), todos = (s) => [...document.querySelectorAll(s)], sale = (e) => !!e && e.getClientRects().length > 0;
  // un plato que hoy se puede pedir, para probar con él: el menú kebab; si se ha acabado, otro menú, y si no, lo que quede
  const deHoy = () => { if (!Carta.D) return undefined; const L = Carta.D.productos.filter((p) => p.precio != null && !Carta.agotado(p)), p = L.find((x) => x.ref === 'menu-kebab') || L.find((x) => x.seccion === 'menus') || L[0]; return p ? { ref: p.ref, menu: p.seccion === 'menus' } : null; };
  const COMO = {
    movil() {
      const f = uno('#fEntrar'), v = (s) => ((f && f.querySelector(s)) || {}).value || '';
      return { en: Club.en, numero: !!Club.numero, guarda: todos('[data-cartera]').some(sale), foto: !!uno('.lafoto'), apple: Cartera.apple,
        alta: f ? (v('#aN').trim().length > 1 && v('#aT').replace(/\D/g, '').length > 8 && f.querySelector('#aC').checked ? 'lista' : 'vacia') : '',
        ...(typeof Cesta !== 'undefined' && { lleva: Cesta.n, hechos: Cesta.H.length, plato: sale(uno('#fiC')) ? (uno('.ped:not(.ya)') ? 'elige' : 'listo') : '',      // elige: le falta la carne, el pan o la bebida
          mal: sale(uno('.li.mal')), quedan: todos('.kl[aria-checked=false]').length, acaba: sale(uno('#kB')), prueba: deHoy() }) };
    },
    tienda: () => ({ en: ['ped', 'tar', 'ago'].find((k) => sale(uno('#' + k))) || '', ventana: sale(uno('#aHoy')) }),
    gestion: () => ({ en: Gestion.tab, sucio: Gestion.sucio, precio: sale(uno('#pP')) ? uno('#pP').value : '', ventana: sale(uno('#mod.on [name=tm]')), pregunta: sale(uno('#mod.on')) }),
  };
  let dicho = '', pronto = 0;
  const cuenta = () => { pronto ||= setTimeout(() => { pronto = 0; try { const c = COMO[cual](), t = JSON.stringify(c); if (t !== dicho) { dicho = t; di('como', { como: c }); } } catch (e) { /* aún no ha arrancado */ } }, 60); };
  if (cual) addEventListener('pointerdown', (e) => { if (e.isTrusted) di('usa'); }, true);                     // en el ordenador se ven dos a la vez: la guía habla de la que se está usando

  // ---------- Lo que manda la portada ----------
  // Poner la pantalla al día cuando algo ha cambiado en otra, con lo que cada una ya usa para refrescarse
  let puesto = ''; const comoSePide = async () => JSON.stringify(await Api.sel('negocios', 'select=pedidos,suma_puntos,tarjeta_movil&id=eq.kebab'));
  const REFRESCA = {
    async movil() { await Club.trae(true); },
    // si el encargado cambia cómo se pide o quién da la tarjeta, la tienda empieza de cero, como hace ella sola cada minuto. Si no, solo se mira lo agotado
    async tienda() {
      const antes = puesto; puesto = await comoSePide(); if (antes && antes !== puesto) return Comandas.echa();
      if (Comandas.mira) await Comandas.trae(); if (sale(uno('#ago')) && !uno('#mod.on')) await Comandas.agotado();
    },
    async gestion() {
      const a = document.activeElement, escribe = a && /INPUT|SELECT|TEXTAREA/.test(a.tagName) && a.type !== 'checkbox';
      if (/^(hoy|clientes|cliente-.*|pedidos|ventas|resumen|premios|historial|tarjetas)$/.test(Gestion.tab) && !Gestion.sucio && !escribe && !document.querySelector('#mod.on')) await window.pinta();
    },
    async caja() { await CajaMuestra.ordenes.mira(); },
  };
  let otraVez = false;
  const mira = async () => {
    if (tapada) return;                                                            // se pondrá al día cuando se vuelva a ver
    if (refrescando) { otraVez = true; return; }
    refrescando++; try { await REFRESCA[cual](); } catch (e) { /* aún no ha arrancado: se pondrá al día sola */ } refrescando--;
    if (otraVez) { otraVez = false; mira(); }
  };
  const espera = (ms) => new Promise((si) => { setTimeout(si, ms); }); let turno = 0;                          // si se toca otro botón de la guía, el de antes se deja
  const llega = async (s, yo) => { for (let i = 0; i < 80 && yo === turno; i++) { const e = todos(s).find(sale); if (e) return e; await espera(50); } return null; };
  const pulsa = async (e, yo, ms = 350) => { e.scrollIntoView({ block: 'center', behavior: 'smooth' }); await espera(ms); if (yo === turno && e.isConnected) e.click(); await espera(ms / 2); };
  const escribe = (e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); };
  const ORDENES = {
    mira,
    // Los botones de la guía hacen lo que haría el dedo, a la vista: buscan el botón de la app y lo tocan
    async toca(m) { const yo = ++turno, b = uno('#agQ'); if (b && b.value) escribe(b, ''); const e = await llega(m.s, yo); if (e) { e.scrollIntoView({ block: 'nearest' }); e.click(); } },
    async elige() {                                                                 // en un plato, la primera opción de cada cosa que falte
      const yo = ++turno; for (let i = 0; i < 12 && yo === turno; i++) {
        const g = todos('.gr').find((x) => x.querySelector('.ped:not(.ya)')), o = g && (g.querySelector('.op-c:not(.on) .op:not([disabled])') || g.querySelector('.op:not([disabled])')); if (!o) return; await pulsa(o, yo);
      }
    },
    async marca() { const yo = ++turno; for (const b of todos('.kl[aria-checked=false]')) if (yo === turno) await pulsa(b, yo); },
    async rellena(m) {
      const yo = ++turno, ya = uno('[data-alta=nueva][aria-selected=false]'); if (ya) ya.click(); const n = await llega('#aN', yo), t = uno('#aT'); if (!n || !t) return;   // «Ya tengo cuenta» pide otra cosa
      if (n.value.trim().length < 2) escribe(n, m.nombre); await espera(300); if (ya || t.value.replace(/\D/g, '').length < 9) escribe(t, m.telefono); await espera(300); if (yo === turno && !uno('#aC').checked) uno('#aC').click();
    },
    async guarda() { if (!todos('[data-cartera]').some(sale)) ORDENES.ve({ p: 'tarjeta' }); const b = await llega('[data-cartera]', ++turno); if (b) b.click(); },
    async escribe(m) { const yo = ++turno, e = await llega(m.s, yo); if (e) escribe(e, m.v); },
    cierra() { ++turno; quita(); cerrarModal(); },
    // lo que la tienda ha marcado (un plato, una carne, una bebida…), en un plato donde se note. Antes, que al móvil le haya llegado
    async agotado(m) {
      const yo = ++turno; for (let i = 0; i < 60 && yo === turno && !(Carta.D && Carta.fuera.has(m.que) === m.si); i++) await espera(50); if (yo !== turno || !Carta.D) return;
      const L = Carta.D.productos, lejos = (x) => x.usa.length * 2 - x.ref.includes(m.que), con = L.filter((x) => (x.usa || []).includes(m.que)).sort((x, y) => lejos(x) - lejos(y));   // de las alitas, el cubo de alitas y no un pack que también las lleva
      const p = Carta.plato(m.que) || con[0] || L.find((x) => Carta.grupos(x).some((g) => g.opciones.some((o) => o.id === m.que)));
      ORDENES.ve({ p: p ? 'plato-' + p.ref : 'carta' }); const o = p && !Carta.agotado(p) && uno(`#pantalla .gr [data-p$=":${m.que}"]`); if (o) o.scrollIntoView({ block: 'center' });
    },
    tapa(m) { YO.tapada = tapada = m.si; apunta(); mira(); },
    async ve(m) {
      const yo = ++turno; quita(); if (typeof cerrarModal === 'function') cerrarModal();
      if (m.nuevo && Club.numero) { await Api.salir(); Tarjeta.numero = ''; Club.olvida(); }                       // lo que vería un cliente nuevo: quien ya tiene su tarjeta la sigue viendo igual
      if (m.prueba) { for (let i = 0; i < 60 && refrescando; i++) await espera(50); const d = deHoy(); if (d) m.p = 'plato-' + d.ref; }   // el plato de prueba lo dice el móvil cuando ya está al día: el de antes se puede haber acabado o escondido
      if (cual !== 'gestion') { if (m.p === 'codigo') Club.abreCodigo?.(); else { Club.cierraCodigo?.(); Club.ve(m.p); } const o = m.oferta && await llega(`[data-oferta="${m.oferta}"]`, yo); if (o) o.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
      Gestion.ir(m.p); for (let i = 0; m.hasta && i < 30; i++) { const e = document.querySelector(m.hasta); if (e) return e.scrollIntoView({ block: 'center' }); await new Promise((si) => setTimeout(si, 100)); }
    },
    // como un lector de verdad: teclea el código y pulsa Intro
    lee(m) {
      quita(); if (cual === 'caja') return CajaMuestra.ordenes.lee(m); if (typeof cerrarModal === 'function') cerrarModal();
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
      for (const key of [...m.codigo, 'Enter']) document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    },
    socios() { CajaMuestra.ordenes.socios(); },
    mete(m) { CajaMuestra.ordenes.mete(m); },
  };
  addEventListener('message', (e) => {
    const m = e.data || {};
    if (e.source === parent) {
      if (m.r) { const f = esperan.get(m.r); esperan.delete(m.r); if (f) f(m); } else if (m.orden && ORDENES[m.orden]) ORDENES[m.orden](m);
    } else if (m.muestra === 'cierra') quita(); else if (m.muestra === 'aviso') aviso(m.t);
  });
})();
