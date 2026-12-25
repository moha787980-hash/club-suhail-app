/* Club Suhail · conexión con Supabase (REST directo, sin librerías) */
const CFG = window.CLUB_CONFIG;
const SKEY = 'clubSuhail.sesion.' + (CFG.app || 'app');

const plazo = (ms) => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; }; // corta lo que tarda demasiado

const Api = {
  ses: null,
  load() { try { this.ses = JSON.parse(localStorage.getItem(SKEY)); } catch (e) { this.ses = null; } return this.ses; },
  save(s) { this.ses = s; try { s ? localStorage.setItem(SKEY, JSON.stringify(s)) : localStorage.removeItem(SKEY); } catch (e) {} },
  headers(extra) {
    const h = { apikey: CFG.anonKey, 'Content-Type': 'application/json' };
    h.Authorization = 'Bearer ' + (this.ses ? this.ses.access_token : CFG.anonKey);
    return Object.assign(h, extra || {});
  },
  async req(method, path, body, extra) {
    await this.refreshIfNeeded();
    let r;
    try { r = await fetch(CFG.url + path, { method, headers: this.headers(extra), body: body == null ? undefined : JSON.stringify(body), signal: plazo(15000) }); }
    catch (e) { throw Object.assign(new Error('No hay internet. Prueba otra vez.'), { red: true }); }
    const txt = await r.text(); let d = null; try { d = txt ? JSON.parse(txt) : null; } catch (e) { d = txt; }
    if (!r.ok) {
      const m = (d && (d.message || d.msg || d.error_description || d.error)) || ('Error ' + r.status);
      if (r.status === 401 && this.ses) this.save(null);
      throw Object.assign(new Error(r.status >= 500 ? 'Ahora no funciona. Prueba en un minuto.' : Api.traducir(String(m))), { red: r.status >= 500 });
    }
    return d;
  },
  traducir(m) {
    if (/JWT expired|invalid JWT/i.test(m)) return 'La sesión ha caducado. Entra otra vez.';
    if (/Invalid login credentials/i.test(m)) return 'Correo o contraseña incorrectos.';
    if (/Token has expired or is invalid/i.test(m)) return 'El código no es correcto o ha caducado.';
    if (/duplicate key/i.test(m)) return 'Ese dato ya existe.';
    return m.charAt(0).toUpperCase() + m.slice(1);
  },
  // Renueva la sesión una sola vez aunque lo pidan varias llamadas a la vez. Si falla la red, la sesión se queda como está.
  refreshIfNeeded() {
    const s = this.ses; if (!s || !s.expires_at || s.expires_at * 1000 > Date.now() + 60000) return null;
    return this.renueva || (this.renueva = (async () => {
      try {
        const r = await fetch(CFG.url + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { apikey: CFG.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: s.refresh_token }), signal: plazo(12000) });
        if (r.ok) this.save(await r.json()); else if ([400, 401, 403].includes(r.status)) this.save(null);
      } catch (e) {} finally { this.renueva = null; }
    })());
  },
  // ---- Auth ----
  async entrarAnonimo() { const s = await this.req('POST', '/auth/v1/signup', { data: {} }); this.save(s); return s; },
  async enviarCodigo(email) { return this.req('POST', '/auth/v1/otp', { email, create_user: true }); },
  async verificarCodigo(email, token) { const s = await this.req('POST', '/auth/v1/verify', { type: 'email', email, token }); this.save(s); return s; },
  async entrarPassword(email, password) { const s = await this.req('POST', '/auth/v1/token?grant_type=password', { email, password }); this.save(s); return s; },
  async salir() { try { await this.req('POST', '/auth/v1/logout'); } catch (e) {} this.save(null); },
  // ---- Datos ----
  rpc(fn, args) { return this.req('POST', '/rest/v1/rpc/' + fn, args || {}); },
  sel(tabla, query) { return this.req('GET', '/rest/v1/' + tabla + '?' + (query || 'select=*')); },
  ins(tabla, fila) { return this.req('POST', '/rest/v1/' + tabla, fila, { Prefer: 'return=representation' }); },
  upd(tabla, filtro, cambios) { return this.req('PATCH', '/rest/v1/' + tabla + '?' + filtro, cambios, { Prefer: 'return=representation' }); },
  del(tabla, filtro) { return this.req('DELETE', '/rest/v1/' + tabla + '?' + filtro); },
  async subirFoto(file) {
    await this.refreshIfNeeded();
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
    const r = await fetch(CFG.url + '/storage/v1/object/fotos/' + path, { method: 'POST', headers: { apikey: CFG.anonKey, Authorization: 'Bearer ' + this.ses.access_token, 'Content-Type': file.type || 'image/jpeg' }, body: file });
    if (!r.ok) throw new Error('No se pudo subir la foto');
    return CFG.url + '/storage/v1/object/public/fotos/' + path;
  }
};
Api.load();

/* ---- utilidades de pantalla comunes ---- */
const $ = (s, el) => (el || document).querySelector(s), $$ = (s, el) => [...(el || document).querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = (cent) => ((cent || 0) / 100).toFixed(2).replace('.', ',') + ' €';
const num = (n) => Number(n || 0).toLocaleString('es-ES');
const fecha = (f) => f ? new Date(f).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
const fechaHora = (f) => f ? new Date(f).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
function toast(t, mal) { let e = $('#toast'); if (!e) { e = document.createElement('div'); e.id = 'toast'; document.body.appendChild(e); } e.textContent = t; e.className = mal ? 'mal on' : 'on'; clearTimeout(e._t); e._t = setTimeout(() => e.className = '', 3200); }
function modal(html) { let m = $('#mod'); if (!m) { m = document.createElement('div'); m.id = 'mod'; m.innerHTML = '<div class="sheet" role="dialog" aria-modal="true" tabindex="-1"></div>'; document.body.appendChild(m); m.addEventListener('click', (e) => { if (e.target === m) cerrarModal(); }); } if (!m.classList.contains('on')) m.antes = document.activeElement; $('.sheet', m).innerHTML = html; const h = $('h2,h3', m); if (h) $('.sheet', m).setAttribute('aria-label', h.textContent); m.classList.add('on'); $('.sheet', m).focus({ preventScroll: true }); m.scrollTop = $('.sheet', m).scrollTop = 0; return $('.sheet', m); }
function cerrarModal() { const m = $('#mod'); if (m) { m.classList.remove('on'); $('.sheet', m).innerHTML = ''; const a = m.antes; m.antes = null; if (a && a.isConnected && a !== document.body) a.focus({ preventScroll: true }); } }
async function seguro(fn, btn) { if (btn) btn.disabled = true; try { return await fn(); } catch (e) { toast(e.message, true); } finally { if (btn) btn.disabled = false; } }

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
