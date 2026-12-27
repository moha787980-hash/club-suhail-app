// La caja de siempre (Caja Suhail 14.6) para la muestra del súper: la misma, pero sin claves, sin nombres, sin internet y sin guardar nada.
import fs from 'node:fs'; import path from 'node:path'; import { lee } from './base.mjs';

const para = (t) => { throw new Error('La caja: ' + t); };
// Cambia un trozo que tiene que estar, y tantas veces como se diga. Si no, se para: es que la caja ha cambiado
const cambia = (t, a, b, veces = 1) => {
  const n = t.split(a).length - 1; if (n !== veces || !n) para(`«${String(a).trim().slice(0, 90)}» está ${n} veces y esperaba ${veces || 'alguna'}`);
  return t.split(a).join(b);
};
const linea = (t, r) => { const m = t.match(r); if (!m) para('no encuentro ' + r); return m[0]; };

// Todo lo que parece una clave en la caja original: al final se comprueba que ninguna ha llegado a la muestra
export function secretos(orig) {
  const L = new Set();
  for (const m of orig.matchAll(/\b(?:clave|topic|key|token|waKey|waPhone|gToken|apikey|pin|codigo|cod)\s*[:=]\s*"([^"\s]{4,})"/g)) L.add(m[1]);
  for (const m of orig.matchAll(/"([A-Za-z0-9_-]{24,})"/g)) L.add(m[1]);
  return [...L].filter((s) => s.length >= 12 && !/^([a-z-]+|0+|abcdefg[a-z0-9]+)$/.test(s));
}

