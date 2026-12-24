// Caja Suhail 13.9: las devoluciones restan los puntos en el Club los códigos de premio dicen por qué no valen y el papel de socio dice la regla buena.
// Uso:  node integracion-caja/actualizar-caja.mjs caja-suhail.html caja-suhail-nueva.html
// Solo cambia los textos de abajo. Si la caja es de otra versión y no los encuentra, no escribe nada.
// Ojo: ese archivo lleva la clave de la caja dentro. No se sube nunca a este repositorio, que es público.
import { readFileSync, writeFileSync } from 'node:fs';
const [, , de, a] = process.argv;
if (!de || !a || de === a) { console.error('Uso: node actualizar-caja.mjs <caja de ahora> <caja nueva>'); process.exit(1); }
let html = readFileSync(de, 'utf8');
if (html.includes('dev_cent')) { console.error('Esta caja ya está actualizada.'); process.exit(1); }
const CAMBIOS = [
  // la devolución se pone en la misma cola que las compras: va detrás de la suya y espera si no hay internet
  [`r.club={id:m.id,num:m.num,nom:m.nom||"",earn:ret-back,red:0,bal:clubBal(m.id)};\n}`,
    `r.club={id:m.id,num:m.num,nom:m.nom||"",earn:ret-back,red:0,bal:clubBal(m.id)};\n  if(m.srv){S.cloQ=S.cloQ||[];S.cloQ.push({codigo:m.num,dev:r.id,ticket:s.id,dev_cent:Math.round(total*100),n:s.n,at:Date.now()});save();setTimeout(cloCola,300)}\n}`],
  [`const r=await cloPost({accion:"compra",codigo:q.codigo,`,
    `const r=await cloPost(q.dev?{accion:"devolucion",ticket:q.ticket,referencia:q.dev,importe_cent:q.dev_cent}:{accion:"compra",codigo:q.codigo,`],
  [`cloProblema("Ticket nº "+q.n+" no se pudo sumar al Club: "+e.message)`,
    `cloProblema((q.dev?"La devolución del ticket nº "+q.n+" no se pudo restar en el Club: ":"Ticket nº "+q.n+" no se pudo sumar al Club: ")+e.message)`],
  // el premio que no vale dice el motivo
  [`modal(H("Premio ya entregado")+\`<div class="errbox">El premio \${esc(code)} (\${esc(r.recompensa||"")}) ya se entregó. No se puede dar dos veces.</div>`,
    `modal(H(r.estado==="entregado"?"Premio ya entregado":"Este código no vale")+\`<div class="errbox">\${r.estado==="entregado"?"El premio "+esc(code)+" ("+esc(r.recompensa||"")+") ya se entregó. No se puede dar dos veces.":esc(r.recompensa||"")+(r.motivo&&!String(r.recompensa).includes(r.motivo)?". "+esc(r.motivo):"")}</div>`],
  [`· los puntos ya están descontados.`, `· los puntos se restan al darle a «Entregado».`],
  [`else toast("Ese premio ya estaba entregado")`, `else toast(x.motivo||"Ese premio ya estaba entregado")`],
  // el papel con el código de socio dice la regla del Club (1 punto cada 20 €), no el ajuste propio de la caja
  [`${'${clubN(cf.ppe)} PUNTO${cf.ppe===1?"":"S"} POR CADA EURO.'}`,
    `${'${cloOn()&&S.cloReglas&&S.cloReglas.centimos_por_tramo?clubN(S.cloReglas.puntos_por_tramo||1)+" PUNTO"+((S.cloReglas.puntos_por_tramo||1)===1?"":"S")+" POR CADA "+eur(S.cloReglas.centimos_por_tramo/100):clubN(cf.ppe)+" PUNTO"+(cf.ppe===1?"":"S")+" POR CADA EURO"}.'}`],
];
for (const [viejo, nuevo] of CAMBIOS) {
  if (html.split(viejo).length !== 2) { console.error('No es la versión esperada. No se ha cambiado nada. Falta: ' + viejo.slice(0, 60)); process.exit(1); }
  html = html.replace(viejo, () => nuevo);
}
writeFileSync(a, html);
console.log('Hecho: ' + a);
