// Guarda la app en el móvil: abre al momento con lo guardado y, por detrás, trae lo nuevo para la próxima vez.
// Los datos (puntos, premios…) se piden siempre al servidor; lo último visto lo guarda la propia página.
// La página, su estilo y su código se cambian siempre juntos: o llegan todos o se queda lo que había. Una página nueva con un código viejo no arranca.
const V='club-suhail-v20';
const COMUN=['css/app.css','js/config.js','js/api.js','js/qr.js','js/lector.js','js/club.js','js/cartera.js'];
// Cada app: su manifiesto, su página con lo suyo y las fotos que se ven arriba. Lo que la página cargue de más se guarda al usarlo
const APPS=[{m:'kebab.webmanifest',l:['kebab.html','css/pedir.css','js/catalogo.js','js/pedir.js','img/rubik.woff2'],f:['img/logo-kebab.webp','img/icon-kebab-192.png','img/k/kebabs.webp','img/k/box-pollo.webp']},
  {m:'manifest.webmanifest',l:['./','js/compra.js','img/mont.woff2'],f:['img/logo-super.webp','img/icon-192.png','img/puerta-super.webp','img/tienda-dentro.webp']}];
const limpia=u=>{const x=new URL(u,location.href);x.hash='';x.search='';x.pathname=x.pathname.replace(/index\.html$/,'');return x.href}; // «/» e «index.html» son la misma página
const PAGINAS=new Set(APPS.map(a=>limpia(a.l[0]))),CODIGO=new Set([...COMUN,...APPS.flatMap(a=>a.l)].map(limpia)),ALDIA={cache:'no-cache'},espera=t=>new Promise(r=>setTimeout(r,t));
// Cada móvil guarda solo la app que usa: se sabe por la página que abre o por el manifiesto que ya tenía guardado
async function suyas(pag){const hay=new Set([pag,...(await clients.matchAll({includeUncontrolled:true})).map(w=>limpia(w.url))]);
  for(const n of await caches.keys())for(const r of await(await caches.open(n)).keys())if(/\.webmanifest$/.test(r.url))hay.add(r.url);
  return APPS.filter(a=>hay.has(limpia(a.l[0]))||hay.has(limpia(a.m)))}
async function trae(pag){const c=await caches.open(V),L=[...COMUN];
  for(const a of await suyas(pag)){const r=await fetch(a.m,ALDIA);if(r.ok){await c.put(a.m,r);L.push(...a.l)}} // si esa app ya no está publicada, se deja
  const l=await Promise.all(L.map(async u=>{const r=await fetch(u,ALDIA);if(!r.ok)throw r.status;const h=new Headers(r.headers);h.set('cache-control','no-cache');return new Response(await r.arrayBuffer(),{headers:h})})); // «no-cache»: que el navegador pregunte siempre aquí y no use el de antes, que tiene en la memoria
  await Promise.all(l.map((r,i)=>c.put(L[i],r)))} // o todos o ninguno: no se guarda nada hasta que han llegado enteros
async function fotos(){const c=await caches.open(V);for(const a of await suyas())await Promise.all(a.f.map(async u=>await c.match(u)||c.add(u).catch(()=>{})))}
// Si el código no llega entero, sigue la versión que había y se prueba otra vez en la próxima visita. A las fotos se las espera poco
self.addEventListener('install',e=>e.waitUntil(trae().then(()=>Promise.race([fotos(),espera(4000)])).then(()=>self.skipWaiting())));
// Se queda también la versión anterior: sus fotos sirven mientras llegan las nuevas
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).slice(0,-1).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
// La página dice qué más ha usado: sus fotos
self.addEventListener('message',e=>{if(e.data&&Array.isArray(e.data.guarda))e.waitUntil(caches.open(V).then(async c=>{for(const u of e.data.guarda){const k=limpia(u);if(new URL(k).origin===location.origin&&!CODIGO.has(k)&&!await c.match(k))await c.add(k).catch(()=>{})}}))});
const hueco=()=>new Response('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',{headers:{'Content-Type':'image/svg+xml'}}); // sin internet, una foto que no está en el móvil deja su hueco limpio
self.addEventListener('fetch',e=>{const q=e.request,u=new URL(q.url),k=limpia(u),tienda=/\/(admin|caja)\.html/;
  if(q.method!=='GET'||u.origin!==location.origin||/^\/(rest|auth|functions|storage)\/v1\//.test(u.pathname))return;
  // Gestión y la pantalla de la tienda, con todo lo que cargan: siempre lo último
  if(tienda.test(u.pathname)||tienda.test(q.referrer)){e.respondWith(fetch(q,ALDIA).catch(()=>caches.match(k)));return}
  if(CODIGO.has(k)){const pag=PAGINAS.has(k);
    e.respondWith(caches.open(V).then(async c=>{let r=await c.match(k);if(!r&&pag){await trae(k).catch(()=>{});r=await c.match(k)}return r||fetch(q)})); // la otra app, la primera vez: se trae entera y se abre
    if(pag)e.waitUntil(espera(2000).then(()=>trae(k)).catch(()=>{}));return} // lo nuevo, cuando la página ya ha cargado todo lo suyo: así no le cambia a medias
  const foto=/\/(img|js\/lector)\//.test(u.pathname);
  e.respondWith(caches.open(V).then(async c=>{const suya=await c.match(k);
    if(suya&&foto&&Date.now()-Date.parse(suya.headers.get('date'))<864e5)return suya; // una foto no se vuelve a mirar hasta el día siguiente
    const g=suya||(foto&&await caches.match(k)),red=fetch(q,g?ALDIA:{}).then(r=>{if(r.status===200)c.put(k,r.clone());return r});
    if(g){e.waitUntil(red.catch(()=>{}));return g}return q.destination==='image'?red.catch(hueco):red}));
});

// Avisos en el móvil. Los de un mismo pedido llevan la misma marca (tag): el último sustituye al de antes y vuelve a sonar
self.addEventListener('push',e=>{let d={};try{d=e.data.json()}catch(x){d={title:'Club Suhail',body:e.data?e.data.text():''}}
  const i=/kebab/.test(d.url||'')?'img/icon-kebab-192.png':'img/icon-192.png';
  e.waitUntil(self.registration.showNotification(d.title||'Club Suhail',{body:d.body||'',icon:i,badge:i,tag:d.tag,renotify:!!d.tag,data:{url:d.url||'./index.html'}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();const u=new URL(e.notification.data.url,self.registration.scope).href,pag=limpia(u);
  e.waitUntil(clients.matchAll({type:'window'}).then(ws=>{for(const w of ws){if(limpia(w.url)===pag){w.navigate(u);return w.focus()}}return clients.openWindow(u)}))});
