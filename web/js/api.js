/* Club Suhail · conexión con Supabase (REST directo, sin librerías). Las páginas lo piden como «js/api.js?2»: con el nombre a secas, el navegador de quien acaba de abrir la app de antes les daría la suya, que guarda 10 minutos, y no arrancan */
const CFG = window.CLUB_CONFIG;
if (!Object.fromEntries) Object.fromEntries = (p) => { const o = {}; for (const [k, v] of p) o[k] = v; return o; }; // Chrome 72 y iOS 12.1 no lo traen, y la app se quedaba en blanco
const SKEY = 'clubSuhail.sesion.' + (CFG.app || 'app');

const bonito = (t) => (/[A-ZÁÉÍÓÚÑ]{2}/.test(t) && t === t.toUpperCase() ? (t[0] + t.slice(1).toLowerCase()).replace(/\d ?l(?![\wáéíóúñ])/g, (x) => x.toUpperCase()) : t); // la caja tiene productos en mayúsculas, y mezclados con los demás parecen gritos
const plazo = (ms) => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; }; // corta lo que tarda demasiado
const SIN_RED = 'No hay internet. Prueba otra vez.', NO_VA = 'Ahora no funciona. Prueba en un minuto.', falla = (t, red) => Object.assign(new Error(t), { red: !!red });
// Lo que solo mira se repite solo si falla. Lo que apunta, cobra o pide, no: eso lo decide cada pantalla
const SOLO_MIRA = /^\/rest\/v1\/rpc\/(app_(yo|catalogo|ofertas|mensajes|comandas|comanda_ver|habituales|pulso|ticket)|caja_(comanda_ver|identificar|ultimas)|admin_(hoy|ventas|resumen|comandas|ficha|buscar|historial|copias|lista_ofertas))$/;
// Lo que contestan en inglés o para técnicos, dicho en claro. Los textos de nuestra base y de nuestras funciones ya vienen bien
const DICHO = [[/^sin permiso/i, 'No tienes permiso para esto. Pídeselo al encargado.'], [/^solo administrador/i, 'Esto solo lo puede hacer el encargado.'], [/JWT|^inicia sesión/i, 'La sesión ha caducado. Entra otra vez.'], [/Invalid login credentials/i, 'Correo o contraseña incorrectos.'],
  [/Token has expired or is invalid/i, 'El código no es correcto o ha caducado.'], [/rate limit|too many|security purposes/i, 'Hay mucha gente a la vez. Prueba sin wifi o más tarde.'], [/validate email|email address .*invalid/i, 'Ese correo no está bien escrito.'], [/duplicate key/i, 'Ese dato ya existe.'], [/foreign key/i, 'No se puede: se está usando en otro sitio.'], [/permission denied|row-level security/i, 'No tienes permiso para esto.'],
  [/violates|invalid input|out of range|too long/i, 'Hay algo que no está bien escrito. Revísalo.']];

