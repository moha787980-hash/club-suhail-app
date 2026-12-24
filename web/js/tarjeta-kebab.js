/* Tarjeta del Kebab en el móvil (página kebab.html). No tiene nada que ver con la del supermercado: su número empieza por 963.
   El número se guarda solo en este móvil y se enseña como QR para pasarlo por el lector del kiosco. Funciona sin internet y sin cuenta. */
const Kebab = {
  regla: ['Cada 10 €,', '1 € para ti'], // lo que gana el cliente. Es solo el texto: la cuenta la lleva HioPOS, así que se cambia en los dos sitios
  clave: 'clubSuhail.kebab', memoria: '', cam: null, alCambiar: null,
  get numero() { let n = this.memoria; try { n = localStorage.getItem(this.clave) || n; } catch (e) {} return /^963\d{10}$/.test(n) ? n : ''; },
  set numero(v) { this.memoria = v; try { v ? localStorage.setItem(this.clave, v) : localStorage.removeItem(this.clave); } catch (e) {} },

  // 963 + 9 cifras + la de control (la misma cuenta que un código EAN-13)
  comprueba(t) {
    const n = String(t || '').replace(/[\s.-]/g, ''), c = [...n.slice(0, 12)].reduce((s, x, i) => s + x * (i % 2 ? 3 : 1), 0);
    if (/^963\d{10}$/.test(n) && (c + +n[12]) % 10 === 0) return n;
    throw new Error('Ese número no es de una tarjeta del Kebab. Míralo debajo del QR.');
  },
  guarda(t) { this.numero = this.comprueba(t); this.cierra(); this.pinta(); if (this.alCambiar) this.alCambiar(); toast('Tarjeta guardada'); },

  pinta() { $$('[data-kebab]').forEach((e) => { e.innerHTML = this.html(); }); },
  html() {
    // en el iPhone, Safari borra lo guardado si pasan días sin abrir la web; desde la pantalla de inicio no
    const iphone = /iP(hone|ad|od)/.test(navigator.userAgent) && !navigator.standalone;
    const n = this.numero, antes = Date.now() < Date.UTC(2026, 11, 31, 23); // el Club del Kebab empieza el 1 de enero de 2027
    return n ? `<div class="qr">${codigoQRSVG(n)}<p>${n[0]} ${n.slice(1, 7)} ${n.slice(7)}</p></div>
      <p class="como">Pásala por el lector del kiosco al hacer tu pedido.<b>${this.regla.join(' ')}.${antes ? ' Empieza el 1 de enero.' : ''}</b></p>
      <button class="txt" data-kb="quitar">Quitar esta tarjeta</button>`
      : `<div class="panel alta"><div class="f"><p><span>${this.regla[0]}</span> <span>${this.regla[1]}</span></p><img src="img/kebab-corte.webp" alt=""></div><div class="b">
      <h2>Tu tarjeta, en el móvil</h2><p>Guárdala una vez y pásala por el lector del kiosco al hacer tu pedido.${antes ? ' Empieza el 1 de enero.' : ''}</p>
      <button class="cta red" data-kb="camara">Escanear el QR de la tarjeta</button>
      <label class="fld"><span>O escribe el número que hay debajo del QR</span><input data-kbn inputmode="numeric" autocomplete="off" maxlength="17" placeholder="9 630000 000000"></label>
      <button class="cta" data-kb="guardar">Guardar tarjeta</button>
      ${iphone ? '<p class="aviso">En iPhone, primero añade la app a la pantalla de inicio: Compartir y Añadir a pantalla de inicio. Ábrela desde ahí y guarda la tarjeta. Así no se borra.</p>' : ''}
      <p class="info">¿Aún no tienes tarjeta? Pídela en el Kebab.</p></div></div>`;
  },

  // ---- cámara: el lector propio del móvil si lo tiene (Android) y, si no, el que va en js/lector (iPhone) ----
  async lector() {
    if ('BarcodeDetector' in window) try { if ((await BarcodeDetector.getSupportedFormats()).includes('qr_code')) { const d = new BarcodeDetector({ formats: ['qr_code'] }); return async (v) => ((await d.detect(v))[0] || {}).rawValue; } } catch (e) {}
    if (!window.ZXingWASM) await new Promise((si, no) => { const s = document.createElement('script'); s.src = 'js/lector/zxing.js'; s.onload = si; s.onerror = () => { s.remove(); no(new Error('red')); }; document.head.append(s); });
    ZXingWASM.prepareZXingModule({ overrides: { locateFile: (p) => new URL('js/lector/' + p, location.href).href } });
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
    return async (v) => { const f = Math.min(1, 1280 / v.videoWidth); c.width = v.videoWidth * f; c.height = v.videoHeight * f; g.drawImage(v, 0, 0, c.width, c.height);
      return ((await ZXingWASM.readBarcodes(g.getImageData(0, 0, c.width, c.height), { formats: ['QRCode'], tryHarder: true, maxNumberOfSymbols: 1 }))[0] || {}).text; };
  },
  async camara() {
    let c = $('#cam');
    if (!c) { c = document.createElement('div'); c.id = 'cam'; c.hidden = true; c.innerHTML = '<video playsinline muted></video><div class="marco"></div><div class="pie"><div role="status"></div><button class="cta">Cerrar la cámara</button></div>'; document.body.append(c); $('button', c).onclick = () => this.cierra(); }
    if (!c.hidden) return;
    const v = $('video', c), t = $('[role=status]', c); c.hidden = false; t.textContent = 'Abriendo la cámara…';
    try {
      if (!navigator.mediaDevices) throw new Error();
      const s = this.cam = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      if (c.hidden) return this.cierra();
      v.srcObject = s; await v.play(); const lee = await this.lector(); t.textContent = 'Pon el QR de la tarjeta dentro del cuadro';
      while (this.cam === s) {
        const x = v.videoWidth ? await lee(v) : '';
        if (x && this.cam === s) { try { return this.guarda(x); } catch (e) { t.textContent = 'Ese QR no es de una tarjeta del Kebab'; } }
        await new Promise((r) => setTimeout(r, 120));
      }
    } catch (e) {
      if (c.hidden && !this.cam) return; // la ha cerrado el cliente
      this.cierra(); toast(e.name === 'NotAllowedError' ? 'Falta dar permiso a la cámara. También puedes escribir el número.' : 'No se ha podido abrir la cámara. Escribe el número.', true);
    }
  },
  cierra() { if (this.cam) this.cam.getTracks().forEach((t) => t.stop()); this.cam = null; const c = $('#cam'); if (c) { c.hidden = true; $('video', c).srcObject = null; } }
};
document.addEventListener('visibilitychange', () => { if (document.hidden) Kebab.cierra(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-kbn]')) $('[data-kb=guardar]', e.target.closest('[data-kebab]')).click(); });
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-kb]'); if (!b) return;
  if (b.dataset.kb === 'camara') Kebab.camara();
  if (b.dataset.kb === 'guardar') seguro(async () => Kebab.guarda($('[data-kbn]', b.closest('[data-kebab]')).value));
  if (b.dataset.kb === 'quitar') $('#ok', modal('<h3>¿Quitar la tarjeta?</h3><p class="info">Solo se quita de este móvil. No pierdes los puntos y la puedes volver a guardar cuando quieras.</p><button class="cta red" id="ok">Quitar</button><button class="cta ghost" onclick="cerrarModal()">Cancelar</button>')).onclick = () => { Kebab.numero = ''; cerrarModal(); Kebab.pinta(); if (Kebab.alCambiar) Kebab.alCambiar(); };
});
