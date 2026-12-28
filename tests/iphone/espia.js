/* Va dentro de las páginas solo en la prueba del iPhone: le cuenta al servidor los errores y cómo se ve la página en Safari, que desde fuera no se sabe */
(function () {
  function di(t) { try { var x = new XMLHttpRequest(); x.open('POST', (window.ESPIA || '') + '/apunta'); x.setRequestHeader('Content-Type', 'text/plain'); x.send(location.pathname + location.hash + ' · ' + t); } catch (e) {} }
  addEventListener('error', function (e) { di('ERROR ' + (e.message || 'no se ha podido cargar ' + ((e.target && (e.target.src || e.target.href)) || '?')) + ' ' + (e.filename || '') + ':' + (e.lineno || '')); }, true);
  addEventListener('unhandledrejection', function (e) { var r = e.reason; di('ERROR promesa ' + ((r && (r.name + ': ' + r.message)) || r)); });
  ['error', 'warn'].forEach(function (k) { var f = console[k]; console[k] = function () { di((k === 'error' ? 'ERROR ' : 'AVISO ') + 'consola ' + [].slice.call(arguments).join(' ')); f.apply(console, arguments); }; });
  if (navigator.share) { var s = navigator.share.bind(navigator); try { Object.defineProperty(navigator, 'share', { configurable: true, value: function (d) { var f = d && d.files && d.files[0]; di('COMPARTE ' + (f ? f.name + ' ' + f.type + ' ' + f.size : JSON.stringify(d))); return s(d).then(function () { di('COMPARTIDO'); }, function (e) { di('NO COMPARTE ' + e.name + ': ' + e.message); throw e; }); } }); } catch (e) { di('AVISO no se puede mirar share: ' + e.message); } }
  function mira(cuando) { try {
    var v = window.visualViewport || {}, h = document.documentElement, mal = [], ve = function (e) { var r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.visibility !== 'hidden' && c.opacity !== '0' && r.bottom > 0 && r.top < innerHeight; };
    if (h.scrollWidth > innerWidth) mal.push('la página se sale por los lados: ' + h.scrollWidth + ' de ' + innerWidth);
    [].forEach.call(document.querySelectorAll('h1,h2,h3,.cta,.nav button,.boton,.tj b,.seg button'), function (e) { if (ve(e) && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') mal.push('cortado «' + (e.innerText || '').trim().slice(0, 30) + '» ' + e.scrollWidth + '>' + e.clientWidth); });
    [].forEach.call(document.images, function (i) { if (ve(i) && i.complete && !i.naturalWidth) mal.push('foto rota ' + i.src); });
    var n = document.querySelector('.nav'), t = n && n.getBoundingClientRect(), z = document.createElement('div'); z.style.cssText = 'position:fixed;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom);visibility:hidden'; document.body.appendChild(z); var q = getComputedStyle(z), seg = q.paddingTop + '/' + q.paddingBottom; z.remove();
    di(cuando + ' ventana ' + innerWidth + 'x' + innerHeight + ' visible ' + Math.round(v.width || 0) + 'x' + Math.round(v.height || 0) + ' márgenes ' + seg + (t && t.height ? ' menú ' + Math.round(t.top) + '-' + Math.round(t.bottom) : '') + ' letra ' + (document.fonts ? document.fonts.status + ' ' + document.fonts.size : '?') + (mal.length ? ' MAL ' + mal.join(' | ') : ' bien'));
  } catch (e) { di('AVISO no se puede medir: ' + e.message); } }
  di('ABRE ' + navigator.userAgent + ' · segura ' + window.isSecureContext + ' · comparte ' + !!navigator.share + ' · puesta ' + !!navigator.standalone);
  addEventListener('load', function () { setTimeout(function () { mira('al abrir'); }, 1500); if ('serviceWorker' in navigator) navigator.serviceWorker.ready.then(function () { di('GUARDADA para abrir sin internet'); }); });
  addEventListener('hashchange', function () { setTimeout(function () { mira('al cambiar'); }, 900); });
  addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('a,button,input,label'); di('toca «' + ((b && (b.innerText || b.getAttribute('aria-label') || b.id)) || e.target.tagName).trim().replace(/\s+/g, ' ').slice(0, 50) + '»'); setTimeout(function () { mira('después de tocar'); }, 900); }, true);
})();
