// Solo va en la app de iPhone: preparar.mjs lo mete al final de la página. Ahí la hora y la batería van encima de la app, que llega hasta arriba del todo, y hacen falta dos cosas que la web no necesita
(() => {
  const color = document.querySelector('meta[name=theme-color]'), barra = ((window.Capacitor || {}).Plugins || {}).StatusBar, tapa = document.createElement('i'); let era;
  tapa.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:16;height:env(safe-area-inset-top);pointer-events:none;transition:opacity .15s'; document.body.append(tapa);
  // 1. Una franja del color de arriba, para que lo que sube al bajar no se lea por detrás de la hora. Con la pantalla arriba del todo no sale, menos en un plato con la foto a hueco lleno: encima de ella la hora no se leería
  const franja = () => { const foto = document.querySelector('[data-en=plato] .fi-f'), llena = foto && foto.matches('.llena'), pasa = foto && !llena && foto.getBoundingClientRect().bottom > tapa.offsetHeight;
    tapa.style.background = pasa ? getComputedStyle(foto).backgroundColor : color.content; tapa.style.opacity = +(scrollY > 0 || llena); };
  // 2. La hora, en blanco donde arriba es rojo: lo dice el color que la página le da al navegador, menos en «Mi código» del súper, que tiene el suyo
  const hora = () => { franja(); const c = document.getElementById('codigo'), rojo = !/^#fff(fff)?$/i.test(color.content) || CLUB.club === 'supermercado' && c && !c.hidden; if (barra && rojo !== era) barra.setStyle({ style: (era = rojo) ? 'DARK' : 'LIGHT' }); };
  new MutationObserver(hora).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['content', 'hidden', 'data-en'] });
  addEventListener('scroll', franja, { passive: true }); hora(); setTimeout(() => { era = null; hora(); }, 1000); // otra vez: al acabar de abrirse la app, el iPhone la pone en negro
})();
