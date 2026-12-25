// Guarda la app en el móvil: abre al momento con lo guardado y, por detrás, trae lo nuevo para la próxima vez.
// Los datos (puntos, premios…) se piden siempre al servidor; lo último visto lo guarda la propia página.
const V='club-suhail-v18';
const BASE=['css/app.css','js/config.js','js/api.js','js/qr.js','js/lector.js','js/club.js'];
const limpia=u=>{const x=new URL(u);x.hash='';x.search='';return x.href};
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(BASE)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
// La página dice qué archivos usa (cada app los suyos: quien tiene la del Kebab no descarga la del súper)
self.addEventListener('message',e=>{if(e.data&&Array.isArray(e.data.guarda))e.waitUntil(caches.open(V).then(async c=>{for(const u of e.data.guarda){const k=limpia(u);if(new URL(k).origin===location.origin&&!await c.match(k))await c.add(k).catch(()=>{})}}))});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin||/^\/(rest|auth|functions|storage)\/v1\//.test(u.pathname))return;
  if(/\/(admin|caja)\.html$/.test(u.pathname)){e.respondWith(fetch(e.request).catch(()=>caches.match(limpia(u))));return} // gestión y caja, siempre lo último
  const k=limpia(u);
  e.respondWith(caches.open(V).then(async c=>{const g=await c.match(k),red=fetch(e.request,g?{cache:'no-cache'}:{}).then(r=>{if(r.status===200)c.put(k,r.clone());return r});
    if(g){e.waitUntil(red.catch(()=>{}));return g}return red}));
});

// Avisos en el móvil
self.addEventListener('push',e=>{let d={};try{d=e.data.json()}catch(x){d={title:'Club Suhail',body:e.data?e.data.text():''}}
  const i=/kebab/.test(d.url||'')?'img/icon-kebab-192.png':'img/icon-192.png';
  e.waitUntil(self.registration.showNotification(d.title||'Club Suhail',{body:d.body||'',icon:i,badge:i,data:{url:d.url||'./index.html'}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();const u=new URL(e.notification.data.url,self.registration.scope).href,pag=limpia(u);
  e.waitUntil(clients.matchAll({type:'window'}).then(ws=>{for(const w of ws){if(limpia(w.url)===pag){w.navigate(u);return w.focus()}}return clients.openWindow(u)}))});