// Quien trabaja en la tienda, sacado de los usuarios de la propia caja. Aquí no se escribe ningún nombre: este archivo es público
const gente = (orig) => [...new Set([...orig.matchAll(/\{id:"u\d+",name:"([\p{L} ]+)"/gu)].map((m) => m[1]).filter((x) => x !== 'ADMIN'))];
// Esos nombres y la web de pedidos de la carnicería tampoco pueden llegar a la muestra
export function nombres(orig) {
  const L = [...gente(orig), ...new Set([...orig.matchAll(/https:\/\/(pedidos[a-z]+)\./g)].map((m) => m[1]))];
  if (L.length < 4) para('ya no encuentro los nombres que hay que quitar: hay que mirar nombres() en monta/caja.mjs'); return L;
}

export function montaCaja({ caja, letras, proyecto, destino }) {
  const orig = lee(caja); let t = orig;

  // el trozo que la une con la app tiene que ser el del proyecto: si allí ha cambiado, aquí también
  const enlace = lee(proyecto + '/integracion-caja/enlace-app.js').trim(); let puesto = false;
  if (!t.includes(enlace)) {
    const i = t.search(/\/\* =+ [\d.]+: LA CAJA Y LA APP DE LOS CLIENTES, UNIDAS =+/), j = t.indexOf('\n\n(async()=>{\n  DB=await idbOpen();', i);
    if (i < 0 || j < 0) para('no encuentro el enlace con la app para poner el del proyecto (integracion-caja/enlace-app.js)');
    t = t.slice(0, i) + enlace + t.slice(j); puesto = true;
  }

  // ---- claves, nombres, teléfonos y lo que le cuestan las cosas ----
  t = t.replace(/^<!doctype html>.*?<body>\n/, '');                                            // la cabecera que pone el navegador del encargado
  t = t.replace(/\b(clave|topic|key)(\s*:\s*)"(?=[^"]*\d)[^"\s]{6,}"/g, '$1$2"de-prueba"');
  const factura = /const (PF_F\d+)=(\{id:"\w+"),num:"[^"]*"(,date:"[^"]*"),prov:"[^"]*",declared:(\d+)[\d.]*,lines:\[[\s\S]*?\]\]\};\n/.exec(t); if (!factura) para('no está la factura que hay que quitar');
  t = t.replace(factura[0], () => `const ${factura[1]}=${factura[2]},num:""${factura[3]},prov:"",declared:0,lines:[]};\n`); if (t.includes(factura[4])) para('sigue la factura');
  t = cambia(t, linea(t, /\(\d+ perfumes, \d+ uds, base \$\{eur\(PF_F\d+\.declared\)\}\)/), '');
  t = t.replace(/users(\s*[:=]\s*)\[\{id:"u1",name:"ADMIN"[^\]]*\]/g, 'users$1[{id:"u1",name:"CAJA",pin:"0000",role:"encargado"}]');
  const uno = `(?:${gente(orig).join('|')})`;
  t = t.replace(new RegExp(`==="${uno}"`, 'g'), '==="CAJA 2"').replace(new RegExp(`/\\^\\\\s\\*${uno}\\\\s\\*\\$/i`, 'gi'), '/^\\s*sin nombre\\s*$/i');
  t = t.replace(/[A-Z][a-z]+, [A-Z][a-z]+ y [A-Z][a-z]+ entran/g, 'Los trabajadores entran').replace(new RegExp(uno + ' con permiso', 'gi'), 'Permiso');
  t = t.replace(/https:\/\/[a-z]{20}\.supabase\.co/g, 'https://servidor-de-prueba').replace(/https:\/\/pedidos[a-z]+\.com/g, 'https://servidor-de-prueba').replace(/\(pedidos[a-z0-9.]*\)/g, '(el de pedidos)').replaceAll('https://xxxx.supabase.co', 'https://…').replace(/tucorreo@\w+\.com/g, 'tucorreo@example.com');
  t = t.replace(/\+34[6789]\d{8}/g, '').replace(/(id="gaT"[^>]*?placeholder=")[^"]{20,}"/g, '$1"').replace(/placeholder="(?=[^"\s]*\d)[^"\s]{40,}"/g, 'placeholder=""');

  t = t.replaceAll('.split(/(?<=[.!?])\\s+/)', '.replace(/([.!?])\\s+/g,"$1\\n").split("\\n")');          // lo mismo, dicho de una forma que entienden los iPhone de antes de iOS 16.4: si no, no abre nada

  // ---- lo que guarda, solo mientras la página está abierta ----
  t = cambia(t, linea(t, /^function idbOpen\(\).*$/m), 'const DBM={kv:new Map(),fotos:new Map()};function idbOpen(){return Promise.resolve(DBM)}');
  t = cambia(t, linea(t, /^function idbGet\(store,k\).*$/m), 'function idbGet(s,k){return Promise.resolve(DBM[s].has(k)?structuredClone(DBM[s].get(k)):null)}');
  t = cambia(t, linea(t, /^function idbPut\(store,k,v\).*$/m), 'function idbPut(s,k,v){DBM[s].set(k,structuredClone(v));return Promise.resolve(true)}');
  t = cambia(t, linea(t, /^function idbDel\(store,k\).*$/m), 'function idbDel(s,k){DBM[s].delete(k)}');

  // ---- el enlace con la app: aquí va aunque esté dentro de un marco, y mira más a menudo ----
  t = cambia(t, 'try{if(!MOVIL&&!IS_VISOR&&!IN_FRAME)(()=>{\n  const LOC="enlaceApp"', 'try{if(!MOVIL&&!IS_VISOR)(()=>{\n  const LOC="enlaceApp"');
  t = cambia(t, 'setTimeout(toca,7000);setInterval(toca,60000);', 'setTimeout(toca,1500);setInterval(toca,15000);MIRA=()=>trae().then(()=>{if(user)renderCart()},falla);');
  // el repaso de la caja (a los 8 segundos y cada minuto) manda la compra sin avisar al enlace, y el ticket se quedaba sin sus productos hasta la vuelta siguiente
  t = cambia(t, 'setInterval(cloCola,60000);setTimeout(cloCola,8000);', 'setInterval(()=>cloCola(),60000);setTimeout(()=>cloCola(),8000);');
  t = cambia(t, 'let enlaceCopia=async o=>o;', 'let MIRA=()=>{};let enlaceCopia=async o=>o;');
  t = cambia(t, '\n  S=migrate(st);save();\n', '\n  S=CajaMuestra.prepara(migrate(st),uid);save();\n');
  // se entra solo, y lo que pasa se le cuenta a la portada (el resto está en muestra/caja-suhail.js)
  t = cambia(t, '\n  renderLogin();\n  if(!IN_FRAME)nbInicio();\n', `
  user=S.users[0];tab="rapidos";renderShell();
  const pintaCarrito=renderCart;renderCart=function(){pintaCarrito.apply(this,arguments);const m=cartMember&&clubById(cartMember);CajaMuestra.cuenta({n:cart.length,socio:m?m.nom:null,puntos:m?clubBal(m.id):0,usa:cartRedeem})};
  const despeja=()=>{if($(".overlay"))closeModal()};
  CajaMuestra.ordenes={mira:()=>MIRA(),lee:m=>{despeja();handleScan(m.codigo)},socios:()=>{despeja();clubDesk()},mete:m=>{despeja();for(const [cod,n] of m.lista){const p=S.products.find(x=>x.code===cod);if(p)addProduct(p,n)}}};
  renderCart();CajaMuestra.lista();
`);
  t = t.replace(/<script src="(?:nube-codigo|visor\/lista|gotpv\/productos|visor_ofertas)\.js"><\/script>\n/g, '');

  // ---- la cabecera, con las letras de la caja dentro de la muestra (son libres) ----
  const LETRAS = [['familjen-grotesk', 'Familjen Grotesk', [500, 700]], ['ibm-plex-sans', 'IBM Plex Sans', [400, 500, 600]], ['ibm-plex-mono', 'IBM Plex Mono', [500, 600]]]; let css = '';
  fs.mkdirSync(destino + '/letras', { recursive: true });
  for (const [p, n, pesos] of LETRAS) for (const x of pesos) {
    const f = `${p}-latin-${x}-normal.woff2`, de = `${letras}/fontsource-${p}-6.0.0/package/files/${f}`; if (!fs.existsSync(de)) para('no encuentro la letra ' + de);
    fs.copyFileSync(de, `${destino}/letras/${f}`); css += `@font-face{font-family:"${n}";font-weight:${x};src:url(letras/${f}) format("woff2");font-display:swap}\n`;
  }
  t = cambia(t, linea(t, /<link rel="stylesheet" href="https:\/\/fonts\.googleapis[^>]*>/), `<style>\n${css}</style>`);
  t = cambia(t, '<title>Caja Suhail</title>', `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<script src="../muestra/marco.js"></script><script src="../muestra/caja-suhail.js"></script>
<style>:root{color-scheme:light}body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#fff;color:#000}img{max-width:100%}[hidden]:not([hidden=until-found i]){display:none!important}</style><title>Caja Suhail</title>`);
  fs.writeFileSync(path.join(destino, 'caja-suhail.html'), t);
  return { puesto };
}
