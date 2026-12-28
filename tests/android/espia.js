/* Va dentro de las páginas solo en la prueba de Android: le cuenta al servidor los errores y cuándo ofrece Chrome poner la app, que desde fuera no se sabe */
(function () {
  var toques = 0, t = function () { return Math.round(performance.now() / 100) / 10 + ' s y ' + toques + ' toques'; };
  function di(x) { try { var r = new XMLHttpRequest(); r.open('POST', '/apunta'); r.setRequestHeader('Content-Type', 'text/plain'); r.send(location.host + location.pathname + location.hash + ' · ' + x); } catch (e) {} }
  addEventListener('error', function (e) { di('ERROR ' + (e.message || 'no se ha podido cargar ' + ((e.target && (e.target.src || e.target.href)) || '?')) + ' ' + (e.filename || '') + ':' + (e.lineno || '')); }, true);
  addEventListener('unhandledrejection', function (e) { var r = e.reason; di('ERROR promesa ' + ((r && (r.name + ': ' + r.message)) || r)); });
  ['error', 'warn'].forEach(function (k) { var f = console[k]; console[k] = function () { di((k === 'error' ? 'ERROR ' : 'AVISO ') + 'consola ' + [].slice.call(arguments).join(' ')); f.apply(console, arguments); }; });
  addEventListener('beforeinstallprompt', function (e) { di('OFRECE poner la app a los ' + t() + ' (' + (e.platforms || []).join() + ')'); e.userChoice.then(function (r) { di('ELIGE ' + r.outcome + ' ' + r.platform); }); });
  addEventListener('appinstalled', function () { di('PUESTA a los ' + t()); });
  addEventListener('pointerdown', function (e) { if (e.isTrusted) toques++; }, true);
  var modo = ['standalone', 'minimal-ui', 'fullscreen', 'browser'].filter(function (m) { return matchMedia('(display-mode:' + m + ')').matches; }).join();
  di('ABRE ' + navigator.userAgent + ' · segura ' + window.isSecureContext + ' · ' + modo + ' · ' + innerWidth + 'x' + innerHeight + ' a ' + devicePixelRatio + ' · oscuro ' + matchMedia('(prefers-color-scheme:dark)').matches + ' · viene de ' + (document.referrer || 'nada'));
  if ('serviceWorker' in navigator) navigator.serviceWorker.ready.then(function () { di('GUARDADA para abrir sin internet a los ' + t()); });
})();
