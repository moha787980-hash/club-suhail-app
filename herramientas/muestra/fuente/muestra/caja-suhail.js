/* La caja de la muestra es Caja Suhail 14.6, la de siempre. Aquí va lo poco que cambia: se entra sin PIN, no guarda nada
   y le contesta la base de datos de la muestra (marco.js) en lugar del servidor. */
document.documentElement.dataset.theme = 'light';
document.write(`<style>
  .tools{scrollbar-width:none}
  @media(max-width:700px){.top .tbx,.top .gest,.top [data-go=logout],.tools,.status{display:none!important}.shell{min-height:0!important}}
  @media(max-width:1500px){.actions{display:grid!important;grid-auto-flow:row!important;grid-template-columns:repeat(7,minmax(0,1fr))!important}}
</style>`);

const CajaMuestra = {
  productos: JSON.parse(window.name || '{}').productos || [],                                // los de las cinco ofertas, a su precio: los saca de la base el montador
  ordenes: { mira() {} },                                                                    // la caja las cambia por las suyas cuando ha arrancado
  prepara(s, uid) {
    s.users = [{ id: 'u1', name: 'CAJA', pin: '0000', role: 'encargado' }]; s.setupHide = true;
    const a = s.settings;
    a.clubOnline = { on: true, url: 'https://servidor-de-prueba', caja: 'super-caja-1', clave: 'de-prueba' };
    a.tarjetas = { ...a.tarjetas, on: true }; a.openCount = false; a.autoPrint = false; a.autoLock = 0; a.fullscreen = false;
    for (const k of ['mobile', 'wapp', 'cnt', 'alerts']) if (a[k]) a[k] = { ...a[k], on: false, topic: '', key: '' };
    const como = s.products.find((p) => p.type === 'unit' && p.price > 0);
    for (const { code, name, price, iva } of this.productos) {
      s.products.push({ ...JSON.parse(JSON.stringify(como)), id: uid(), code, name, price, iva, stock: 50, min: 0, img: '', quick: false, cold: 0, exp: '', supplier: '', cost: 0, perfu: undefined });
    }
    return s;
  },
  cuenta: (carrito) => parent.postMessage({ muestra: 'carrito', carrito }, '*'),
  lista: () => parent.postMessage({ muestra: 'caja' }, '*'),
};