const Api = {
  ses: null,
  guardada() { try { return JSON.parse(localStorage.getItem(SKEY)); } catch (e) { return null; } },
  load() { return (this.ses = this.guardada()); },
  save(s) {
    if (s && s.expires_in) s.expires_at = Math.floor(Date.now() / 1000) + s.expires_in; // con el reloj de este aparato, que puede no ir en hora
    this.ses = s; try { s ? localStorage.setItem(SKEY, JSON.stringify(s)) : localStorage.removeItem(SKEY); } catch (e) {}
  },
  headers(extra) {
    const h = { apikey: CFG.anonKey, 'Content-Type': 'application/json' };
    h.Authorization = 'Bearer ' + (this.ses ? this.ses.access_token : CFG.anonKey);
    return Object.assign(h, extra || {});
  },
  // Una petición. No lanza nada: dice qué han contestado, o que no ha llegado (estado 0)
  async pide(method, path, body, extra) {
    try {
      const r = await fetch(CFG.url + path, { method, headers: this.headers(extra), body: body == null ? undefined : JSON.stringify(body), signal: plazo(/\/admin_(recuperar|copia_ahora|meter_copia)$/.test(path) ? 300000 : path.startsWith('/functions/') ? 45000 : 15000) }), txt = await r.text();
      let d = null; try { d = txt ? JSON.parse(txt) : null; } catch (e) { if (r.ok) return { estado: 0 }; } // un wifi que pide entrar contesta con su página
      return { ok: r.ok, estado: r.status, d };
    } catch (e) { return { estado: 0 }; }
  },
  async req(method, path, body, extra) {
    const entrando = path.startsWith('/auth/'); if (!entrando) await this.refreshIfNeeded();
    const con = this.ses, t = Date.now(), otra = () => this.pide(method, path, body, extra); let x = await otra();
    if ((!x.estado || x.estado >= 500) && (method === 'GET' || SOLO_MIRA.test(path)) && Date.now() - t < 4000) { await new Promise((ok) => setTimeout(ok, 600)); x = await otra(); }
    if (x.estado === 401 && con && !entrando) { // la sesión no vale: no se ha hecho nada, así que se renueva y se repite
      if (this.ses === con) await this.refreshIfNeeded(true); if (this.ses === con) throw falla(SIN_RED, true);
      if (this.ses) { x = await otra(); if (x.estado === 401 && !path.startsWith('/functions/')) this.save(null); }
    }
    if (x.ok) return x.d; if (!x.estado || x.estado >= 500) throw falla(x.estado ? NO_VA : SIN_RED, true);
    const d = x.d || {}; throw falla(this.traducir(String(d.message || d.msg || d.error_description || d.error || ''), d));
  },
  traducir(m, d) {
    const t = DICHO.find(([x]) => x.test(m)); if (t) return t[1]; if (!m || (d && d.code && d.code !== 'P0001')) return 'No se ha podido hacer. Prueba otra vez.';
    return m.charAt(0).toUpperCase() + m.slice(1);
  },
  // Renueva la sesión una sola vez, aunque lo pidan varias llamadas o dos pestañas a la vez: cada renovación gasta la anterior. Si falla la red, la sesión se queda como está
  refreshIfNeeded(ya) {
    const s = this.ses, vale = (x) => x.expires_at * 1000 > Date.now() + 60000; if (!s || (!ya && (!s.expires_at || vale(s)))) return null;
    const otra = () => { const g = this.guardada(); return g && g.user && s.user && g.user.id === s.user.id && g.access_token !== s.access_token && vale(g) ? g : null; };
    const pide = async () => {
      if (otra()) { this.ses = otra(); return; }
      const r = await fetch(CFG.url + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { apikey: CFG.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: s.refresh_token }), signal: plazo(12000) });
      if (r.ok) this.save(await r.json()); else if ([400, 401, 403].includes(r.status)) { if (otra()) this.ses = otra(); else this.save(null); }
    };
    return this.renueva || (this.renueva = (async () => { try { await (navigator.locks ? navigator.locks.request(SKEY, { signal: plazo(8000) }, pide) : pide()); } catch (e) {} finally { this.renueva = null; } })());
  },
  // ---- Auth ----
  async entrarAnonimo() { const s = await this.req('POST', '/auth/v1/signup', { data: {} }); this.save(s); return s; },
  async enviarCodigo(email) { return this.req('POST', '/auth/v1/otp', { email, create_user: true }); },
  async verificarCodigo(email, token) { const s = await this.req('POST', '/auth/v1/verify', { type: 'email', email, token }); this.save(s); return s; },
  async entrarPassword(email, password) { const s = await this.req('POST', '/auth/v1/token?grant_type=password', { email, password }); this.save(s); return s; },
  // Sale al momento, haya internet o no, y solo en este aparato: si no, al salir en el móvil se cerraba también la tableta de la tienda
  async salir() { if (this.ses) { const h = this.headers(), sal = (mas) => fetch(CFG.url + '/auth/v1/logout?scope=local', { method: 'POST', headers: h, ...mas }); sal({ keepalive: true }).catch(() => sal()).catch(() => {}); } this.save(null); },
  // ---- Datos ----
  rpc(fn, args) { return this.req('POST', '/rest/v1/rpc/' + fn, args || {}); },
  sel(tabla, query) { return this.req('GET', '/rest/v1/' + tabla + '?' + (query || 'select=*')); },
  ins(tabla, fila) { return this.req('POST', '/rest/v1/' + tabla, fila, { Prefer: 'return=representation' }); },
  upd(tabla, filtro, cambios) { return this.req('PATCH', '/rest/v1/' + tabla + '?' + filtro, cambios, { Prefer: 'return=representation' }); },
  del(tabla, filtro) { return this.req('DELETE', '/rest/v1/' + tabla + '?' + filtro); },
  async subirFoto(file) {
    await this.refreshIfNeeded(); if (!this.ses) throw falla('La sesión ha caducado. Entra otra vez.');
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, ''), path = Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext; let r;
    try { r = await fetch(CFG.url + '/storage/v1/object/fotos/' + path, { method: 'POST', headers: { apikey: CFG.anonKey, Authorization: 'Bearer ' + this.ses.access_token, 'Content-Type': file.type || 'image/jpeg' }, body: file, signal: plazo(60000) }); } catch (e) { throw falla(SIN_RED, true); }
    if (!r.ok) throw falla(r.status === 413 ? 'La foto pesa demasiado. Elige otra.' : 'No se ha podido subir la foto. Prueba otra vez.');
    return CFG.url + '/storage/v1/object/public/fotos/' + path;
  }
};
Api.load();

