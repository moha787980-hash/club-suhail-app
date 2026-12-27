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
    removeItem: (k) => { cosas.delete(String(k)); apunta(); },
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
    di('lista');
  });

  // ---------- Lo que manda la portada ----------
  // Poner la pantalla al día cuando algo ha cambiado en otra, con lo que cada una ya usa para refrescarse
  const REFRESCA = {
    async movil() {
      if (typeof Pedir !== 'undefined' && Pedir.vivas && Api.ses) for (const k of Pedir.vivas(Club)) { const x = await Api.rpc('app_comanda_ver', { p_id: k.id }); if (x) Pedir.cambia(k, x); }   // así salta el «¡Está listo!»
      await Club.trae(true);
    },
    async tienda() { if (Comandas.neg) await Comandas.trae(); },
    async gestion() {
      const a = document.activeElement, escribe = a && /INPUT|SELECT|TEXTAREA/.test(a.tagName) && a.type !== 'checkbox';
      if (/^(hoy|clientes|cliente-.*|pedidos|ventas|resumen|premios|historial)$/.test(Gestion.tab) && !Gestion.sucio && !escribe && !document.querySelector('#mod.on')) await window.pinta();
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
  const ORDENES = {
    mira,
    tapa(m) { YO.tapada = tapada = m.si; apunta(); mira(); },
    async ve(m) {
      quita(); if (typeof cerrarModal === 'function') cerrarModal();
      if (cual !== 'gestion') { if (m.p === 'codigo') Club.abreCodigo?.(); else { Club.cierraCodigo?.(); Club.ve(m.p); } return; }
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
