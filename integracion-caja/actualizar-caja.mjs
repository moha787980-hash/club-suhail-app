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
  // si el servidor contesta tarde y esa venta ya se cobró, el socio no se pone en la del cliente siguiente: los puntos van a su ticket
  [`  cloPost({accion:"identificar",codigo:v}).then(r=>{\n    if(r.tipo==="cliente"){const m=cloEspejo(v,r.cliente);if(cartMember`,
    `  const de=cloVta;cloUlt=v;\n  cloPost({accion:"identificar",codigo:v}).then(r=>{\n    if((de!==cloVta||cloUlt!==v)&&(r.tipo==="cliente"||r.tipo==="nueva")){if(r.tipo==="cliente")cloTarde(v,r.cliente,cloHechas[de]);else toast("La tarjeta "+v+" es nueva. Pásala otra vez para darla de alta.");return}\n    if(r.tipo==="cliente"){const m=cloEspejo(v,r.cliente);if(cartMember`],
  [`/* --- alta de socio (se guarda en el servidor) --- */\n`,
    `/* la respuesta ha llegado cuando esa venta ya estaba cobrada: los puntos van a SU ticket, y la venta de ahora no se toca */\nlet cloUlt="",cloVta=0;const cloHechas={};   // cloVta: por qué venta va esta caja. Sube al cobrar, al aparcar y al anular\nfunction cloTarde(v,k,id){\n  const m=cloEspejo(v,k),s=S.sales.find(x=>x.id===id),c=s?Math.round(s.total*100):0;if(!s||s.club||c<=0)return;\n  const g=cloGanados(m,s.total,0)||0;clubMov(m.id,"compra",g,{n:s.n,imp:s.total});s.club={id:m.id,num:m.num,nom:m.nom||"",earn:g,red:0,bal:clubBal(m.id)};\n  if(m.k)m.k.resto_cent=(c+(m.k.resto_cent||0))%(m.k.centimos_por_tramo||500);\n  S.cloQ=S.cloQ||[];S.cloQ.push({codigo:m.num,importe_cent:c,extra_cent:0,ticket:s.id,usar:0,n:s.n,at:Date.now()});save();setTimeout(cloCola,300);\n  beep(true);toast("Ticket nº "+s.n+": "+clubN(g)+" puntos para "+(m.nom||"el socio"))}\n/* --- alta de socio (se guarda en el servidor) --- */\n`],
  [`clubOnSale=function(sale,c){\n  const mid=cartMember,`,
    `clubOnSale=function(sale,c){\n  cloHechas[cloVta++]=sale.id;\n  const mid=cartMember,`],
  [`cart=[];cartCoupon=null;cartMember=null;cartRedeem=0;renderCart();toast("Ticket anulado")`,
    `cloVta++;cart=[];cartCoupon=null;cartMember=null;cartRedeem=0;renderCart();toast("Ticket anulado")`],
  // al quitar todos los productos la venta queda vacía del todo, sin la tarjeta ni los puntos del que se ha ido
  [`l.qty--;audit("cantidad",l.name,l.price);if(l.qty<=0)cart.splice(cart.indexOf(l),1);renderCart();`,
    `l.qty--;audit("cantidad",l.name,l.price);if(l.qty<=0)cart.splice(cart.indexOf(l),1);cartVacio();renderCart();`],
  [`cart=cart.filter(x=>x!==l);renderCart();focusScan()})});\n  $$("[data-price]",el)`,
    `cart=cart.filter(x=>x!==l);cartVacio();renderCart();focusScan()})});\n  $$("[data-price]",el)`],
  [`function park(){if(!cart.length)`,
    `function cartVacio(){if(!cart.length&&cartMember){cartMember=null;cartRedeem=0;toast("Venta vacía. Si sigue el mismo cliente, pasa otra vez su tarjeta.")}}\nfunction park(){if(!cart.length)`],
  // aparcar guarda la tarjeta y los puntos elegidos, y recuperar los devuelve
  [`coupon:cartCoupon?cartCoupon.id:null});cart=[];`,
    `coupon:cartCoupon?cartCoupon.id:null,socio:cartMember,usa:cartRedeem});cloVta++;cart=[];`],
  [`cartCoupon=S.coupons.find(c=>c.id===t.coupon)||null;S.parked=`,
    `cartCoupon=S.coupons.find(c=>c.id===t.coupon)||null;if(t.socio&&clubById(t.socio)){cartMember=t.socio;cartRedeem=t.usa||0}S.parked=`],
  // pasar otra vez la misma tarjeta no borra los puntos que ya se habían elegido
  [`clubExpire(m);cartMember=m.id;cartRedeem=0;beep(true);renderCart();`,
    `clubExpire(m);if(cartMember!==m.id)cartRedeem=0;cartMember=m.id;beep(true);renderCart();`],
  // al entregar un premio se vuelven a pedir los puntos: si no, dejaba gastar los que ya se habían ido
  [`audit("premio_club",code+" · "+(x.recompensa||""),0);toast("Premio entregado")}`,
    `audit("premio_club",code+" · "+(x.recompensa||""),0);toast("Premio entregado");const s=cartMember&&clubById(cartMember);if(s&&s.srv)cloPost({accion:"identificar",codigo:s.num}).then(y=>{if(y.tipo==="cliente"){cloEspejo(s.num,y.cliente);if(cartRedeem>clubBal(s.id))cartRedeem=0;renderCart()}}).catch(()=>{})}`],
  // si al llegar la venta el cliente ya no tenía los puntos que usó, se le suma lo que pagó en vez de perder la compra entera
  [`catch(e){if(e.status>=400&&e.status<500&&e.status!==401&&e.status!==429){cloProblema(`,
    `catch(e){if(e.status>=400&&e.status<500&&e.status!==401&&e.status!==429){const v=q.usar>0&&/insuficient/i.test(e.message)&&S.sales.find(x=>x.id===q.ticket);if(v){cloProblema("Ticket nº "+q.n+": al cliente ya no le quedaban los "+q.usar+" puntos que usó. Se le suma lo que pagó; el descuento lo ha puesto la tienda.");q.usar=0;q.importe_cent=Math.round(v.total*100);save();continue}cloProblema(`],
  // la tarjeta de 1 €: si ese teléfono ya tiene tarjeta (la de la app también), no se le cobra otra y se usa la suya en esta venta
  [`return E("Ese código no es de una tarjeta Club Suhail.");\n    const pr=tvProd()`,
    `return E("Ese código no es de una tarjeta Club Suhail.");\n    const ya=S.club.members.find(m=>m.srv&&m.estado==="activa"&&m.tel&&String(m.tel).replace(/[^0-9]/g,"").slice(-9)===t.slice(-9));if(ya){closeModal();cartMember=ya.id;cartRedeem=0;renderCart();toast((ya.nom||"Ese cliente")+" ya tiene tarjeta: no se le cobra otra. Ahora cobra.");return}\n    const pr=tvProd()`],
  // un cupón de la app se gastaba y se cobraba el precio entero: ahora pregunta qué producto es y le pone el precio del cupón
  [`function cloPremio(code){\n`,
    `function cloCupon(code,r){   // sin el producto en la venta no se gasta; si el cupón no lleva un precio claro («2x9 €»), sigue como antes\n  const t=String(r.recompensa||"").replace("Cupón: ",""),q=t.split("·").pop().trim(),p=/^[0-9]+([.,][0-9]{1,2})?$/.test(q.slice(0,-1).trim())&&q.endsWith("€")?parseNum(q.slice(0,-1).trim()):0;if(!(p>0))return false;\n  const L=cart.filter(l=>l.type!=="kg"&&!l.free&&l.price>p);beep(true);\n  modal(H("Cupón del Club Suhail")+\`<div class="okbox"><b>\${esc(t)}</b></div>\`+(L.length?\`<p class="note">Toca el producto del cupón: se cobra uno a \${eur(p)} y el cupón queda usado.</p>\`+L.map(l=>\`<button class="btn xl" style="width:100%;justify-content:space-between;margin-top:8px" data-cu="\${l.key}"><span>\${esc(l.name)}</span><b class="num">\${eur(l.price)}</b></button>\`).join(""):\`<p style="font-size:17px">Pasa primero el producto por el lector y lee otra vez este código. El cupón no se ha gastado.</p>\`)+\`<div class="row" style="margin-top:12px"><button class="btn" data-close>\${L.length?"Cancelar":"Entendido"}</button></div>\`);\n  $$("[data-cu]").forEach(b=>b.onclick=async()=>{const S0=$$("[data-cu]");S0.forEach(z=>z.disabled=true);\n    try{const x=await cloPost({accion:"entregar",codigo:code});closeModal();if(!x.ok){toast(x.motivo||"Ese cupón ya se ha usado");return}\n      const l=cart.find(z=>z.key===b.dataset.cu);if(!l)return;audit("cupon_club",code+" · "+t,r2(l.price-p));\n      if(l.qty>1){l.qty--;cart.push(Object.assign({},l,{key:uid(),qty:1,price:p,manual:true}))}else{l.price=p;l.manual=true}\n      renderCart();toast("Cupón puesto: "+l.name+" a "+eur(p))}\n    catch(e){S0.forEach(z=>z.disabled=false);toast("Sin conexión. Prueba otra vez.")}});\n  return true}\nfunction cloPremio(code){\n`],
  [`beep(true);modal(H("Premio del Club Suhail")`,
    `if(r.cupon&&cloCupon(code,r))return;\n    beep(true);modal(H("Premio del Club Suhail")`],
  [ARRANQUE, enlace + '\n\n' + ARRANQUE],
];
for (const [viejo, nuevo, veces = 1] of CAMBIOS) {
  const n = html.split(viejo).length - 1;
  if (n !== veces) { console.error('No es la versión esperada. No se ha cambiado nada. Falta: ' + viejo.slice(0, 60)); process.exit(1); }
  html = html.replaceAll(viejo, () => nuevo);
}
writeFileSync(a, html);
console.log('Hecho: ' + a + ' (' + VERSION + ')');
