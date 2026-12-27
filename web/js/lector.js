/* Leer un QR con la cámara. leerQR(titulo, valida) devuelve el texto leído, o null si se cierra la cámara.
   Si no se puede abrir, lo dice en un aviso o, si se le da, llama a aMano(por qué) para que se pueda escribir el número.
   Usa el lector propio del móvil si lo tiene (Android) y, si no, el que va en js/lector (iPhone). */
const Camara = {
  flujo: null, fin: null, antes: null,
  async lector() {
    if ('BarcodeDetector' in window) try { if ((await BarcodeDetector.getSupportedFormats()).includes('qr_code')) { const d = new BarcodeDetector({ formats: ['qr_code'] }); return async (v) => ((await d.detect(v))[0] || {}).rawValue; } } catch (e) {}
    if (!window.ZXingWASM) await new Promise((si, no) => { const s = document.createElement('script'); s.src = 'js/lector/zxing.js'; s.onload = si; s.onerror = () => { s.remove(); no(new Error('red')); }; document.head.append(s); });
    ZXingWASM.prepareZXingModule({ overrides: { locateFile: (p) => new URL('js/lector/' + p, location.href).href } });
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
    return async (v) => { const f = Math.min(1, 1280 / v.videoWidth); c.width = v.videoWidth * f; c.height = v.videoHeight * f; g.drawImage(v, 0, 0, c.width, c.height);
      return ((await ZXingWASM.readBarcodes(g.getImageData(0, 0, c.width, c.height), { formats: ['QRCode'], tryHarder: true, maxNumberOfSymbols: 1 }))[0] || {}).text; };
  },
  cierra(valor) {
    if (this.flujo) this.flujo.getTracks().forEach((t) => t.stop()); this.flujo = null;
    const c = $('#cam'); if (c) { c.hidden = true; $('video', c).srcObject = null; }
    const f = this.fin, a = this.antes; this.fin = this.antes = null; if (a && a.isConnected) a.focus({ preventScroll: true }); if (f) f(valor || null); Capas.cierra();
  }
};
function leerQR(titulo, valida, aMano) {
  let c = $('#cam');
  // el pie lleva aquí su sitio y no la clase .pie: en el Kebab es la barra blanca del pedido, y salía partido
  if (!c) { c = document.createElement('div'); c.id = 'cam'; c.hidden = true; c.setAttribute('role', 'dialog'); c.setAttribute('aria-modal', 'true'); c.innerHTML = '<video playsinline muted></video><div class="marco"></div><div style="position:absolute;left:0;right:0;bottom:0;padding:20px 20px calc(24px + env(safe-area-inset-bottom));background:rgba(0,0,0,.6);color:#fff;font-size:20px;text-align:center"><div role="status"></div><button class="cta">Cerrar la cámara</button></div>'; document.body.append(c); $('button', c).onclick = () => Camara.cierra(); }
  if (!c.hidden) return Promise.resolve(null);
  const v = $('video', c), t = $('[role=status]', c); Camara.antes = document.activeElement; c.setAttribute('aria-label', titulo); c.hidden = false; Capas.abre(); t.textContent = 'Abriendo la cámara…'; $('button', c).focus();
  return new Promise((fin) => { Camara.fin = fin; (async () => {
    try {
      if (!navigator.mediaDevices) throw new Error();
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      if (c.hidden) { s.getTracks().forEach((x) => x.stop()); return; }
      Camara.flujo = s; v.srcObject = s; await v.play(); const lee = await Camara.lector(); t.textContent = titulo;
      while (Camara.flujo === s) {
        const x = v.videoWidth ? await lee(v) : '';
        if (x && Camara.flujo === s) { try { const bien = valida ? valida(x) : x; return Camara.cierra(bien); } catch (e) { t.textContent = e.message; } }
        await new Promise((r) => setTimeout(r, 120));
      }
    } catch (e) {
      if (c.hidden) return; // la ha cerrado la persona
      Camara.cierra(); const por = e.name === 'NotAllowedError' ? 'Falta dar permiso a la cámara. También puedes escribir el número.' : 'No se ha podido abrir la cámara. Escribe el número.'; if (aMano) aMano(por); else toast(por, true);
    }
  })(); });
}
document.addEventListener('visibilitychange', () => { if (document.hidden) Camara.cierra(); });
// Escape cierra la cámara y nada más de lo que haya debajo; el tabulador no se escapa a la página tapada
document.addEventListener('keydown', (e) => { if (!Camara.fin || !['Escape', 'Tab'].includes(e.key)) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.key === 'Escape') Camara.cierra(); else $('#cam button').focus(); }, true);
