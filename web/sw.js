// Guarda la app en el móvil: se abre al momento y también sin internet. Los puntos se piden siempre al servidor.
// La versión la pone GitHub al publicar (web.yml): así cada publicación llega entera a los móviles.
const V='suhail-__VERSION__',FOTOS='suhail-fotos';
const SHELL=['index.html','kebab.html','css/app.css','js/config.js','js/api.js','js/qr.js','js/camara.js','js/app.js','img/inter.woff2','img/anton.woff2','img/l-super.webp','img/l-kebab.webp'];
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V&&x!==FOTOS).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);if(r.method!=='GET')return;
  const mia=u.origin===location.origin;
  // fotos: primero la guardada; se guardan las 80 últimas
  if(r.destination==='image'&&(mia||u.pathname.includes('/storage/v1/object/public/'))){
    e.respondWith(caches.match(r).then(g=>g||fetch(r).then(x=>{if(x.ok||x.type==='opaque'){const c=x.clone();e.waitUntil(caches.open(FOTOS).then(async f=>{await f.put(r,c);const k=await f.keys();for(const v of k.slice(0,Math.max(0,k.length-80)))await f.delete(v)}))}return x})));return}
  if(!mia)return;
  // la app: primero lo guardado. La caja y la gestión no están aquí: van siempre a internet
  const ruta=u.pathname.endsWith('/')?u.pathname+'index.html':u.pathname;
  if(SHELL.some(s=>new URL(s,self.registration.scope).pathname===ruta)&&!/(admin|caja)\.html/.test(r.referrer))e.respondWith(caches.open(V).then(c=>c.match(ruta)).then(g=>g||fetch(r)));
});

// Avisos en el móvil
self.addEventListener('push',e=>{let d={};try{d=e.data.json()}catch(x){d={body:e.data?e.data.text():''}}
  const k=d.tienda==='kebab',i=k?'img/icon-kebab-192.png':'img/icon-192.png';
  e.waitUntil(self.registration.showNotification(d.title||(k?'Kebab Suhail':'Supermercado Suhail'),{body:d.body||'',icon:i,data:{url:d.url||(k?'./kebab.html':'./index.html')}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();const u=new URL(e.notification.data.url,self.registration.scope).href;
  e.waitUntil(clients.matchAll({type:'window'}).then(ws=>{for(const w of ws){if(new URL(w.url).pathname===new URL(u).pathname){w.navigate(u);return w.focus()}}return clients.openWindow(u)}))});
