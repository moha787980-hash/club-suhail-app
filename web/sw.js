// Guarda la app en el móvil para que abra rápido. Los datos siempre se piden al servidor.
const V='club-suhail-v3';
const SHELL=['./','index.html','css/club.css','css/tema.css','js/api.js','js/config.js','img/logo-super.webp','img/tacos.jpg','img/anton.woff2','img/mont.woff2','img/icon-192.png','img/puerta-super.webp',
  'kebab.html','js/qr.js','js/tarjeta-kebab.js','img/logo-kebab.webp','img/kebab-corte.webp','img/lobster.woff2','img/barlow.woff2','img/icon-kebab-192.png']; // el Kebab, que va en su propia página
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin)return; // API siempre en vivo
  e.respondWith(fetch(e.request).then(r=>{const c=r.clone();caches.open(V).then(x=>x.put(e.request,c));return r}).catch(()=>caches.match(e.request)));
});

// Avisos en el móvil
self.addEventListener('push',e=>{let d={};try{d=e.data.json()}catch(x){d={title:'Club Suhail',body:e.data?e.data.text():''}}
  e.waitUntil(self.registration.showNotification(d.title||'Club Suhail',{body:d.body||'',icon:'img/icon-192.png',badge:'img/icon-192.png',data:{url:d.url||'./index.html'}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();const u=new URL(e.notification.data.url,self.registration.scope).href;
  e.waitUntil(clients.matchAll({type:'window'}).then(ws=>{for(const w of ws){if(w.url.startsWith(self.registration.scope)){w.navigate(u);return w.focus()}}return clients.openWindow(u)}))});
