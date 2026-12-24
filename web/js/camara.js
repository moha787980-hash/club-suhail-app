/* Leer con la cámara el QR de la tarjeta de plástico. Usa el lector del móvil si lo tiene (Android) y, si no, el de js/lector (iPhone). */
const Camara = {
  cam: null,
  async lector() {
    if ('BarcodeDetector' in window) try { if ((await BarcodeDetector.getSupportedFormats()).includes('qr_code')) { const d = new BarcodeDetector({ formats: ['qr_code'] }); return async (v) => ((await d.detect(v))[0] || {}).rawValue; } } catch (e) {}
    if (!window.ZXingWASM) await new Promise((si, no) => { const s = document.createElement('script'); s.src = 'js/lector/zxing.js'; s.onload = si; s.onerror = () => { s.remove(); no(new Error('red')); }; document.head.append(s); });
    ZXingWASM.prepareZXingModule({ overrides: { locateFile: (p) => new URL('js/lector/' + p, location.href).href } });
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
    return async (v) => { const f = Math.min(1, 1280 / v.videoWidth); c.width = v.videoWidth * f; c.height = v.videoHeight * f; g.drawImage(v, 0, 0, c.width, c.height);
      return ((await ZXingWASM.readBarcodes(g.getImageData(0, 0, c.width, c.height), { formats: ['QRCode'], tryHarder: true, maxNumberOfSymbols: 1 }))[0] || {}).text; };
  },
  // vale(texto) devuelve true cuando el código leído sirve
  async abre(vale) {
    let c = $('#cam');
    if (!c) { c = document.createElement('div'); c.id = 'cam'; c.hidden = true; c.innerHTML = '<video playsinline muted></video><div class="marco"></div><div class="pie"><p role="status"></p><button type="button" class="b blanco">Cerrar la cámara</button></div>'; document.body.append(c); $('button', c).onclick = () => this.cierra(); }
    if (!c.hidden) return;
    const v = $('video', c), t = $('[role=status]', c); c.hidden = false; t.textContent = 'Abriendo la cámara';
    try {
      if (!navigator.mediaDevices) throw new Error();
      const s = this.cam = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      if (c.hidden) return this.cierra();
      v.srcObject = s; await v.play(); const lee = await this.lector(); t.textContent = 'Pon el QR de la tarjeta dentro del cuadro';
      while (this.cam === s) {
        const x = v.videoWidth ? await lee(v) : '';
        if (x && this.cam === s) { if (vale(x)) return this.cierra(); t.textContent = 'Ese QR no es de una tarjeta del Kebab'; }
        await new Promise((r) => setTimeout(r, 120));
      }
    } catch (e) {
      if (c.hidden && !this.cam) return; // la ha cerrado el cliente
      this.cierra(); toast(e.name === 'NotAllowedError' ? 'Falta dar permiso a la cámara. También puedes escribir el número.' : 'No se ha podido abrir la cámara. Escribe el número.', true);
    }
  },
  cierra() { if (this.cam) this.cam.getTracks().forEach((t) => t.stop()); this.cam = null; const c = $('#cam'); if (c) { c.hidden = true; $('video', c).srcObject = null; } }
};
document.addEventListener('visibilitychange', () => { if (document.hidden) Camara.cierra(); });
