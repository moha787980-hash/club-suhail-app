/* Guardar la tarjeta en el móvil sin instalar nada. La usan las dos apps.
   Safari borra lo que guarda una web cuando pasan 7 días sin abrirla, y el cliente se quedaría sin tarjeta. Por eso se la lleva a sus fotos: ahí no se borra, se ve sin internet y dice cómo volver a entrar.
   Las pantallas solo llaman a Cartera.boton(número, nombre). Lo que sale depende del móvil: compartir la foto (iPhone), poner la app (Android, si el navegador lo ofrece) o descargarla. */
const Cartera = {
  F: new Map(), // las fotos ya hechas, para no repetirlas
  ya: new Map(), puso: false, // las que ya se ha llevado, y dónde están, y si acaba de poner la app. Se queda escrito donde estaba el botón: con un aviso que se va solo no se sabe si ya está

  // ---- en qué móvil está ----
  get apple() { const u = navigator.userAgent; return /iP(hone|ad|od)/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1); }, // el iPad dice que es un Mac
  get android() { return /Android/.test(navigator.userAgent); },
  get marco() { return window !== window.top; }, // la muestra va dentro de otra página: ahí el navegador no deja ni compartir ni descargar
  get puesta() { return !this.marco && !!(window.Capacitor || navigator.standalone || matchMedia('(display-mode:standalone)').matches || /^android-app:\/\/es\.suhail\./.test(document.referrer)); }, // la app ya está con las demás del móvil: no se borra. Un Chrome viejo no dice que está puesta, pero sí que la abre la de Google Play
  comparte(a) { try { return !this.marco && !!navigator.share && navigator.canShare({ files: [a] }); } catch (e) { return false; } },

  // ---- los botones ----
  // Vacío si no hay número o si la app ya está puesta en el móvil. La foto se empieza a hacer aquí: Safari solo deja compartir justo al tocar, sin esperar a nada
  boton(numero, nombre) { if (!numero || this.puesta) return ''; this.hace(numero, nombre || ''); return `<div class="guarda" data-n="${esc(numero)}" data-de="${esc(nombre || '')}">${this.botones(numero, nombre || '')}</div>`; },
  botones(n, de) {
    const W = (/^96[23]/.test(n) && CFG.wallet) || {}, cual = W.apple && /iP(hone|od)/.test(navigator.userAgent) ? 'apple' : W.google && this.android ? 'google' : ''; // el botón oficial, el día que haya cuenta en Apple o en Google (config.js)
    const quien = de.normalize('NFC').replace(/[^\p{L}\p{M} .'’-]/gu, '').replace(/\.(?=\p{L}{2})/gu, '. ').replace(/^[^\p{L}]+/u, '').trim().slice(0, 60); // en la cartera el nombre solo puede llevar letras (supabase/functions/cartera): con un número o un dibujo no la daría
    const antes = cual ? `<a class="oficial" href="${esc(`${CFG.url}/functions/v1/cartera?en=${cual}&n=${n}&de=${encodeURIComponent(quien)}`)}"><img src="img/wallet-${cual}.svg" alt="${cual === 'apple' ? 'Añadir a Cartera de Apple' : 'Añadir a la Cartera de Google'}"></a>`
      : this.android && Club.instalar ? '<button class="cta" data-instala>Poner la app en mi móvil</button>' : '';
    const foto = this.ya.get(n), ya = foto || this.dicho, menu = !antes && !ya && this.apple && this.comparte(new File([''], 'a.png', { type: 'image/png' }));
    return `${antes}${ya ? `<p class="hecho" role="status">${ya}</p>` : ''}<button class="cta${antes || ya ? ' dos' : ''}" data-cartera>${foto ? 'Guardarla otra vez' : antes || ya ? 'Guardar una foto de la tarjeta' : this.apple || this.android ? 'Guardar en mi móvil' : 'Descargar mi tarjeta'}</button>${menu ? '<p class="info">Después toca «Guardar imagen».</p>' : ''}`;
  },
  get dicho() { return this.puso ? `«${CLUB.club === 'kebab' ? 'Kebab' : 'Club'} Suhail» está con las demás aplicaciones. Si el móvil pregunta, toca «Añadir».` : ''; }, // el nombre es el que lleva debajo del icono (manifest). Chrome dice que ya está antes de que Android haga su segunda pregunta: sin «Añadir» no queda nada
  // Quien aún no tiene tarjeta también puede poner la app: el botón y, cuando la ha puesto, dónde está
  suelto(clase) { return Club.instalar ? `<button class="cta ${clase}" data-instala>Poner la app en mi móvil</button>` : this.dicho && `<div class="guarda"><p class="hecho" role="status">${this.dicho}</p></div>`; },
  // El aviso de instalar llega cuando quiere, y al guardarla se dice ahí mismo: los botones que ya están en una ventana cambian solos
  cambia() { for (const g of $$('#mod .guarda')) redibuja(g, this.botones(g.dataset.n, g.dataset.de)); },

  // ---- al tocar ----
  async guarda(b) {
    const { n, de } = b.closest('.guarda').dataset, f = this.hace(n, de), hoja = b.closest('#codigo'); let a = f.archivo; // si ya está hecha no se espera nada
    const hecho = (t) => { this.ya.set(n, t); Club.pinta(); this.cambia(); if (hoja) toast(t); }; // en «Mi código» no cabe escrito
    if (!a) try { a = await f.lista; } catch (e) { throw new Error('No se ha podido hacer la foto. Haz una captura de pantalla de tu código.'); }
    if (this.apple && this.comparte(a)) try { await navigator.share({ files: [a] }); return hecho('Hecho. Si has tocado «Guardar imagen», está en tus fotos.'); } catch (e) { if (/Abort|InvalidState/.test(e.name)) return; } // también la puede haber mandado por WhatsApp, y eso no lo dice el móvil. Si falla con uno de esos dos, ha cerrado el menú o ya estaba abierto
    if (this.marco || this.apple || /; wv\)/.test(navigator.userAgent)) return this.enGrande(a); // dentro de otra app (Facebook, Instagram) tampoco se descarga nada
    const l = document.createElement('a'), u = URL.createObjectURL(a); l.href = u; l.download = a.name; document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 6e4);
    hecho('Búscala en Descargas. Si no está, guárdala otra vez.'); // el móvil no dice si se ha guardado: sin permiso (Android 9) no queda nada
  },
  // Lo que funciona en cualquier sitio: la foto a la vista y el dedo encima
  async enGrande(a) {
    const u = await new Promise((si, no) => { const r = new FileReader(); r.onload = () => si(r.result); r.onerror = no; r.readAsDataURL(a); });
    modal(`<h3>Guarda tu tarjeta</h3><p>${this.apple ? 'Mantén el dedo encima y toca «Guardar en Fotos».' : this.android ? 'Mantén el dedo encima y toca «Descargar imagen». Si no sale nada, haz una captura de pantalla.' : 'Pulsa encima con el botón derecho y elige «Guardar imagen».'}</p><img class="lafoto" src="${u}" alt="Foto de tu tarjeta" width="1080" height="1620"><button class="cta dos" onclick="cerrarModal()">Cerrar</button>`);
  },

  // ---- la foto: con el código en negro sobre blanco para que lo lea cualquier lector. Arriba, el logo, o la cabecera que traiga la app (CLUB.cabeza) ----
  hace(n, de) {
    const llave = Club.yo && Club.yo.tarjeta === n ? Club.llave : '', k = [n, de, llave].join('|'); let f = this.F.get(k); if (f) return f;
    this.F.set(k, f = { archivo: null }); f.lista = this.dibuja(n, de, llave).then((b) => (f.archivo = new File([b], `tarjeta-${CLUB.club}-suhail.png`, { type: 'image/png' })));
    f.lista.catch(() => this.F.delete(k)); return f;
  },
  async dibuja(n, de, llave, sinLogo) {
    const kebab = CLUB.club === 'kebab', letra = getComputedStyle(document.body).fontFamily, c = document.createElement('canvas'), x = c.getContext('2d'), W = c.width = 1080, H = c.height = 1620;
    const logo = sinLogo ? null : await new Promise((si) => { const i = new Image(); i.onload = () => si(i.naturalWidth > 9 ? i : null); i.onerror = () => si(null); i.src = kebab ? 'img/logo-kebab.webp' : 'img/logo-super.svg'; });
    await Promise.race([Promise.all([800, 600].map((p) => document.fonts.load(`${p} 50px ${letra}`))), new Promise((si) => setTimeout(si, 3000))]).catch(() => {}); // la letra de la app; si no llega, vale la del móvil
    const pone = (t, y, px, peso) => { do x.font = `${peso} ${px}px ${letra}`; while (x.measureText(t).width > W - 100 && (px -= 2) > 20); x.fillText(t, W / 2, y); };
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.fillStyle = '#111'; x.textAlign = 'center';
    if (CLUB.cabeza) CLUB.cabeza(x, W, logo); else if (logo) x.drawImage(logo, W / 2 - 188, 44, 376, Math.round(376 * logo.naturalHeight / logo.naturalWidth)); else pone(CLUB.nombre, 200, 72, 800);
    x.fillStyle = '#111';
    if (de) pone(de, 362, 62, 800);
    // el QR (con sus 4 cuadros de margen) y las barras son los mismos de la app, punto por punto y en píxeles enteros: así no salen bordes grises
    const m = kebab ? 32 : 26, qx = (W - 29 * m) / 2, qy = 326; codigoQRSVG(n).replace(/M(\d+) (\d+)h1/g, (_, a, b) => x.fillRect(qx + a * m, qy + b * m, m, m));
    pone(separa(n), qy + 29 * m + 44, 60, 600);
    if (CLUB.barras) { const s = codigoBarrasSVG(n), bx = Math.round((W - 7 * /viewBox="0 0 (\d+)/.exec(s)[1]) / 2); s.replace(/<rect x="(\d+)"/g, (_, a) => x.fillRect(bx + a * 7, 1158, 7, 164)); }
    pone(kebab ? 'Pásala por el lector del kiosco' : 'Enséñala al pagar y suma puntos', 1418, 62, 800);
    const sitio = `clubsuhail.com${kebab ? '/kebab.html' : ''}`; x.fillStyle = '#444';
    if (llave) { pone(`Para volver a entrar en ${sitio}:`, 1498, 40, 600); pone(`tu teléfono y estas 4 cifras, ${llave}`, 1556, 40, 600); } else if (!kebab) { pone(`Para volver a entrar en ${sitio},`, 1498, 40, 600); pone('pide un código en caja', 1556, 40, 600); }
    try { return await new Promise((si, no) => c.toBlob((b) => (b ? si(b) : no(new Error('sin foto'))), 'image/png')); } catch (e) { if (logo) return this.dibuja(n, de, llave, true); throw e; } // en la muestra el logo cuenta como de otra página y el navegador no deja sacar la foto con él
  }
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-cartera]'); if (b) seguro(() => Cartera.guarda(b), b); });