/* ---- utilidades de pantalla comunes ---- */
const $ = (s, el) => (el || document).querySelector(s), $$ = (s, el) => [...(el || document).querySelectorAll(s)];
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = (cent) => ((cent || 0) / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.') + '\u00a0€'; // 1.234,50 €, y pegado: el precio nunca se parte en dos líneas
const num = (n) => Number(n || 0).toLocaleString('es-ES');
const fecha = (f) => f ? new Date(f).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric' }) : ''; // la hora de la tienda, esté el móvil donde esté
const fechaHora = (f) => f ? new Date(f).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', ...(new Date(f).getFullYear() !== new Date().getFullYear() && { year: '2-digit' }), hour: '2-digit', minute: '2-digit' }) : ''; // el año, solo si no es este
function toast(t, mal) { let e = $('#toast'); if (!e) { e = document.createElement('div'); e.id = 'toast'; e.setAttribute('role', 'status'); document.body.appendChild(e); } e.textContent = t; e.className = (mal ? 'mal on' : 'on') + ($('#mod.on') ? ' alto' : ''); clearTimeout(e._t); e._t = setTimeout(() => e.className = '', Math.max(3200, String(t).length * 75)); } // lo largo, más rato: hay quien lee despacio
function modal(html) { let m = $('#mod'); if (!m) { m = document.createElement('div'); m.id = 'mod'; m.innerHTML = '<div class="sheet" role="dialog" aria-modal="true" tabindex="-1"></div>'; document.body.appendChild(m); m.addEventListener('click', (e) => { if (e.target === m) cerrarModal(); }); } if (!m.classList.contains('on')) m.antes = document.activeElement; $('.sheet', m).innerHTML = html; const h = $('h2,h3', m); if (h) $('.sheet', m).setAttribute('aria-label', h.textContent); m.classList.add('on'); Capas.abre(); $('.sheet', m).focus({ preventScroll: true }); m.scrollTop = $('.sheet', m).scrollTop = 0; return $('.sheet', m); }
function cerrarModal() { const m = $('#mod'); if (m) { m.classList.remove('on'); $('.sheet', m).innerHTML = ''; const a = m.antes; m.antes = null; if (a && a.isConnected && a !== document.body) a.focus({ preventScroll: true }); Capas.cierra(); } }
/* Lo que se abre encima (una ventana, el código, la cámara) deja una marca en el historial. Así el botón de atrás del móvil cierra eso y nada más: sin la marca, se llevaba al cliente a otra pantalla o lo echaba de la app. Solo en las apps de los clientes: Gestión lleva su propia cuenta de las pantallas. */
const Capas = {
  L: [['#cam:not([hidden])', () => Camara.cierra()], ['#codigo:not([hidden])', () => Club.cierraCodigo()], ['#mod.on', () => cerrarModal()]], yendo: 0, luego: null, // de arriba abajo: atrás cierra la primera
  arriba() { return this.L.find(([s]) => $(s)); }, marca: () => !!(history.state || {}).capa,
  abre() { if (typeof Club !== 'undefined' && !this.yendo && !this.marca()) history.pushState({ ...history.state, capa: 1 }, ''); },
  cierra() { setTimeout(() => { if (!this.yendo && this.marca() && !this.arriba()) this.atras(); }); }, // un momento después: puede que se abra otra o que se cambie de pantalla
  atras() { this.yendo = setTimeout(() => this.llega(), 600); history.back(); },
  llega() { clearTimeout(this.yendo); this.yendo = 0; const f = this.luego; this.luego = null; if (f) f(); if (this.arriba()) this.abre(); },
  tras(f) { if (this.yendo) this.luego = f; else f(); }, // cambiar de pantalla mientras el historial vuelve dejaría al cliente en la de antes
  vuelta() { if (this.yendo) return this.llega(); const c = this.arriba(); if (this.marca()) { if (!c) this.atras(); } else if (c) { c[1](); if (this.arriba()) this.abre(); } }
};
if (Capas.marca()) history.replaceState({ ...history.state, capa: 0 }, ''); // se ha recargado con algo abierto: ya no lo está
addEventListener('popstate', () => Capas.vuelta());
async function seguro(fn, btn) { if (btn) btn.disabled = true; try { return await fn(); } catch (e) { const nuestro = e.name === 'Error'; if (!nuestro) console.error(e); toast(nuestro ? e.message : 'Algo ha fallado. Prueba otra vez.', true); } finally { if (btn) btn.disabled = false; } }

/* ---- Código de barras Code 128 (mismo formato que las tarjetas de plástico) ---- */
const C128 = ['11011001100','11001101100','11001100110','10010011000','10010001100','10001001100','10011001000','10011000100','10001100100','11001001000','11001000100','11000100100','10110011100','10011011100','10011001110','10111001100','10011101100','10011100110','11001110010','11001011100','11001001110','11011100100','11001110100','11101101110','11101001100','11100101100','11100100110','11101100100','11100110100','11100110010','11011011000','11011000110','11000110110','10100011000','10001011000','10001000110','10110001000','10001101000','10001100010','11010001000','11000101000','11000100010','10110111000','10110001110','10001101110','10111011000','10111000110','10001110110','11101110110','11010001110','11000101110','11011101000','11011100010','11011101110','11101011000','11101000110','11100010110','11101101000','11101100010','11100011010','11101111010','11001000010','11110001010','10100110000','10100001100','10010110000','10010000110','10000101100','10000100110','10110010000','10110000100','10011010000','10011000010','10000110100','10000110010','11000010010','11001010000','11110111010','11000010100','10001111010','10100111100','10010111100','10010011110','10111100100','10011110100','10011110010','11110100100','11110010100','11110010010','11011011110','11011110110','11110110110','10101111000','10100011110','10001011110','10111101000','10111100010','11110101000','11110100010','10111011110','10111101110','11101011110','11110101110','11010000100','11010010000','11010011100'];
function codigoBarrasSVG(code) {
  const v = /^\d+$/.test(code) ? [105] : [104, ...[...code].map((x) => x.charCodeAt(0) - 32)]; // cifras de dos en dos; con letras (los premios), una a una
  if (v[0] === 105) { for (let i = 0; i + 1 < code.length; i += 2) v.push(+code.substr(i, 2));
    if (code.length % 2) { v.push(100); v.push(code.charCodeAt(code.length - 1) - 32); } }
  let ck = v[0]; for (let i = 1; i < v.length; i++) ck += v[i] * i; v.push(ck % 103);
  const bits = v.map((x) => C128[x]).join('') + '1100011101011', q = 12, W = bits.length + 2 * q, H = 60;
  let r = ''; for (let i = 0; i < bits.length; i++) if (bits[i] === '1') r += `<rect x="${q + i}" y="2" width="1" height="${H}"/>`;
  return `<svg viewBox="0 0 ${W} ${H + 18}" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" role="img" aria-label="Código ${code}"><g fill="#111">${r}</g><text x="${W / 2}" y="${H + 15}" text-anchor="middle" font-family="monospace" font-size="11" font-weight="700" letter-spacing="1.5" fill="#111">${code}</text></svg>`;
}
