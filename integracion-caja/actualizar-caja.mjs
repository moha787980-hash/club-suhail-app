// Pone al día la Caja Suhail 14.5 → 14.7: la une con la app de los clientes (enlace-app.js) y arregla las devoluciones, los premios y lo que decía mal de los puntos.
// Se parte siempre de la 14.5, aunque la tienda tenga ya la 14.6: la 14.7 lleva dentro todo lo de la 14.6.
// Uso:  node integracion-caja/actualizar-caja.mjs caja-suhail.html caja-suhail-nueva.html
// Solo cambia los textos de abajo y añade enlace-app.js al final. Si la caja es de otra versión y no los encuentra, no escribe nada.
// Ojo: ese archivo lleva la clave de la caja dentro. No se sube nunca a este repositorio, que es público.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [, , de, a] = process.argv, VERSION = '14.7';
if (!de || !a || de === a) { console.error('Uso: node actualizar-caja.mjs <caja de ahora> <caja nueva>'); process.exit(1); }
let html = readFileSync(de, 'utf8');
if (html.includes('dev_cent')) { console.error('Esta caja ya lleva el enlace con la app. Se parte siempre de la 14.5.'); process.exit(1); }
const enlace = readFileSync(join(import.meta.dirname, 'enlace-app.js'), 'utf8').trim(), ARRANQUE = '(async()=>{\n  DB=await idbOpen();\n';
const CAMBIOS = [
  ['const VERSION="14.5";', `const VERSION="${VERSION}";`],
  // la devolución se pone en la misma cola que las compras: va detrás de la suya y espera si no hay internet
  [`r.club={id:m.id,num:m.num,nom:m.nom||"",earn:ret-back,red:0,bal:clubBal(m.id)};\n}`,
    `r.club={id:m.id,num:m.num,nom:m.nom||"",earn:ret-back,red:0,bal:clubBal(m.id)};\n  if(m.srv){r.club.q=1;S.cloQ=S.cloQ||[];S.cloQ.push({codigo:m.num,dev:r.id,ticket:s.id,dev_cent:Math.round(total*100),n:s.n,at:Date.now()});save();setTimeout(cloCola,300)}\n}`],
  [`const r=await cloPost({accion:"compra",codigo:q.codigo,`,
    `const r=await cloPost(q.dev?{accion:"devolucion",ticket:q.ticket,referencia:q.dev,importe_cent:q.dev_cent}:{accion:"compra",codigo:q.codigo,`],
  [`cloProblema("Ticket nº "+q.n+" no se pudo sumar al Club: "+e.message)`,
    `cloProblema((q.dev?"La devolución del ticket nº "+q.n+" no se pudo restar en el Club: ":"Ticket nº "+q.n+" no se pudo sumar al Club: ")+e.message)`],
  // el premio que no vale dice el motivo
  [`modal(H("Premio ya entregado")+\`<div class="errbox">El premio \${esc(code)} (\${esc(r.recompensa||"")}) ya se entregó. No se puede dar dos veces.</div>`,
    `modal(H(r.estado==="entregado"?"Premio ya entregado":"Este código no vale")+\`<div class="errbox">\${r.estado==="entregado"?"El premio "+esc(code)+" ("+esc(r.recompensa||"")+") ya se entregó. No se puede dar dos veces.":esc(r.recompensa||"")+(r.motivo&&!String(r.recompensa).includes(r.motivo)?". "+esc(r.motivo):"")}</div>`],
  [`· los puntos ya están descontados.`, `· los puntos se restan al darle a «Entregado».`],
  [`else toast("Ese premio ya estaba entregado")`, `else toast(x.motivo||"Ese premio ya estaba entregado")`],
  // el papel con el código de socio dice la regla del Club (1 punto cada 5 €), no el ajuste propio de la caja
  [`${'${clubN(cf.ppe)} PUNTO${cf.ppe===1?"":"S"} POR CADA EURO.'}`,
    `${'${cloOn()&&S.cloReglas&&S.cloReglas.centimos_por_tramo?clubN(S.cloReglas.puntos_por_tramo||1)+" PUNTO"+((S.cloReglas.puntos_por_tramo||1)===1?"":"S")+" POR CADA "+eur(S.cloReglas.centimos_por_tramo/100):clubN(cf.ppe)+" PUNTO"+(cf.ppe===1?"":"S")+" POR CADA EURO"}.'}`],
  // lo que decía mal: la tarjeta de plástico no es gratis, tiene su precio en Normas; y en el Club cada punto caduca a los meses de ganarlo, aunque se siga comprando
  [`PÍDELA GRATIS EN CAJA Y GANA PUNTOS`, `PÍDELA EN CAJA Y GANA PUNTOS`],
  [`f("nCad","Los puntos caducan tras (meses sin comprar)",R.caducidad_meses`, `f("nCad",R.caducidad_por_punto?"Cada punto caduca a los (meses de ganarlo)":"Los puntos caducan tras (meses sin comprar)",R.caducidad_meses`],
  // si en Gestión se ponen 0 puntos, el papel tampoco los da
  [`/k.centimos_por_tramo)*(k.puntos_por_tramo||1)*(+k.mult_hoy||1))}`, `/k.centimos_por_tramo)*(k.puntos_por_tramo==null?1:k.puntos_por_tramo)*(+k.mult_hoy||1))}`],
  // en las listas para Excel, un nombre que empieza por «=» no sale como fórmula. Un teléfono con «+» o unos puntos con «-» se quedan como están
  [`String(r[k]??"").replace(/"/g,'""')`, `String(r[k]??"").replace(/^\\s*(?:[=@]|[+\\-](?![\\d\\s.,]+$))/,"'$&").replace(/"/g,'""')`],
  // en la app se entra con un código que da la caja, no con las 4 últimas cifras de la tarjeta de plástico
  [`Con su teléfono y las 4 últimas cifras de la tarjeta entra en la app.</p>\n   <h3>Por asignar`, `Para entrar en la app, dale su código: pasa la tarjeta y toca «App».</p>\n   <h3>Por asignar`],
  // la copia diaria (la que va al servidor de la caja y la de Descargas) lleva también a los socios de la app y los carteles del visor
  [`{body:JSON.stringify({state:S}),ms:180000}`, `{body:JSON.stringify(await enlaceCopia({state:S})),ms:180000}`],
  [`JSON.stringify({state:S,fotos})`, `JSON.stringify(await enlaceCopia({state:S,fotos}))`, 2],
  [`const fotos=d.fotos||{};if(d.state)d=d.state;`, `const fotos=d.fotos||{};if(d.visor)await visorImgsSave(d.visor);if(d.state)d=d.state;`],
  [ARRANQUE, enlace + '\n\n' + ARRANQUE],
];
for (const [viejo, nuevo, veces = 1] of CAMBIOS) {
  const n = html.split(viejo).length - 1;
  if (n !== veces) { console.error('No es la versión esperada. No se ha cambiado nada. Falta: ' + viejo.slice(0, 60)); process.exit(1); }
  html = html.replaceAll(viejo, () => nuevo);
}
writeFileSync(a, html);
console.log('Hecho: ' + a + ' (' + VERSION + ')');
