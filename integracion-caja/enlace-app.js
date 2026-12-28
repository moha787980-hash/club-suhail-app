/* ================= 14.7: LA CAJA Y LA APP DE LOS CLIENTES, UNIDAS =================
   Solo en la caja del PC y con «Club Suhail online» puesto.
   1. Los socios que se apuntan en la app salen solos en «Tarjeta cliente» y en la lista de socios.
   2. De cada compra con tarjeta se manda su ticket con los productos, para que el cliente lo vea en la app.
   3. Las ofertas que hay puestas en la caja salen solas en la app.
   4. La copia de cada día lleva también los socios con sus puntos, y los carteles del visor.
   Nada de esto para una venta: si no hay internet, se hace después; y si el servidor del Club aún no está al día, la caja sigue como en la 14.5. */
let enlaceCopia=async o=>o;
try{if(!MOVIL&&!IS_VISOR&&!IN_FRAME)(()=>{
  const LOC="enlaceApp",APP="https://clubsuhail.com/#super",GES="https://clubsuhail.com/admin.html";
  NB_LOCAL.add(LOC);NBD.sueltos[2].no.add(LOC);                                   // por dónde va esta caja: no se manda a los móviles
  const E=()=>S[LOC]||(S[LOC]={}),yo={ocu:false,no:0,trae:null,dif:new Map(),falta:new Map(),err:"",cop:null,vis:false};
  const lista=()=>!!(S&&cloOn()&&!(nbUnida()&&NB.cfg.primera)),manda=()=>!nbUnida()||!!NB.manda,nueva=()=>cloOn()&&!!E().ok;
  const con=(b,ms)=>Promise.race([cloPost(b),new Promise((_,ko)=>setTimeout(()=>ko(new Error("El servidor del Club no contesta")),ms||25000))]);
  const sinTil=t=>String(t||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s/g,""),cen=x=>Math.round((+x||0)*100);
  const huella=t=>{const n=t.length,x=n>9000?t.slice(0,4000)+t.slice(n>>1,(n>>1)+2000)+t.slice(-2000):t;return clubFnv(x)+n.toString(36)},   // para saber si algo ha cambiado; de una foto basta con mirar tres trozos
    dentro=e=>!!e&&document.body.contains(e);
  const falla=e=>{yo.err=e.message;if(/acci[oó]n desconocida/i.test(e.message)){E().ok=0;yo.no=Date.now()+10*6e4}else if(e.status===401||e.status===403)yo.no=Date.now()+30*6e4};

  /* ---------- 1. los socios ---------- */
  const cara=m=>JSON.stringify([m.num,m.nom,m.tel,m.estado,m.app,m.mk,m.srv,m.k]);
  const quieto=(m,cola)=>m.id===cartMember||cola.has(m.num);                      // está en la venta de ahora o tiene una compra sin mandar: sus puntos no se tocan
  const enCola=()=>new Set((S.cloQ||[]).map(q=>q.codigo)),enColaT=()=>new Set((S.cloQ||[]).map(q=>q.ticket));
  function borra(m){                                                              // se ha dado de baja en la app: aquí también se borra su nombre y su teléfono
    if(!m.nom&&!m.tel&&!m.k&&m.estado==="bloqueada")return false;
    const b=clubBal(m.id);if(b)clubMov(m.id,"ajuste",-b,{why:"Se dio de baja",by:"app"});
    m.nom="";m.tel="";m.nac="";m.mk=false;m.consent=0;m.app=false;m.estado="bloqueada";delete m.k;
    S.sales.forEach(s=>{if(s.club&&s.club.id===m.id&&s.club.nom)s.club.nom=""});(S.tarjPed||[]).forEach(q=>{if(q.tarjeta===m.num){q.nom="";q.ape="";q.tel=""}});
    if(cartMember===m.id){cartMember=null;cartRedeem=0;if(user)renderCart()}return true}
  function mete(k,N,cola,nuevos){
    const viejos=(k.antes||[]).map(n=>N.get(n)).filter(Boolean),num=k.tarjeta;let algo=false;
    if(k.baja){viejos.forEach(m=>{if(borra(m))algo=true});return algo}
    if(!num){viejos.forEach(m=>{if(m.srv&&m.estado==="activa"){m.estado="bloqueada";algo=true}});return algo}
    const {telefono,alta,app,antes,...res}=k,at=alta?new Date(alta).getTime():Date.now();let m=N.get(num);
    if(m&&m.estado==="bloqueada"&&!m.nom&&!m.consent)return false;                // aquí se le borraron los datos: no vuelven solos
    if(!m){const i=viejos.findIndex(x=>x.srv);if(i>=0){m=viejos.splice(i,1)[0];N.delete(m.num);m.ant=m.num;m.num=num;N.set(num,m);algo=true}}   // le han cambiado la tarjeta: es la misma persona
    viejos.forEach(x=>{if(x===m||!x.srv||x.estado!=="activa")return;const b=clubBal(x.id);if(b)clubMov(x.id,"traspaso",-b,{why:"A la tarjeta "+num,by:"app"});x.estado="bloqueada";delete x.k;algo=true});
    const recien=!!app&&!!E().ok&&(!m||!m.app);
    if(!m){m={id:uid(),num,nom:"",tel:"",alta:ymd(new Date(at)),estado:"activa",consent:at,por:app&&/^962[5-9]/.test(num)?"la app":"el servidor"};S.club.members.push(m);N.set(num,m);
      clubMov(m.id,"alta",0,{why:m.por==="la app"?"Se apuntó en la app":"Club Suhail online",by:"app"});if(k.puntos|0)clubMov(m.id,"ajuste",k.puntos|0,{why:"Saldo del servidor",by:"app"})}
    const era=cara(m);
    m.nom=[k.nombre,k.apellidos].filter(Boolean).join(" ");m.tel=telefono||"";m.srv=true;m.estado="activa";m.mk=!!k.acepta_ofertas;if(!quieto(m,cola))m.k=res;
    if(!!app!==!!m.app){m.app=!!app;if(app)m.appAt=recien?Date.now():at}
    if(recien)nuevos.push(m);return algo||cara(m)!==era}
  /* los puntos buenos son los del servidor. Se espera un poco antes de corregir: la compra de un móvil puede estar todavía de camino */
  function cuadra(){const B=new Map(),cola=enCola(),ya=Date.now();let n=0;for(const x of S.club.mov)B.set(x.m,(B.get(x.m)||0)+x.p);
    for(const m of S.club.members){if(!m.srv||!m.k||m.estado!=="activa")continue;const d=(m.k.puntos|0)-(B.get(m.id)||0);if(!d||quieto(m,cola)){yo.dif.delete(m.id);continue}
      const t=yo.dif.get(m.id);if(!t){yo.dif.set(m.id,ya);continue}if(ya-t<45e3)continue;yo.dif.delete(m.id);clubMov(m.id,"ajuste",d,{why:"Saldo del servidor",by:"app"});n++}
    return n>0}
  /* los puntos de un socio del servidor caducan allí, cada uno en su fecha: la caja no se los quita por llevar 12 meses sin comprar */
  const _cad=clubExpire;clubExpire=function(m){if(!(m.srv&&cloOn()))_cad(m)};
  /* la regla de puntos es la misma para todos: la del servidor (5 € son 1 punto y 10 puntos son 1 €, o la que haya puesta) */
  function regla(k){const R=k||S.cloReglas,c=clubCfg();if(!R||!(R.centimos_por_tramo>0))return false;const v={ppe:r3((R.puntos_por_tramo||1)*100/R.centimos_por_tramo),min:(R.minimo_compra_cent||0)/100};
    if(+R.valor_punto_centimos>0)v.val=+R.valor_punto_centimos/100;if(+R.paso_canje>0)v.blk=+R.paso_canje;if(+R.minimo_canje>0)v.minRed=+R.minimo_canje;
    let n=false;for(const x in v)if(c[x]!==v[x]){c[x]=v[x];n=true}return n}
  function trae(){if(yo.trae)return yo.trae;return yo.trae=(async()=>{try{const primera=!E().ok,nuevos=[];let mas=true,v=0,algo=false,ult=null;
      while(mas&&v++<60){const r=await con({accion:"socios",desde:E().desde||""}),N=new Map(S.club.members.map(m=>[m.num,m])),cola=enCola();
        for(const k of (r.socios||[]).slice().sort((a,b)=>String(a.alta||"").localeCompare(String(b.alta||"")))){if(mete(k,N,cola,nuevos))algo=true;if(k.centimos_por_tramo)ult=k}E().desde=r.hasta;mas=!!r.mas}
      E().ok=Date.now();yo.err="";if(cuadra())algo=true;if(regla(ult))algo=true;if(algo||primera)save();
      if(user){if(primera){const n=S.club.members.filter(m=>m.srv&&m.estado==="activa").length;if(n)toast("La caja ya tiene a los socios del Club: "+n)}
        else if(nuevos.length)toast(nuevos.length===1?"Nuevo en la app: "+(nuevos[0].nom||"socio"):nuevos.length+" socios nuevos en la app")}
      return algo}finally{yo.trae=null}})()}

  /* «Tarjeta cliente»: primero, los últimos de la app; y se busca por nombre, teléfono o código sin mirar acentos */
  const sello='<span class="chip soft">App</span>';
  const elige=m=>{closeModal();if(m.srv&&m.estado==="activa")clubScan(m.num);else clubSet(m)};
  const _desk=clubDesk;
  clubDesk=function(){_desk();const q=$("#cdQ"),R=$("#cdR");if(!q||!R||!cloOn())return;
    const pinta=()=>{if(!dentro(q))return;const v=sinTil(q.value),n=v.replace(/\D/g,"").replace(/^(0034|34)(?=[6789]\d{8}$)/,"");let L,t="";
      if(!v){L=S.club.members.filter(m=>m.app&&m.estado==="activa").sort((a,b)=>(b.appAt||0)-(a.appAt||0)).slice(0,6);if(L.length)t='<p class="note" style="margin:0">Los últimos que se han apuntado en la app</p>'}
      else if(v.length<3){R.dataset.h=R.innerHTML="";return}
      else{L=S.club.members.filter(m=>m.num===v||(n.length>2&&String(m.tel||"").replace(/\D/g,"").includes(n))||sinTil(m.nom).includes(v));const a=L.filter(m=>m.estado==="activa");L=(a.length?a:L).slice(-8).reverse()}
      const h=t+(L.length?L.map(m=>`<button class="btn" data-cm="${m.id}" style="justify-content:space-between"><span><b>${esc(m.nom||"Sin nombre")}</b> · ${esc(m.tel?"…"+m.tel.slice(-3):m.num)}${m.app?sello:""}</span><span>${clubN(clubBal(m.id))} pts${m.estado!=="activa"?" · bloqueada":""}</span></button>`).join(""):v?'<p class="note">No hay ningún socio así.</p>':"");
      if(R.dataset.h!==h){R.dataset.h=h;R.innerHTML=h;$$("[data-cm]",R).forEach(b=>b.onclick=()=>elige(clubById(b.dataset.cm)))}};
    q.oninput=pinta;q.onkeydown=e=>{if(e.key!=="Enter")return;e.preventDefault();const v=q.value.trim(),m=clubByNum(v);if(m)elige(m);else if(CLO_CODE.test(v)){closeModal();clubScan(v)}else pinta()};
    pinta();const mira=()=>{if(!dentro(q)||!lista()||(!E().ok&&Date.now()<yo.no))return;trae().then(pinta,falla).then(()=>setTimeout(mira,6000))};mira()};   // abierta, pregunta cada poco: el que se está apuntando ahora mismo sale solo
  const _club=screenClub;
  screenClub=function(view){if(view==="reglas"&&nueva())regla();_club(view);
    if(view==="reglas"&&nueva()){const a=$("#crPpe");if(!a)return;["#crPpe","#crVal","#crMin","#crRed","#crBlk","#crCad"].forEach(i=>{const e=$(i);if(e)e.disabled=true});
      $("#crCad").parentElement.style.display="none";for(let x=$("#crD1").closest(".grid2").previousElementSibling;x;x=x.id==="crSim"?null:x.nextElementSibling)x.style.display="none";   // los días, las promociones y las familias de aquí no cuentan: manda Gestión → Puntos
      a.closest(".grid2").insertAdjacentHTML("beforebegin",`<div class="okbox" style="font-size:15px">Con ${eur(clubCfg().blk/(clubCfg().ppe||1))} de compras, el cliente tiene ${eur(clubCfg().blk*clubCfg().val)}. Vale igual en la caja y en la app. Los días de puntos dobles se ponen en la Gestión del Club. <button class="btn small" id="crNor">Cambiarlo</button></div>`);$("#crNor").onclick=()=>screenNormas();return}
    const q=$("#csQ"),B=$("#csB");if(!q||!B||!cloOn())return;const antes=q.oninput;
    const pon=()=>$$("[data-cs]",B).forEach(r=>{const m=clubById(r.dataset.cs),d=r.querySelector("td .note");if(m&&m.app&&d&&!r.querySelector(".chip"))d.insertAdjacentHTML("beforebegin",sello)});
    q.oninput=()=>{antes&&antes();pon()};pon();const n=S.club.members.filter(m=>m.app&&m.estado==="activa").length;
    if(n)q.parentElement.insertAdjacentHTML("afterend",`<p class="note" id="csA" style="margin:0">${n===1?"1 socio tiene":n+" socios tienen"} la app.</p>`);
    if(lista()&&Date.now()>yo.no)trae().then(a=>{if(a&&dentro(q))q.oninput()},falla)};

  /* la ficha: los puntos y los datos de un socio del servidor se cambian en la Gestión del Club; si se cambiaran solo aquí, en su app no cambiarían */
  const _ficha=clubFicha;
  clubFicha=function(id){_ficha(id);const m=clubById(id);if(!m||!m.srv||!nueva()||m.estado!=="activa")return;const fila=$("#cfE")&&$("#cfE").parentElement;if(!fila)return;
    ["#cfE","#cfB","#cfL","#cfD"].forEach(i=>{const b=$(i);if(b)b.remove()});const a=$("#cfA");if(a){const f=a.parentElement,h=f.previousElementSibling;if(h&&h.tagName==="H3")h.remove();f.remove()}
    fila.insertAdjacentHTML("afterbegin",`<button class="btn primary" id="cfApp">${ic("card")}Código para la app</button>`);
    fila.insertAdjacentHTML("beforeend",`<a class="btn" style="color:inherit;text-decoration:none" target="_blank" rel="noopener" href="${GES}">Cambiar puntos o datos</a>`);
    fila.insertAdjacentHTML("afterend",`<p class="note">${m.app?"Tiene la app.":"Todavía no tiene la app."} Sus puntos y sus datos se cambian en la Gestión del Club, y así cambian también en su app.</p>`);
    $("#cfApp").onclick=()=>codigo(m)};

  /* código de 6 cifras para que un socio entre en la app */
  async function codigo(m,hecho){
    modal(H(hecho?"Socio creado: "+esc(m.nom):"Código para la app")+'<div id="apC"><p class="note">Un momento…</p></div>');const z=$("#apC"),cua=m.num.slice(-4);
    try{const r=await con({accion:"codigo_app",codigo:m.num},15000);if(!dentro(z))return;const c=String(r.codigo),hasta=new Date(Date.now()+(r.minutos||15)*6e4).toLocaleTimeString("es-ES",{hour:"2-digit",minute:"2-digit"});
      z.innerHTML=`<div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap">${qrSVG(APP,170)}<div style="flex:1;min-width:230px;font-size:17px;line-height:1.5">En su móvil apunta a este dibujo, toca <b>«Ya soy socio»</b> y pone su teléfono y este código:<div class="num" style="font-size:44px;font-weight:800;letter-spacing:.08em">${esc(c.slice(0,3)+" "+c.slice(3))}</div><span class="note">Vale una vez, hasta las ${hasta}.</span></div></div>
       <div class="row" style="margin-top:12px"><button class="btn primary" id="apI">${ic("print")}Imprimir para el cliente</button><button class="btn" data-close>Listo</button></div>`;
      $("#apI").onclick=()=>printHTML(`<div class="ticket tk"><div class="c"><b>${esc(S.settings.shopName)}</b><br>TU CÓDIGO PARA LA APP</div><hr><div class="c" style="font-size:30px;font-weight:800">${esc(c.slice(0,3)+" "+c.slice(3))}</div><div class="c">Vale una vez, hasta las ${hasta}</div><hr><div class="c">${qrSVG(APP,150)}</div><div>1. Apunta con la cámara a este dibujo.<br>2. Toca «Ya soy socio».<br>3. Pon tu teléfono y este código.</div><br></div>`,"ticket")}
    catch(e){if(!dentro(z))return;falla(e);z.innerHTML=(/acci[oó]n desconocida/i.test(e.message)?`<p style="font-size:17px">En la app entra con su teléfono y las 4 últimas cifras de su tarjeta: <b class="num">${esc(cua)}</b></p>`:`<div class="${hecho?"warnbox":"errbox"}">${hecho?"Ya es socio y suma puntos. El código para la app no ha salido: ":""}${esc(e.message)}</div>`)+'<div class="row"><button class="btn primary" data-close>Listo</button></div>'}}
  const _rows=clubCartRows,_bind=clubBind;
  clubCartRows=function(sv,c){const n=sv.length;_rows(sv,c);const m=cartMember&&clubById(cartMember);if(!m||!m.srv||!nueva()||sv.length===n)return;const i=sv.length-1;
    sv[i]=sv[i].replace('<button class="btn small" id="clubRm"','<button class="btn small" id="apCod" style="padding:1px 8px" title="Código para entrar en la app">App</button> <button class="btn small" id="clubRm"')};
  clubBind=function(){_bind();const b=$("#apCod");if(b)b.onclick=()=>{const m=clubById(cartMember);if(m)codigo(m)}};

  /* alta en la caja. Con tarjeta de plástico (num) o sin ella: sin ella, el servidor le da un código como los de la app */
  const _alta=cloAlta;
  cloAlta=function(num,done){if(!nueva())return _alta(num);
    modal(H(num?"Tarjeta nueva "+esc(num):"Socio nuevo")+`<p class="note">Con su teléfono entra en la app y ve sus puntos, sus tickets y las ofertas.</p>
     <label class="fl">Nombre<input class="inp" id="caN" autocomplete="off"></label><label class="fl">Apellidos<input class="inp" id="caA" autocomplete="off"></label>
     <label class="fl">Teléfono móvil<input class="inp" id="caT" inputmode="tel" autocomplete="off"></label>
     <label class="row" style="align-items:flex-start"><input type="checkbox" id="caR"> Le he dicho que sus datos son solo para la tarjeta y que puede pedir que se borren</label>
     <label class="row" style="align-items:flex-start"><input type="checkbox" id="caM"> Quiere recibir ofertas (se puede quitar cuando quiera)</label>
     <div id="caE"></div><div class="row"><button class="btn primary xl" id="caOk">${ic("check")}Crear socio</button><button class="btn" data-close>Cancelar</button></div>`);
    setTimeout(()=>{const n=$("#caN");if(n)n.focus()},50);const E1=t=>{const z=$("#caE");if(z)z.innerHTML='<div class="errbox">'+esc(t)+"</div>"};
    $("#caOk").onclick=async()=>{const n=$("#caN").value.trim(),t=$("#caT").value.replace(/\D/g,"").replace(/^(0034|34)(?=[6789]\d{8}$)/,"");
      if(!n||t.length!==9){E1("Pon el nombre y un teléfono de 9 cifras.");return}if(!$("#caR").checked){E1("Marca la casilla de los datos.");return}
      const ya=S.club.members.find(m=>m.srv&&m.estado==="activa"&&m.tel===t);
      if(ya){$("#caE").innerHTML=`<div class="warnbox">Ese teléfono ya es de ${esc(ya.nom||"un socio")}${ya.app?", que tiene la app":""}. No hace falta otra tarjeta.</div><button class="btn primary" id="caYa">Usar su cuenta en esta venta</button>`;$("#caYa").onclick=()=>elige(ya);return}
      const b=$("#caOk");b.disabled=true;
      try{const k=await con({accion:"alta",codigo:num||"",nombre:n,apellidos:$("#caA").value.trim(),telefono:t,acepta_datos:true,acepta_ofertas:$("#caM").checked});
        const m=cloEspejo(num||k.tarjeta,k);m.tel=t;m.consent=Date.now();m.por=user?user.name:"";save();audit("socio_alta",m.num,0);if(done){done(m);return}cartMember=m.id;cartRedeem=0;renderCart();codigo(m,true)}
      catch(e){if(dentro(b)){b.disabled=false;E1(e.status?e.message:"Sin internet no se puede hacer ahora. Cobra la venta y hazla después.")}}}};
  const _nuevo=clubNewDlg;
  clubNewDlg=function(done,preNum){if(preNum||!nueva())return _nuevo(done,preNum);if(tvPuede())cloAlta("",done);else requireBoss("Activar una tarjeta de cliente",()=>cloAlta("",done))};

  /* ---------- 2. los tickets con sus productos ---------- */
  function detalle(s){const b="98"+String(s.n).padStart(10,"0"),d={n:String(S.settings.terminal||"001").padStart(3,"0")+"-"+String(s.n).padStart(6,"0"),codigo:b+eanCheck(b),
      l:s.lines.map(l=>Object.assign({n:String(l.name||"Producto").slice(0,80),q:l.type==="kg"?r3(l.qty):l.qty,p:cen(l.price),i:cen(r2(l.qty*l.price))},l.type==="kg"?{kg:true}:{},l.disc?{o:cen(l.disc)}:{})),
      total:cen(s.total),ahorro:cen(r2((s.dsum||0)-(s.pamt||0))),pago:s.method,iva:(s.iva||[]).map(v=>({t:v.rate,b:cen(v.base),c:cen(v.cuota)}))};
    if(s.camt)d.cupon=cen(s.camt);if(s.pamt)d.con_puntos=cen(s.pamt);if(s.method==="efectivo"&&s.given>0){d.entrega=cen(s.given);d.cambio=cen(s.change)}return d}
  async function tickets(){const lim=Date.now()-60*864e5,cola=enColaT(),hechos=new Set(E().tk||[]),H1=[],P=[];
    for(let i=S.sales.length-1;i>=0;i--){const s=S.sales[i];if(s.at<lim||!s.club||s.refund||!s.lines||!s.lines.length)continue;if(hechos.has(s.id)){H1.push(s.id);continue}
      if(cola.has(s.id)||(yo.falta.get(s.id)||0)>Date.now())continue;const m=clubById(s.club.id);if(m&&!m.srv)continue;P.push(s)}
    let n=0;for(const s of P.slice(0,40)){let r;
      try{r=await con({accion:"ticket",ticket:s.id,detalle:detalle(s)})}catch(e){if(!e.status||e.status>=500||e.status===401||e.status===403||e.status===429||/desconocida/i.test(e.message)){if(n)E().tk=H1;throw e}console.warn("ticket",s.n,e.message);r={ok:true}}   // no cuadra: se queda sin detalle, la compra y los puntos ya están
      if(r&&r.falta&&Date.now()-s.at<3*864e5){yo.falta.set(s.id,Date.now()+(Date.now()-s.at<3e5?3e4:6e5));continue}H1.push(s.id);n++}
    if(n||H1.length!==(E().tk||[]).length)E().tk=H1;if(n)save();if(P.length>40)setTimeout(toca,3000)}

  /* una devolución hecha en el móvil del encargado también resta sus puntos: la manda esta caja. Las hechas aquí ya van en la cola (club.q) */
  async function devueltas(){const ini=E().ini||(E().ini=Date.now()),D=new Set(E().dv||[]),cola=enColaT();let n=0;
    for(const r of S.sales){if(!r.refund||!r.club||r.club.q||r.at<ini||D.has(r.id))continue;const m=clubById(r.club.id),o=m&&m.srv&&S.sales.find(x=>x.n===r.of&&!x.refund&&x.club);if(!o||cola.has(o.id))continue;
      try{await con({accion:"devolucion",ticket:o.id,referencia:r.id,importe_cent:cen(-r.total)})}catch(e){if(!e.status||e.status>=500||e.status===401||e.status===403||e.status===429)throw e;console.warn("devolución",r.n,e.message)}
      D.add(r.id);E().dv=[...D].slice(-300);n++}
    if(n)save()}

  /* ---------- 3. las ofertas ---------- */
  const cfgO=()=>{const c=S.settings.appOfe||(S.settings.appOfe={});c.off=c.off||{};c.f=c.f||{};return c};
  const may=t=>{t=String(t||"").trim();return t&&t===t.toUpperCase()?t[0]+t.slice(1).toLowerCase():t};
  const med=q=>{q=String(q||"").trim();const m=q.match(/^(\d+(?:[.,]\d+)?)\s*(KILOS?|KGS?|GRAMOS?|GRS?|G|LITROS?|LTS?|L|CL|ML)\.?$/i),u=m&&m[2].toLowerCase();return m?m[1]+" "+(u[0]==="k"?"kg":u[0]==="g"?"g":u[0]==="l"?"L":u):may(q)};
  const nom=t=>may(t).replace(/(\d)\s?(l|ml|cl|g|kg)\b/g,(x,a,u)=>a+" "+(u==="l"?"L":u)),num=n=>Number.isInteger(r2(n))?String(r2(n)):r2(n).toLocaleString("es-ES",{minimumFractionDigits:2,maximumFractionDigits:2}),eu=n=>num(n)+" €";
  const pre=p=>{p=String(p||"").trim().replace(/\s*€$/,"").replace(".",",");return /^\d+(,\d{1,2})?$/.test(p)?p+" €":null};
  const pfm=t=>String(t).replace(/ 100 ml| \(mujer\)/g,""),slug=t=>String(t).replace(/ \(mujer\)/g,"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
  const oO=L=>L.length<2?L[0]||"":L.slice(0,-1).join(", ")+" o "+L[L.length-1];
  async function laLista(){const v=await visorImgs(),I=(v.items&&v.itemsVer===2)?v.items:VOF_DEF(),F=window.VISOR_OFERTAS||{},L=[],c=cfgO();
    for(const o of I){if(o.on===false||o.t!=="precio"||!String(o.n||"").trim()||!pre(o.p))continue;const f=o.img?huella(o.img):o.foto&&F[o.foto]?"fabrica"+o.foto:null;
      L.push({ref:"visor:"+o.id,titulo:nom(o.n),cantidad:med(o.q)||null,descripcion:String(o.sub||"").trim()||null,precio_ahora:pre(o.p),precio_antes:pre(o.antes),etiqueta:may(o.tag)||(o.x2?"Doble puntos":null),solo_socios:false,foto:f,img:async()=>o.img||F[o.foto],de:"visor"})}
    for(const o of S.offers){if(!offerLive(o)||o.ejemplo)continue;const P=o.pids.map(prod).filter(Boolean);if(!P.length)continue;const N=P.map(p=>nom(pfm(p.name))),u=o.perfu?" perfumes":" unidades",uno=P.length===1?P[0]:null,suyo=nom(String(o.name||"").replace(/^De la mano: /,"").replace(/\s*\([^)]*\d[^)]*\)$/,""));
      const x={ref:(o.perfu?"pf:"+P.map(p=>slug(p.name)).sort().join("+"):"oferta:"+o.id).slice(0,300),titulo:/^De la mano: /.test(o.name||"")?suyo:o.perfu||!suyo?(N.length<3?oO(N):suyo||oO(N.slice(0,3))):suyo,cantidad:null,descripcion:o.perfu&&N.length>2?oO(N):null,precio_ahora:null,precio_antes:null,etiqueta:null,solo_socios:!!o.socio,desde:o.from||null,hasta:o.to||null,de:"oferta"};
      if(o.type==="nx"){x.cantidad=o.n+u;x.precio_ahora=eu(o.price)}
      else if(o.type==="precio"){x.cantidad=uno&&uno.type==="kg"?"1 kg":null;x.precio_ahora=eu(o.price);if(uno&&uno.price>o.price)x.precio_antes=eu(uno.price)}
      else if(o.type==="pct"){if(uno&&uno.price>0){x.cantidad=uno.type==="kg"?"1 kg":null;x.precio_ahora=eu(uno.price*(1-o.pct/100));x.precio_antes=eu(uno.price);x.etiqueta="−"+num(o.pct)+" %"}else x.precio_ahora="−"+num(o.pct)+" %"}
      else if(o.type==="llevapaga"){x.cantidad="Llevas "+o.n+" y pagas "+(o.m||1);x.precio_ahora=o.n+"x"+(o.m||1)}
      else if(o.type==="segunda"){x.cantidad="En la 2ª unidad";x.precio_ahora="−"+num(o.pct)+" %"}else continue;
      if(L.some(y=>y.de==="visor"&&sinTil(y.titulo)===sinTil(x.titulo)&&y.precio_ahora===x.precio_ahora))continue;      // la misma puesta en los dos sitios: sale una vez
      const k=c.f[x.ref],p=P.find(p=>/^data:image\/(jpeg|png|webp);base64,/.test(p.img||""));x.foto=k||(p?huella(p.img):null);x.img=async()=>k?await idbGet("fotos","apo-"+k):p?p.img:null;L.push(x)}
    return L}
  /* una foto con el fondo blanco se enseña entera; una de verdad llena el recuadro */
  const llena=d=>new Promise(r=>{const i=new Image();i.onload=()=>{try{const c=document.createElement("canvas"),w=c.width=40,h=c.height=40,g=c.getContext("2d");g.drawImage(i,0,0,w,h);const D=g.getImageData(0,0,w,h).data;let b=0,t=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(x<2||y<2||x>w-3||y>h-3){const k=(y*w+x)*4;t++;if(Math.min(D[k],D[k+1],D[k+2])>232)b++}r(b/t<.6)}catch(e){r(true)}};i.onerror=()=>r(true);i.src=d});
  /* el servidor admite fotos de hasta 2 MB: una más grande se achica antes de mandarla */
  const achica=d=>new Promise(r=>{const i=new Image();i.onload=()=>{const k=Math.min(1200/i.width,1200/i.height,1),c=document.createElement("canvas");c.width=Math.round(i.width*k);c.height=Math.round(i.height*k);const g=c.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,c.width,c.height);g.drawImage(i,0,0,c.width,c.height);r(c.toDataURL("image/jpeg",.85))};i.onerror=()=>r(d);i.src=d});
  async function ofertas(ya){if(!manda())return;const L=await laLista(),off=cfgO().off,M=L.filter(o=>!off[o.ref]).map(({img,de,...o})=>o),h=huella(JSON.stringify(M)),z=E();
    if((!L.length&&!z.ofH)||(!ya&&h===z.ofH&&z.ofD===today()&&Date.now()-(z.ofA||0)<6*36e5))return;
    const r=await con({accion:"ofertas",ofertas:M}),sin=new Set(r.sin_foto||[]);
    for(const ref of r.manda_foto||[]){const o=L.find(x=>x.ref===ref),f0=o&&await o.img();if(!f0)continue;const f=f0.length>18e5||!/^data:image\/(jpeg|png|webp);base64,/.test(f0)?await achica(f0):f0;
      try{await con({accion:"oferta_foto",ref,hash:o.foto,foto:f,llena:await llena(f)},60000);sin.delete(ref)}catch(e){if(!e.status||e.status>=500||e.status===401)throw e;console.warn("foto",ref,e.message)}}
    Object.assign(E(),{ofH:h,ofD:today(),ofA:Date.now(),ofS:[...sin],ofN:M.length-sin.size});save()}
  /* Gestión → Marketing → Ofertas en la app */
  async function screenOfe(){if(!isBoss())return;const c=cfgO(),sin=new Set(E().ofS||[]),falta=o=>!o.foto&&(sin.has(o.ref)||!E().ofA),L=(await laLista()).sort((a,b)=>falta(b)-falta(a)),n=L.filter(o=>!c.off[o.ref]&&!falta(o)).length,F=await Promise.all(L.map(o=>o.foto?o.img():null));
    modal(H("Ofertas en la app")+`<p class="note" style="font-size:14px">Son las ofertas que tienes puestas en la caja: las de «Ofertas» y las de la pantalla del cliente. Lo que cambies allí cambia aquí y en la app, solo.</p>
     <div class="${n?"okbox":"warnbox"}" style="font-size:16px">${!nueva()?"La app todavía no recibe las ofertas de la caja: falta poner al día su servidor.":n===1?"1 oferta en la app":n+" ofertas en la app"}${(k=>k?" · "+k+" sin foto: no "+(k===1?"sale":"salen")+" hasta que se la pongas":"")(L.filter(o=>!c.off[o.ref]&&falta(o)).length)}</div>
     <div class="tbl" style="max-height:56vh"><table><thead><tr><th></th><th>Oferta</th><th class="r">Precio</th><th>En la app</th><th></th></tr></thead><tbody>${L.map((o,i)=>`<tr><td style="width:64px">${F[i]?`<img alt="" src="${F[i]}" style="width:56px;height:56px;object-fit:contain;border-radius:8px;background:#fff">`:""}</td>
       <td><b>${esc(o.titulo)}</b><div class="note">${esc([o.cantidad,o.descripcion].filter(Boolean).join(" · "))}</div></td><td class="r num"><b>${esc(o.precio_ahora)}</b>${o.precio_antes?`<div class="note"><s>${esc(o.precio_antes)}</s></div>`:""}</td>
       <td style="white-space:nowrap"><label class="row" style="flex-wrap:nowrap"><input type="checkbox" data-aon="${i}"${c.off[o.ref]?"":" checked"} aria-label="Sale en la app"> <span class="note">${c.off[o.ref]?"No sale":falta(o)?"<b>Falta la foto</b>":"Sale"}</span></label></td>
       <td class="r" style="white-space:nowrap">${o.de==="visor"?"":`<label class="btn small${falta(o)?" primary":""}" for="aof${i}">${o.foto?"Cambiar foto":"Poner foto"}</label><input type="file" id="aof${i}" data-afo="${i}" accept="image/*" hidden>`}</td></tr>`).join("")||'<tr><td colspan="5" class="empty">No hay ofertas puestas en la caja.</td></tr>'}</tbody></table></div>`,true);
    const otra=()=>{save();if(lista()&&nueva())ofertas(true).then(()=>{if($("[data-aon]"))screenOfe()},falla);screenOfe()};
    $$("[data-aon]").forEach(b=>b.onchange=()=>{const o=L[+b.dataset.aon];if(b.checked)delete c.off[o.ref];else c.off[o.ref]=1;otra()});
    $$("[data-afo]").forEach(b=>b.onchange=async()=>{const f=b.files[0];if(!f)return;try{const d=await resizeImage(f,900,.85),k=huella(d);await idbPut("fotos","apo-"+k,d);c.f[L[+b.dataset.afo].ref]=k;otra();toast("Foto puesta")}catch(e){toast("Esa foto no se puede abrir")}})}
  const _go=go,_ges=gestion;go=function(w){if(w==="appofe"){screenOfe();return}return _go(w)};
  gestion=function(){_ges();const b=$('.gmenu [data-g="offers"]');if(!b||!cloOn())return;const n=(E().ofS||[]).filter(r=>!cfgO().off[r]).length;
    b.insertAdjacentHTML("afterend",`<button data-g="appofe">${ic("percent")}<b>Ofertas en la app</b><span>Las que ven tus clientes en el móvil</span>${n?`<span class="badge">${n}</span>`:""}</button>`);$('[data-g="appofe"]').onclick=()=>go("appofe")};

  /* ---------- 4. las copias ---------- */
  enlaceCopia=async o=>{try{const v=await visorImgs();if(v.items||v.photo||v.logo||(v.offers||[]).length)o.visor=v}catch(e){}
    if(nueva()&&manda()&&Date.now()>yo.no)try{if(!yo.cop||Date.now()-yo.cop.at>6e5)yo.cop={at:Date.now(),d:await con({accion:"copia"},60000)};o.club=yo.cop.d;E().cop=Date.now()}catch(e){console.warn("copia del Club",e.message)}return o};
  /* los carteles del visor solo estaban en este ordenador: se guardan con lo demás, para que vuelvan si se pone otro */
  async function carteles(){const v=await _idbGet("kv","visorimgs");
    if(v==null){if(!S.visorCopia)return;const o=JSON.parse(JSON.stringify(S.visorCopia)),pon=async x=>{for(const k in x){const y=x[k];if(typeof y==="string"&&y.startsWith("@@vis-"))x[k]=await idbGet("fotos",y.slice(2))||"";else if(y&&typeof y==="object")await pon(y)}};await pon(o);if(Array.isArray(o.offers))o.offers=o.offers.filter(Boolean);await visorImgsSave(o);return}
    if(!manda())return;const F=new Map(),t=JSON.stringify(v,(k,x)=>{if(typeof x!=="string"||x.length<400||!x.startsWith("data:"))return x;const n="vis-"+huella(x);F.set(n,x);return "@@"+n}),h=huella(t);if(h===E().visH&&S.visorCopia)return;
    for(const [k,x] of F)if(!(await _idbGet("fotos",k)))await idbPut("fotos",k,x);S.visorCopia=JSON.parse(t);E().visH=h;save()}

  /* ---------- cada minuto, y al momento después de cobrar ---------- */
  async function toca(){if(yo.ocu||!lista()||Date.now()<yo.no)return;yo.ocu=true;
    try{if((S.cloQ||[]).length){await _cola();for(let i=0;i<40&&cloBusy;i++)await new Promise(k=>setTimeout(k,250))}   // primero suben las compras que esperaban; después, sus tickets
      if(!yo.vis){await carteles();yo.vis=true}await trae();await devueltas();await tickets();await ofertas();await carteles()}catch(e){falla(e);if(!e.status)console.warn("enlace con la app",e.message)}finally{yo.ocu=false}}
  const _cola=cloCola;cloCola=async function(){const n=(S.cloQ||[]).length;await _cola();if(n&&!(S.cloQ||[]).length&&nueva())setTimeout(toca,400)};
  setTimeout(toca,7000);setInterval(toca,60000);window.addEventListener("online",()=>setTimeout(toca,2500));

  /* cómo va, en «Club Suhail online» */
  const _onl=screenClubOnline;
  screenClubOnline=function(){_onl();const m=$("#coMsg");if(!m||!cloOn())return;const z=E(),h=t=>t?nbHace(t):"todavía no",so=S.club.members.filter(x=>x.srv&&x.estado==="activa");
    m.insertAdjacentHTML("beforebegin",`<div class="secttl" style="padding:8px 0 0">La app de los clientes</div>${!z.ok?`<div class="warnbox">${yo.err&&!/desconocida/i.test(yo.err)?esc(yo.err):"El servidor de la app todavía no está puesto al día. La caja sigue sumando puntos igual."}</div>`:`<p class="note" style="font-size:14px;line-height:1.7;margin:0">Socios: <b>${so.length}</b>, ${so.filter(x=>x.app).length} con la app · mirado ${h(z.ok)}<br>Tickets con sus productos mandados: <b>${(z.tk||[]).length}</b><br>Ofertas en la app: <b>${z.ofN||0}</b>${(z.ofS||[]).length?` · sin foto ${z.ofS.length}`:""} · ${h(z.ofA)}<br>Copia de la app con la de la caja: ${h(z.cop)}</p>`}`)};
})()}catch(e){console.error("enlace con la app",e)}

