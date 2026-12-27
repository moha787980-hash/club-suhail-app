/* Pedir desde el móvil (Kebab): la carta con sus fotos, cada plato con sus opciones, el carrito y el pedido en marcha.
   Necesita catalogo.js (la carta y las cuentas) y club.js (pantallas y sesión). Los toques de aquí llevan data-p="acción:dato". */
const Pedir = {
  MARCHA: ['recibido', 'preparando', 'listo'],
  di(t) { let e = $('#dice'); if (!e) { e = document.createElement('p'); e.id = 'dice'; e.className = 'solo-voz'; e.setAttribute('aria-live', 'polite'); document.body.append(e); } e.textContent = ''; setTimeout(() => { e.textContent = t; }, 50); }, // para quien usa lector de pantalla
  llena: (u) => (/-ll(-t)?\.|\/fotos\//.test(u || '') ? ' llena' : ''),                      // foto con su fondo: llena el hueco. Recortada: se ve entera
  img: (u, clase) => `<img src="${esc(Carta.mini(u))}" alt="" width="440" height="352" loading="lazy" decoding="async"${clase ? ` class="${clase}"` : ''}>`,
  precio(p) { if (p.precio == null) return ''; const d = Carta.desde(p); return `${d.desde ? '<i>Desde</i> ' : ''}${euros(d.cent)}${p.antes ? ` <s>${euros(p.antes)}</s>` : ''}`; },
  directo: (p) => Carta.grupos(p).every((g) => !g.min || g.defecto || g.opciones.length === 1),   // se puede añadir sin preguntar nada
  // La tarjeta de un plato: foto, nombre, precio y el botón de añadir
  tarjeta(p) {
    const fuera = Carta.agotado(p), et = p.etiquetas || [];
    return `<article class="pl${fuera ? ' fuera' : ''}"><button class="pl-v" data-ve="plato-${p.ref}"><span class="pl-f${this.llena(p.foto)}">${this.img(p.foto)}${fuera ? '<em>Agotado hoy</em>' : p.antes ? '<em class="of">Oferta</em>' : et.includes('novedad') ? '<em class="nv">Nuevo</em>' : ''}</span><b>${uni(p.nombre)}</b>${p.detalle ? `<small>${uni(p.detalle)}</small>` : ''}<span class="pl-p">${this.precio(p)}</span></button>${Carta.enciende && !fuera && p.precio != null ? `<button class="pl-m" data-p="mas:${p.ref}" aria-label="Añadir ${esc(p.nombre)}">${ico('mas')}</button>` : ''}</article>`;
  },
  fila(t, l, nota) { return l.length ? `<div class="sobre"><h2>${t}</h2></div>${nota ? `<p class="info baja">${nota}</p>` : ''}<div class="tira pls">${l.map((p) => this.tarjeta(p)).join('')}</div>` : ''; },
  // Cómo va lo de pedir, en una frase
  como() {
    const p = Carta.pedidos; if (!Carta.enciende) return ''; if (p.pausa) return '<p class="estado para">Ahora mismo no cogemos pedidos por la app. Pide en el mostrador o prueba en un rato.</p>';
    const cierra = Carta.cuandoAbre(); if (cierra) return `<p class="estado para">Ahora está cerrado. ${cierra}.</p>`;
    return `<p class="estado">${p.modo === 'llegar' ? 'Pide aquí y paga en el mostrador. Lo preparamos cuando llegues.' : `Lo tienes en unos ${p.minutos} minutos. Pagas al recogerlo.`}</p>`;
  },

  // ---- un plato, con sus opciones ----
  P: { ref: '', sel: {}, n: 1, en: null, prepara: null, antes: new Map() },
  empiezaPlato(ref, atras) {
    const S = this.P, x = S.prepara, p = Carta.plato(ref); S.prepara = null; if (!p) return;
    if (atras && !x && S.antes.has(ref)) return Object.assign(S, S.antes.get(ref));           // ha vuelto atrás: como lo dejó
    const gusto = lee('clubSuhail.gusto') || {}, sel = {};
    for (const g of Carta.grupos(p)) {
      const vale = (id) => { const o = g.opciones.find((y) => y.id === id); return o && !Carta.fuera.has(id); }, viene = x && x.op && x.op[g.ref];
      sel[g.ref] = (viene ? viene.filter(vale) : g.tipo === 'elige' && g.max === 1 ? [g.defecto || (g.opciones.length === 1 ? g.opciones[0].id : gusto[g.ref])].filter(vale) : []).slice(0, g.max);   // el pan y la bebida de la última vez salen ya puestos
    }
    Object.assign(S, { ref, sel, n: (x && x.n) || 1, en: x && x.en != null ? x.en : null, de: !!(x && x.de) });
  },
  mas: (o) => (o.suma ? `+${euros(o.suma)}` : ''),
  grupo(g) {
    const id = `g-${g.ref}`, fuera = (o) => (Carta.fuera.has(o.id) ? ' disabled' : ''), pide = g.max > 1 ? `Elige ${g.max}` : 'Elige una';
    if (g.tipo === 'quita') return `<section class="gr" id="${id}"><header><h2>${esc(g.nombre)}</h2></header><p class="info">Toca lo que no quieras.</p><div class="chips">${g.opciones.map((o) => `<button class="chip" aria-pressed="false" data-p="op:${g.ref}:${o.id}">${esc(o.nombre)}</button>`).join('')}</div></section>`;
    if (g.tipo === 'extra') {
      const min = Math.min(...g.opciones.map((o) => o.suma || 0)), filas = g.opciones.map((o) => `<div class="ex" data-o="${g.ref}:${o.id}">${o.foto ? this.img(o.foto) : ''}<div><b>${esc(o.nombre)}</b>${o.nota ? `<small>${esc(o.nota)}</small>` : ''}${fuera(o) ? '<small>Hoy no queda</small>' : `<i>${this.mas(o) || 'Gratis'}</i>`}</div>${fuera(o) ? '' : `<span class="cuenta"><button data-p="qt:${g.ref}:${o.id}" aria-label="Quitar ${esc(o.nombre)}">${ico('menos')}</button><b>0</b><button data-p="op:${g.ref}:${o.id}" aria-label="Añadir ${esc(o.nombre)}">${ico('mas')}</button></span>`}</div>`).join('');
      return `<details class="gr desp" id="${id}"${g.opciones.length < 4 ? ' open' : ''}><summary><h2>${esc(g.nombre)}</h2><small>${min ? `Desde ${euros(min)}` : ''}</small>${ico('va')}</summary>${filas}</details>`;
    }
    const varias = g.max > 1, n = g.opciones.length, foto = g.opciones.some((o) => o.foto);
    return `<section class="gr" id="${id}"><header><h2>${esc(g.nombre)}</h2><span class="ped">${pide}</span></header><div class="ops ${foto ? '' : 'sinf '}c${n === 2 || n === 4 ? 2 : 3}" role="${varias ? 'group' : 'radiogroup'}" aria-label="${esc(g.nombre)}">${g.opciones.map((o) => `<div class="op-c"><button class="op"${varias ? '' : ' role="radio" aria-checked="false"'} data-p="op:${g.ref}:${o.id}"${fuera(o)}>${foto ? `<span>${o.foto ? this.img(o.foto) : ''}</span>` : ''}<b>${esc(o.nombre)}</b>${o.nota ? `<small>${esc(o.nota)}</small>` : ''}<i data-s="${o.id}">${fuera(o) ? 'Hoy no queda' : this.mas(o)}</i></button>${varias ? `<button class="op-q" data-p="qt:${g.ref}:${o.id}" aria-label="Quitar ${esc(o.nombre)}" hidden>${ico('menos')}</button><u hidden></u>` : `<u class="si">${ico('ok')}</u>`}</div>`).join('')}</div></section>`;
  },
  // «Hazlo menú por 1 € más»: pasa lo que ya ha elegido
  alMenu(p) {
    const m = p.menu && Carta.plato(p.menu.ref); if (!m || Carta.agotado(m) || !Carta.enciende) return ''; const l = Carta.linea({ ref: m.ref, n: 1, op: p.menu.op || {} }), d = l.p - p.precio, s = Carta.seccion(m.seccion);
    return d > 0 ? `<button class="alm" data-p="menu">${this.img(l.f)}<span><b>Hazlo menú por ${euros(d)} más</b>${s && s.nota ? `<small>${esc(s.nota)}</small>` : ''}</span>${ico('va')}</button>` : '';
  },
  // Cuando no se puede pedir desde la app: los precios de cada opción, a la vista
  precios(p) { const g = Carta.grupos(p).find((x) => x.tipo === 'elige' && x.opciones.some((o) => o.suma)); return g ? `<ul class="precios">${g.opciones.map((o) => `<li><span>${esc(o.nombre)}${o.nota ? `<small>${esc(o.nota)}</small>` : ''}</span><b>${euros((p.precio || 0) + (o.suma || 0))}</b></li>`).join('')}</ul>` : ''; },
  ALERGENOS: { gluten: 'Gluten', crustaceos: 'Crustáceos', huevo: 'Huevo', pescado: 'Pescado', cacahuetes: 'Cacahuetes', soja: 'Soja', lacteos: 'Lácteos', frutos: 'Frutos secos', apio: 'Apio', mostaza: 'Mostaza', sesamo: 'Sésamo', sulfitos: 'Sulfitos', altramuces: 'Altramuces', moluscos: 'Moluscos' },
  alergias(p) { const a = p.alergenos; return `<p class="info aler">${a ? (a.length ? `<b>Alérgenos:</b> ${a.map((x) => esc(this.ALERGENOS[x] || x)).join(', ').toLowerCase()}. ¿Dudas? Pregunta en el mostrador.` : 'No lleva ninguno de los 14 alérgenos que hay que declarar. ¿Dudas? Pregunta en el mostrador.') : '¿Tienes alguna alergia? Pregunta en el mostrador antes de pedir.'}</p>`; },
  plato(ref) {
    const p = Carta.plato(ref), P = Pedir; if (!p) return `<button class="redondo suelto" data-vuelve aria-label="Volver">${ico('volver')}</button><p class="caja nada">${Carta.D ? 'Ese plato ya no está en la carta.' : 'Cargando…'}</p><button class="cta" data-ve="carta">Ver la carta</button>`;
    const fuera = Carta.agotado(p), pide = Carta.enciende && !fuera && p.precio != null, s = Carta.seccion(p.seccion);
    return `<div class="fi"><div class="fi-f${P.llena(p.foto)}"><img id="fiF" src="${esc(p.foto || '')}" alt="${esc(p.nombre)}" width="960" height="768"><button class="redondo" data-vuelve aria-label="Volver">${ico('volver')}</button></div>
      <h1>${uni(p.nombre)}</h1>${p.descripcion || p.texto ? `<p class="fi-q">${uni(p.texto)}</p>` : ''}${p.lleva && !p.texto ? `<p class="fi-q">${p.lleva.map(uni).join(', ')}.</p>` : ''}
      <p class="fi-p"><b>${pide ? euros(p.precio) : P.precio(p)}</b>${p.antes ? `<s>${euros(p.antes)}</s><small>Precio más bajo de los últimos 30 días: ${euros(p.antes)}</small>` : ''}</p>
      ${fuera ? '<p class="estado para">Se ha acabado por hoy.</p>' : ''}${pide ? P.alMenu(p) + Carta.grupos(p).map((g) => P.grupo(g)).join('') : P.precios(p)}
      ${p.saber ? `<section class="saber"><h2>${esc(p.saber.t)}</h2><p>${esc(p.saber.x)}</p></section>` : ''}${P.alergias(p)}
      ${pide ? `<div class="pie"><span class="cuenta g"><button data-p="n:-1" aria-label="Uno menos">${ico('menos')}</button><b id="fiN" aria-live="polite">1</b><button data-p="n:1" aria-label="Uno más">${ico('mas')}</button></span><button class="cta" id="fiC" data-p="echa">Añadir</button></div>` : fuera ? '' : CLUB.sinPedir ? CLUB.sinPedir(this) : ''}</div>`;
  },
  // Pone en la pantalla lo elegido, sin volver a dibujarla: ni parpadea la foto ni se mueve nada
  refresca() {
    const S = this.P, p = Carta.plato(S.ref); if (!p || !$('#fiC')) return; const l = Carta.linea({ ref: S.ref, n: S.n, op: S.sel }), c = Carta.claves(S.sel);
    for (const g of Carta.grupos(p)) {
      const ids = S.sel[g.ref] || [], sec = $(`#g-${g.ref}`); if (!sec) continue; const faltan = g.min - ids.length, ped = $('.ped', sec);
      if (ped) { ped.textContent = faltan > 0 ? (g.max > 1 ? `Elige ${g.max}${ids.length ? `, llevas ${ids.length}` : ''}` : 'Elige una') : 'Listo'; ped.classList.toggle('ya', faltan <= 0); }
      for (const o of g.opciones) {
        const n = ids.filter((x) => x === o.id).length;
        if (g.tipo === 'extra') { const e = $(`[data-o="${g.ref}:${o.id}"]`, sec); if (e) { e.classList.toggle('on', n > 0); const b = $('.cuenta b', e); if (b) b.textContent = n; } continue; }
        const b = $(`[data-p="op:${g.ref}:${o.id}"]`, sec); if (!b) continue;
        if (g.tipo === 'quita') { b.setAttribute('aria-pressed', !!n); b.setAttribute('aria-label', (n ? 'Sin ' : 'Quitar ') + o.nombre.toLowerCase()); continue; }
        const caja = b.parentNode; caja.classList.toggle('on', !!n); if (g.max === 1) b.setAttribute('aria-checked', !!n); else { const q = $('.op-q', caja), u = $('u', caja); q.hidden = u.hidden = !n; u.textContent = n; b.setAttribute('aria-label', `${o.nombre}${n ? `, ${n}` : ''}`); }
        if (!b.disabled) { const s = Carta.suma(o, c); $('[data-s]', b).textContent = s ? `+${euros(s)}` : ''; }
      }
    }
    const f = $('#fiF'); if (f.getAttribute('src') !== l.f) { const i = new Image(); i.onload = () => { if (this.P.ref === p.ref && $('#fiF')) $('#fiF').src = l.f; }; i.src = l.f; }
    $('#fiN').textContent = S.n; const pausa = Carta.pedidos.pausa, C = $('#fiC'); C.disabled = !!pausa;
    C.innerHTML = pausa ? 'Ahora no cogemos pedidos' : l.falta ? `<span>${l.falta.max > 1 ? 'Faltan opciones' : 'Elige antes'}</span><b>${euros(l.i)}</b>` : `<span>${S.en == null ? 'Añadir' : 'Guardar'}</span><b>${euros(l.i)}</b>`;
    $('[data-p="n:-1"]').disabled = S.n <= 1; S.antes.set(S.ref, { ref: S.ref, sel: structuredClone(S.sel), n: S.n, en: S.en });
  },
  elige(gr, id, quita) {
    const S = this.P, g = Carta.grupos(Carta.plato(S.ref)).find((x) => x.ref === gr), l = [...(S.sel[gr] || [])], i = l.lastIndexOf(id); if (!g) return;
    if (quita) { if (i >= 0) l.splice(i, 1); }
    else if (g.tipo === 'quita') i >= 0 ? l.splice(i, 1) : l.push(id);
    else if (g.max === 1) { l.length = 0; l.push(id); }
    else if (!g.repite && i >= 0) l.splice(i, 1);
    else if (l.length < g.max) l.push(id);
    else if (g.tipo === 'extra') return toast(`Como mucho, ${g.max} en «${g.nombre}»`);
    else { const otro = l.findIndex((x) => x !== id); if (otro < 0) return; l.splice(otro, 1); l.push(id); }   // ya están todas: cambia una por esta
    S.sel[gr] = l; if (g.tipo === 'elige' && g.max === 1 && ['pan', 'bebida'].includes(gr)) pon('clubSuhail.gusto', { ...lee('clubSuhail.gusto'), [gr]: id });
    this.refresca();
  },
  echa() {
    const S = this.P, l = Carta.linea({ ref: S.ref, n: S.n, op: S.sel });
    if (l.falta) { const s = $(`#g-${l.falta.ref}`); s.classList.remove('mira'); void s.offsetWidth; s.classList.add('mira'); s.scrollIntoView({ block: 'center', behavior: quieto() ? 'auto' : 'smooth' }); return; }
    if (l.mal) return toast(l.mal, true);
    const cambia = S.en != null; Cesta.pon({ ref: S.ref, n: S.n, op: S.sel }, S.en); S.antes.delete(S.ref); this.di(cambia ? 'Cambiado' : `Añadido: ${l.t}`); if (navigator.vibrate) try { navigator.vibrate(15); } catch (e) {} if (S.de && (history.state || {}).n > 1) history.go(-2); else Club.vuelve(); // desde «Hazlo menú» se salta la ficha del plato suelto
  },

  // ---- el carrito ----
  linea(l, i) {
    const p = Carta.plato(l.ref), mal = l.mal || (l.falta ? `Falta: ${l.falta.nombre}` : '');
    return `<article class="li${mal ? ' mal' : ''}" data-i="${i}">${this.img(l.f || 'img/logo-kebab.webp')}<div class="li-t"><b>${uni(l.t)}</b>${l.op.length ? `<small>${esc(Carta.resumen(l.op))}</small>` : ''}${mal ? `<em>${esc(mal)}</em>` : ''}${p && (p.opciones || []).length ? `<button class="enlace" data-p="cambia:${i}">Cambiar</button>` : ''}</div><div class="li-d"><b>${mal && l.mal ? '' : euros(l.i)}</b><span class="cuenta"><button data-p="ln:${i}:-1" aria-label="${l.n > 1 ? 'Uno menos' : 'Quitar'}">${ico(l.n > 1 ? 'menos' : 'borra')}</button><b>${l.n}</b><button data-p="ln:${i}:1" aria-label="Uno más"${l.n >= 20 || l.mal ? ' disabled' : ''}>${ico('mas')}</button></span></div></article>`;
  },
  // Lo que va bien con lo que ya lleva: lo dice cada apartado de la carta
  combina(c) {
    const hay = new Set(c.lineas.map((l) => l.ref)), bebe = c.lineas.some((l) => l.op.some((o) => o.g === 'bebida')), L = [];
    for (const l of c.lineas) { const p = Carta.plato(l.ref), s = p && Carta.seccion(p.seccion); for (const r of (s && s.combina) || []) { const x = Carta.plato(r); if (x && !hay.has(r) && !Carta.agotado(x) && !L.includes(x) && !(r === 'lata' && bebe)) L.push(x); } }
    return L.slice(0, 6);
  },
  // Los cupones y premios que se pueden meter en el pedido
  vales(suma, lineas) {
    const D = Club.D, y = Club.yo, L = [];
    for (const o of D.ofertas || []) { if (!o.cupon || !o.dto_tipo || (y && y.canjes.some((k) => k.oferta_id === o.id && k.estado === 'entregado'))) continue;
      const v = { oferta: { id: o.id, titulo: o.titulo, foto: o.foto_url, dto_tipo: o.dto_tipo, dto_valor: o.dto_valor, dto_minimo: o.dto_minimo, dto_producto: o.dto_producto } }, q = Cesta.quita(v, lineas, suma), p = Carta.plato(o.dto_producto);
      L.push({ v, id: 'o' + o.id, t: o.titulo, f: o.foto_url || (p && p.foto), q, no: q ? '' : suma < (o.dto_minimo || 0) ? `Para pedidos de ${euros(o.dto_minimo)} o más` : p ? `Añade antes: ${p.nombre}` : 'No vale para este pedido' }); }
    if (y && !Club.cerrado) for (const x of D.premios || []) { const p = x.producto && Carta.plato(x.producto); if (!p || x.stock <= 0) continue;
      const v = { premio: { id: x.id, nombre: x.nombre, producto: x.producto } }, q = Cesta.quita(v, lineas, suma); L.push({ v, id: 'p' + x.id, t: `${x.nombre} · ${num(x.puntos)} puntos`, f: x.foto_url || p.foto, q, no: y.puntos < x.puntos ? `Te faltan ${plural(x.puntos - y.puntos, 'punto', 'puntos')}` : q ? '' : `Añade antes: ${p.nombre}` }); }
    return L;
  },
  carrito() {
    const P = Pedir, c = Cesta.cuentas(), y = this.yo, m = Carta.pedidos, cab = `<header class="alto"><button class="redondo" data-vuelve aria-label="Volver">${ico('volver')}</button><h1>Tu pedido</h1></header>`;
    if (!c.n) return `${cab}<section class="vacio"><img src="img/k/kebabs.webp" alt="" width="960" height="768"><h2>Aún no has puesto nada</h2><p>Elige en la carta y lo verás aquí.</p><button class="cta" data-ve="carta">Ver la carta</button></section>${P.repite(this)}`;
    const v = Cesta.vale, hay = P.vales(c.suma, c.lineas), comb = P.combina(c), H = m.modo === 'antes' ? Carta.huecos() : [];
    return `${cab}${P.como()}<section class="caja lis">${c.lineas.map((l, i) => P.linea(l, i)).join('')}<button class="fila mas" data-ve="carta">${ico('mas')}<b>Añadir algo más</b></button></section>
      ${comb.length ? `<div class="sobre"><h2>¿Te falta algo?</h2></div><div class="tira pls">${comb.map((p) => P.tarjeta(p)).join('')}</div>` : ''}
      ${v ? `<section class="caja"><div class="fila val"><div><b>${esc(v.oferta ? v.oferta.titulo : v.premio.nombre)}</b><small>${c.dto ? `Te quita ${euros(c.dto)}` : esc((hay.find((x) => x.id === (v.oferta ? 'o' + v.oferta.id : 'p' + v.premio.id)) || {}).no || 'No vale para este pedido')}</small></div><button class="enlace" data-p="quitavale">Quitar</button></div></section>` : hay.length ? `<section class="caja"><button class="fila va" data-p="vales"><div><b>Usar un cupón o un premio</b><small>${plural(hay.filter((x) => !x.no).length, 'vale', 'valen')} para este pedido</small></div>${ico('va')}</button></section>` : ''}
      ${H.length ? `<label class="fld"><span>¿Cuándo vienes?</span><select id="pH"><option value="">Cuanto antes, en unos ${m.minutos} min</option>${H.slice(1).map((h) => `<option value="${h.iso.slice(0, 16)}"${(Cesta.para || '').slice(0, 16) === h.iso.slice(0, 16) ? ' selected' : ''}>${h.t}</option>`).join('')}</select></label>` : ''}
      <label class="fld"><span>¿Algo que tengamos que saber?</span><textarea id="pNota" rows="2" maxlength="200" placeholder="Por ejemplo: la carne muy hecha">${esc(Cesta.nota)}</textarea></label><p class="info">Si tienes una alergia, dilo en el mostrador.</p>
      ${y ? '' : `<section class="caja datos"><div class="b"><h2>Tus datos</h2><p class="info">Para llamarte por tu nombre cuando esté listo.</p><label class="fld"><span>Nombre</span><input id="pN" autocomplete="given-name" maxlength="60"></label><label class="fld"><span>Teléfono móvil</span><input id="pT" type="tel" inputmode="tel" autocomplete="tel" maxlength="16"></label>
        <label class="chk"><input type="checkbox" id="pC"><span>Tengo ${CLUB.edad} años o más y acepto las ${enlaza('condiciones', 'condiciones')}.</span></label><label class="chk"><input type="checkbox" id="pO"><span>Quiero recibir ofertas de ${esc(CLUB.nombre)}. Lo puedo quitar cuando quiera.</span></label>
        <p class="info mt">${esc(CLUB.titular || CLUB.nombre)} usa tu nombre, tu teléfono y tus pedidos para prepararlos. ${enlaza('privacidad', 'Privacidad')}</p><p class="mt"><button class="enlace" data-p="tengo">Ya tengo cuenta</button></p></div></section>`}
      <section class="caja sumas"><p><span>${plural(c.n, 'producto', 'productos')}</span><span>${eur(c.suma)}</span></p>${c.dto ? `<p class="dto"><span>Descuento</span><span>−${eur(c.dto)}</span></p>` : ''}<p class="tot"><span>Total</span><span>${eur(c.total)}</span></p><p class="info">${y ? `A nombre de ${esc(y.nombre)}. ` : ''}Se paga en el mostrador.</p></section>
      <p class="err" id="pE" role="alert"></p>
      <div class="pie"><button class="cta" id="pB" data-p="pide"${m.pausa || !Carta.enciende ? ' disabled' : ''}><span>${m.pausa || !Carta.enciende ? 'Ahora no cogemos pedidos' : 'Pedir'}</span><b>${euros(c.total)}</b></button></div>`;
  },
  async pide(b) {
    const er = (t) => { const e = $('#pE'); if (e) { e.textContent = t; e.scrollIntoView({ block: 'center' }); } }, c = Cesta.cuentas(); er('');
    const i = c.lineas.findIndex((l) => l.mal || l.falta); if (i >= 0) { $(`.li[data-i="${i}"]`).scrollIntoView({ block: 'center', behavior: quieto() ? 'auto' : 'smooth' }); return toast('Mira ese plato antes de pedir', true); }
    const antes = b.innerHTML; b.disabled = true; b.textContent = 'Enviando…';
    try {
      if (!Club.yo && !await this.crea(er)) return;
      const r = await Cesta.pide(); if (r.error) return await this.noPudo(r, er);
      if (!r.ya) Club.D.comandas = [r, ...(Club.D.comandas || [])]; Club.guarda(); Club.ve('comanda-' + r.id, true); if (r.ya) toast('Tu pedido ya había llegado'); Club.trae(true); this.vigila();
    } catch (e) { er(e.red ? 'No hay internet. Toca «Pedir» otra vez: si el pedido ya nos llegó, no sale dos veces.' : e.message); }
    finally { const x = $('#pB'); if (x) { x.disabled = false; x.innerHTML = antes; } }
  },
  // La cuenta se hace aquí mismo, con el primer pedido
  async crea(er) {
    const v = (id) => ($('#' + id) || {}).value || '', tel = v('pT').replace(/\D/g, '');
    const falta = v('pN').trim().length < 2 ? ['Escribe tu nombre.', 'pN'] : tel.length < 9 ? ['Escribe tu teléfono, con sus 9 cifras.', 'pT'] : !$('#pC').checked ? ['Acepta las condiciones para seguir.', 'pC'] : null;
    if (falta) { const c = $('#' + falta[1]), l = c.closest('label'); l.classList.add('mal2'); l.dataset.falta = falta[0]; this.di(falta[0]); c.focus({ preventScroll: true }); l.scrollIntoView({ block: 'center', behavior: quieto() ? 'auto' : 'smooth' }); return false; }
    if (!Api.ses) await Api.entrarAnonimo();
    const r = await Api.rpc('app_alta', { p_nombre: v('pN').trim(), p_telefono: tel, p_acepta_datos: true, p_acepta_ofertas: $('#pO').checked, p_cumple: null, p_club: CLUB.club, p_codigo: (!Club.cerrado && Tarjeta.numero) || null });
    if (r.error) { er(r.error.replace('Entra con «Ya tengo tarjeta»', 'Toca «Ya tengo cuenta»')); if (!/ya tiene una cuenta/i.test(r.error)) return false; }
    document.activeElement.blur(); await Club.trae(true); return !!Club.yo;
  },
  async noPudo(r, er) {
    if (r.por === 'cuenta') { Club.tras = 'pedido'; Club.ve('entrar'); return; }
    if (['precio', 'linea', 'apagado', 'pausa', 'cupon', 'hora', 'cerrado'].includes(r.por)) { await Carta.trae().catch(() => {}); if (r.por === 'cupon') Cesta.vale = null; if (r.por === 'hora') Cesta.para = null; Cesta.guarda(); await Club.trae(true); }
    er(r.por === 'precio' ? `El precio ha cambiado mientras pedías. Ahora son ${eur(r.total)}: míralo y toca «Pedir» otra vez.` : r.error);
  },

  // ---- el pedido, ya hecho ----
  vivas: (C) => (C.D.comandas || []).filter((k) => Pedir.MARCHA.includes(k.estado)),
  hora: (f) => new Date(f).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: 'numeric', minute: '2-digit' }),
  dicho(k) { // [título, qué hacer]
    const t = k.lista_para && this.hora(k.lista_para);
    return { recibido: k.antes ? ['Pedido enviado', 'Esperando a que la tienda lo confirme.'] : ['Di tu número al llegar', 'Paga en el mostrador y lo preparamos en ese momento.'], preparando: ['Lo estamos preparando', t ? `Listo sobre las ${t}.${k.cobrado ? '' : ' Pagas al recogerlo.'}` : ''], listo: ['¡Está listo!', `Recógelo en el mostrador${k.cobrado ? '' : ' y paga allí'}.`],
      entregado: ['Que aproveche', 'Gracias por venir.'], cancelado: ['Pedido cancelado', k.motivo ? k.motivo + '.' : ''], no_recogido: ['No recogido', 'Este pedido se quedó en la tienda.'] }[k.estado];
  },
  pasos(k) { const L = k.antes ? ['recibido', 'preparando', 'listo'] : ['recibido', 'preparando', 'listo'], n = L.indexOf(k.estado); return n < 0 ? '' : `<ol class="pasos">${[k.antes ? 'Enviado' : 'Pedido', k.antes ? 'En cocina' : 'Pagado y en cocina', 'Listo'].map((t, i) => `<li class="${i < n || k.estado === 'listo' ? 'ya' : i === n ? 'va' : ''}"><i></i>${t}</li>`).join('')}</ol>`; },
  // La tarjeta de arriba del inicio cuando hay un pedido en marcha
  activa(C) { return this.vivas(C).map((k) => { const [t, x] = this.dicho(k); return `<button class="act e-${k.estado}" data-ve="comanda-${k.id}"><span class="act-n">${k.numero}</span><span><b>${t}</b><small>${esc(x)}</small></span>${ico('va')}</button>`; }).join(''); },
  comanda(con) {
    const P = Pedir, k = (this.D.comandas || []).find((x) => x.id === +con), cab = (t) => `<header class="alto"><button class="redondo" data-vuelve aria-label="Volver">${ico('volver')}</button><h1>${t}</h1></header>`;
    if (!k) return `${cab('Pedido')}<p class="caja nada">${this.sinRed || this.D.comandas ? 'No encontramos ese pedido.' : 'Cargando…'}</p>`;
    const [t, x] = P.dicho(k), viva = P.MARCHA.includes(k.estado), qr = k.estado === 'recibido' && !k.antes, wa = ((this.D.negocio || {}).enlaces || {}).whatsapp;
    return `${cab(viva ? 'Tu pedido' : `Pedido ${k.numero}`)}<section class="com e-${k.estado}"><p class="com-t">${t}</p>${viva ? `<p class="com-n"><small>Pedido</small>${k.numero}</p>` : ''}<p>${esc(x)}</p>${P.pasos(k)}</section>
      ${qr ? `<section class="caja cqr">${codigoQRSVG(k.codigo)}<p class="num letras">${esc(k.codigo)}</p><p class="info">O enseña este código.</p></section>` : ''}
      ${viva && !k.aqui && !k.antes && k.estado === 'recibido' ? `<button class="cta sec" data-p="aqui:${k.id}">Ya estoy aquí</button>` : k.aqui && k.estado === 'recibido' ? '<p class="estado">Ya saben que has llegado.</p>' : ''}
      ${viva && P.avisa() ? '<button class="cta dos" data-p="avisame">Avísame cuando esté listo</button>' : ''}
      <section class="caja det"><div class="b"><h2>Lo que has pedido</h2>${k.lineas.map((l) => `<div class="dl"><span>${l.n}</span><div><b>${uni(l.t)}</b>${l.op ? `<small>${esc(Carta.resumen(l.op))}</small>` : ''}</div><b>${eur(l.i)}</b></div>`).join('')}${k.nota ? `<p class="info">«${esc(k.nota)}»</p>` : ''}${k.descuento ? `<div class="dl dto"><span></span><div>${esc((k.vale || 'Descuento').replace('Cupón: ', ''))}</div><b>−${eur(k.descuento)}</b></div>` : ''}<div class="dl tot"><span></span><div><b>Total</b></div><b>${eur(k.total)}</b></div></div></section>
      ${viva && /^34\d{9}$/.test(wa || '') ? `<a class="cta dos" href="https://wa.me/${wa}?text=${encodeURIComponent(P.mensaje(k))}" target="_blank" rel="noopener">Enviarlo también por WhatsApp</a>` : ''}
      ${viva ? CLUB.llegar ? CLUB.llegar(this) : '' : `<button class="cta" data-p="repite:${k.id}">Pedir lo mismo</button>`}${k.estado === 'recibido' ? `<p class="centro"><button class="enlace" data-p="cancela:${k.id}">Cancelar el pedido</button></p>` : ''}<p class="info centro">Hecho el ${fechaHora(k.creado).replace(',', ' a las')}</p>`;
  },
  mensaje: (k) => `Hola, soy ${Club.yo ? Club.yo.nombre : ''}. Mi pedido de la app es el ${k.numero} (${k.codigo}):\n${k.lineas.map((l) => `${l.n} ${l.t}${l.op ? ` (${Carta.resumen(l.op)})` : ''}`).join('\n')}\nTotal: ${eur(k.total)}`,
  ficha(k) {
    const viva = this.MARCHA.includes(k.estado), q = k.lineas.map((l) => (l.n > 1 ? `${l.n} ${l.t}` : l.t)).join(', ');
    return `<article class="caja hi"><button class="hi-v" data-ve="comanda-${k.id}"><span class="hi-f">${k.lineas.slice(0, 3).map((l) => this.img(l.f || 'img/logo-kebab.webp')).join('')}</span><span><b>${esc(q)}</b><small>${fecha(k.creado)} · ${eur(k.total)}${k.estado === 'entregado' ? '' : ` · ${{ recibido: 'en marcha', preparando: 'en cocina', listo: 'listo', cancelado: 'cancelado', no_recogido: 'no recogido' }[k.estado]}`}</small></span></button>${viva ? '' : `<button class="boton" data-p="repite:${k.id}">Repetir</button>`}</article>`;
  },
  repite(C) { const k = (C.D.comandas || []).find((x) => x.estado === 'entregado'); return k && Carta.enciende ? `<div class="sobre"><h2>Repite tu pedido</h2><button class="enlace" data-ve="pedidos">Ver todos</button></div>${this.ficha(k)}` : ''; },
  historial() { const L = this.D.comandas; return `<header class="alto"><button class="redondo" data-vuelve aria-label="Volver">${ico('volver')}</button><h1>Mis pedidos</h1></header>${L && L.length ? L.map((k) => Pedir.ficha(k)).join('') : `<section class="vacio"><img src="img/k/box-pollo.webp" alt="" width="960" height="768"><h2>${L || !this.yo ? 'Aún no has pedido nada' : 'Cargando…'}</h2><button class="cta" data-ve="carta">Ver la carta</button></section>`}`; },

  // ---- toda la carta en una lista, para ver los precios de un vistazo ----
  lista() {
    const f = (p) => { const g = Carta.grupos(p).find((x) => x.tipo === 'elige' && x.opciones.some((o) => o.suma)); return g ? `<div class="l v"><b>${uni(p.nombre)}</b>${g.opciones.map((o) => `<span>${esc(o.nombre)}<b>${euros((p.precio || 0) + (o.suma || 0))}</b></span>`).join('')}</div>` : `<div class="l"><b>${uni(p.nombre)}</b><b>${euros(p.precio || 0)}</b></div>`; };
    return `<header class="alto"><button class="redondo" data-vuelve aria-label="Volver">${ico('volver')}</button><h1>Todos los precios</h1></header>${Carta.familias().map((s) => `<section class="caja lp"><div class="b"><h2>${esc(s.nombre)}</h2>${s.nota ? `<p class="info">${esc(s.nota)}</p>` : ''}${Carta.de(s.ref).filter((p) => p.precio != null).map(f).join('')}</div></section>`).join('')}`;
  },
  carta() {
    const F = Carta.familias().map((s) => [s, Carta.de(s.ref)]).filter(([, l]) => l.length); if (!F.length) return `<h1>¿Qué te apetece?</h1><p class="caja nada">${this.sinRed ? 'Necesitas internet para ver la carta la primera vez.' : 'Cargando la carta…'}</p>`;
    return `<h1>¿Qué te apetece?</h1>${Pedir.como()}<div class="rail" role="navigation" aria-label="Apartados de la carta">${F.map(([s]) => `<button data-p="fam:${s.ref}">${Pedir.img(s.foto)}<span>${esc(s.corto || s.nombre)}</span></button>`).join('')}</div>
      ${F.map(([s, l]) => `<section class="fam" id="f-${s.ref}"><h2>${esc(s.nombre)}</h2>${s.nota ? `<p class="info">${esc(s.nota)}</p>` : ''}<div class="platos">${l.map((p) => Pedir.tarjeta(p)).join('')}</div></section>`).join('')}<button class="cta dos" data-ve="precios">Ver todos los precios en una lista</button><p class="info aler">¿Tienes alguna alergia? Pregunta en el mostrador antes de pedir.</p>${CLUB.sinPedir ? CLUB.sinPedir(this) : ''}`;
  },
  // Al bajar por la carta se marca el apartado en el que se está
  espia() {
    if (this.ojo) this.ojo.disconnect(); const rail = $('.rail'); if (!rail) return;
    const marca = (ref) => { const b = $(`[data-p="fam:${ref}"]`, rail); if (!b || b.getAttribute('aria-current')) return; $$('button', rail).forEach((x) => x.removeAttribute('aria-current')); b.setAttribute('aria-current', 'true'); rail.scrollTo({ left: b.offsetLeft - rail.clientWidth / 2 + b.clientWidth / 2, behavior: quieto() ? 'auto' : 'smooth' }); };
    this.ojo = new IntersectionObserver((es) => { const v = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (v && !this.salta) marca(v.target.id.slice(2)); }, { rootMargin: '-170px 0px -60% 0px' });
    $$('.fam').forEach((s) => this.ojo.observe(s)); this.marca = marca; if (!$('[aria-current]', rail)) marca($('.fam').id.slice(2));
  },
  vaA(ref) { const s = $('#f-' + ref); if (!s) return; this.salta = true; if (this.marca) this.marca(ref); s.scrollIntoView({ behavior: quieto() || Math.abs(s.getBoundingClientRect().top) > 3000 ? 'auto' : 'smooth' }); clearTimeout(this.ts); this.ts = setTimeout(() => { this.salta = false; }, 900); },

  // ---- la barra del carrito, siempre a mano ----
  barra() {
    let b = $('#barra'); if (!b) { b = document.createElement('button'); b.id = 'barra'; b.dataset.ve = 'pedido'; $('.app').append(b); }
    const n = Cesta.n, ve = n && Carta.enciende && !/^(pedido|plato|comanda|entrar)/.test(Club.en); document.body.classList.toggle('con-barra', !!ve); b.hidden = !ve;
    if (ve) { const t = `<u>${n}</u><span>Ver pedido</span><b>${euros(Cesta.cuentas().total)}</b>`; if (b.innerHTML !== t) { b.innerHTML = t; b.classList.remove('salta'); void b.offsetWidth; b.classList.add('salta'); } }
  },

  // ---- mientras hay un pedido en marcha se pregunta cómo va ----
  vigila() {
    clearTimeout(this.reloj); const v = this.vivas(Club); if (!v.length || !Api.ses) return;
    this.reloj = setTimeout(async () => {
      if (!document.hidden) for (const k of v) try { const x = await Api.rpc('app_comanda_ver', { p_id: k.id }); if (x) this.cambia(k, x); } catch (e) {}
      this.vigila();
    }, Club.en.startsWith('comanda-') ? 4000 : 12000);
  },
  cambia(k, x) {
    const L = Club.D.comandas || [], i = L.findIndex((z) => z.id === x.id); if (i < 0) return; const antes = L[i].estado; L[i] = x; Club.guarda();
    if (antes !== x.estado) { if (x.estado === 'listo') Club.fiesta(String(x.numero), '¡Está listo!', 'Recógelo en el mostrador'); else if (x.estado === 'cancelado') toast('La tienda ha cancelado tu pedido', true); if (x.cobrado) Club.trae(true); }
    Club.pinta();
  },
  avisa: () => Club.push.vale() && Notification.permission === 'default',
  async toca(e) {
    const b = e.target.closest('[data-p]'); if (!b || b.disabled) return; const [q, a, z] = b.dataset.p.split(':'), S = this.P;
    if (q === 'mas') { const p = Carta.plato(a); if (!p) return; if (!this.directo(p)) return Club.ve('plato-' + a); const op = {}; for (const g of Carta.grupos(p)) if (g.min) op[g.ref] = [g.defecto || g.opciones[0].id]; Cesta.pon({ ref: a, n: 1, op }); this.di(`Añadido: ${p.nombre}`); b.classList.add('ya'); setTimeout(() => b.classList.remove('ya'), 700); if (Club.en === 'pedido') this.pinta(); return; }
    if (q === 'fam') { if (Club.en !== 'carta') { Club.ve('carta'); return requestAnimationFrame(() => this.vaA(a)); } return this.vaA(a); }
    if (q === 'op' || q === 'qt') return this.elige(a, z, q === 'qt');
    if (q === 'n') { S.n = Math.min(20, Math.max(1, S.n + +a)); return this.refresca(); }
    if (q === 'echa') return this.echa();
    if (q === 'menu') { const p = Carta.plato(S.ref); S.prepara = { n: S.n, op: { ...S.sel, ...(p.menu.op || {}) }, en: S.en, de: true }; return Club.ve('plato-' + p.menu.ref); }
    if (q === 'ln') { Cesta.cuantos(+a, Cesta.L[+a].n + +z); return this.pinta(); }
    if (q === 'cambia') { const l = Cesta.L[+a]; S.prepara = { op: l.op, n: l.n, en: +a }; return Club.ve('plato-' + l.ref); }
    if (q === 'quitavale') { Cesta.vale = null; Cesta.guarda(); return this.pinta(); }
    if (q === 'vales') { const c = Cesta.cuentas(), L = this.vales(c.suma, c.lineas); this.hay = L; modal(`<h3>Cupones y premios</h3>${L.map((x) => `<button class="vl" data-p="vale:${x.id}"${x.no ? ' disabled' : ''}>${x.f ? this.img(x.f) : ''}<span><b>${esc(x.t)}</b><small>${esc(x.no || `Te quita ${euros(x.q)}`)}</small></span></button>`).join('')}<button class="cta dos" onclick="cerrarModal()">Cerrar</button>`); return; }
    if (q === 'vale') { const x = (this.hay || []).find((y) => y.id === a); if (x) { Cesta.vale = x.v; Cesta.guarda(); cerrarModal(); this.pinta(); } return; }
    if (q === 'usa') { // desde la pantalla de cupones
      const o = (Club.D.ofertas || []).find((x) => x.id === +a); if (!o) return; Cesta.vale = { oferta: { id: o.id, titulo: o.titulo, foto: o.foto_url, dto_tipo: o.dto_tipo, dto_valor: o.dto_valor, dto_minimo: o.dto_minimo, dto_producto: o.dto_producto } }; cerrarModal();
      const p = Carta.plato(o.dto_producto); if (p && !Cesta.L.some((l) => l.ref === p.ref)) { Cesta.guarda(); toast('Cupón puesto. Añade el plato y se descuenta solo.'); return Club.ve('plato-' + p.ref); } Cesta.guarda(); if (Cesta.n) return Club.ve('pedido'); toast('Cupón puesto. Se descuenta solo al pedir.'); return Club.ve('carta');
    }
    if (q === 'tengo') { Club.alta = 'ya'; Club.tras = 'pedido'; return Club.ve('entrar'); }
    if (q === 'pide') return this.pide(b);
    if (q === 'aqui') return seguro(async () => { const x = await Api.rpc('app_comanda_aqui', { p_id: +a }); this.cambia(x, x); toast('Ya saben que has llegado'); }, b);
    if (q === 'cancela') return Club.pregunta('¿Cancelar el pedido?', 'Aún no lo hemos empezado. No tienes que pagar nada.', 'Sí, cancelar', async () => { const x = await Api.rpc('app_comanda_cancela', { p_id: +a }), i = Club.D.comandas.findIndex((y) => y.id === x.id); Club.D.comandas[i] = x; Club.guarda(); Club.pinta(); this.vigila(); });
    if (q === 'repite') { const k = Club.D.comandas.find((x) => x.id === +a); let fuera = 0; for (const l of k.lineas) { const x = Carta.linea({ ref: l.ref, n: l.n, op: l.sel || {} }); if (x.mal || x.falta) fuera++; else Cesta.pon({ ref: l.ref, n: l.n, op: l.sel || {} }); } if (fuera) toast(fuera === k.lineas.length ? 'Hoy no hay nada de eso' : 'Hay algo que hoy no está. El resto ya lo tienes puesto.', true); if (Cesta.n) Club.ve('pedido'); return; }
    if (q === 'avisame') return seguro(async () => { await Club.push.activa(); toast('Te avisaremos cuando esté listo'); Club.pinta(); }, b);
  },
  pinta() { const a = document.activeElement; if (a && a.closest('#pantalla')) a.blur(); Club.pinta(); }, // sin esto, con el teclado abierto no se repinta
  empieza() {
    Carta.abre(CLUB.club); Cesta.abre(); Cesta.cambia = () => this.barra();
    document.addEventListener('click', (e) => this.toca(e));
    document.addEventListener('input', (e) => { const l = e.target.closest('.mal2'); if (l) l.classList.remove('mal2'); if (e.target.id === 'pNota') { Cesta.nota = e.target.value.slice(0, 200); Cesta.guarda(); } });
    document.addEventListener('change', (e) => { if (e.target.id === 'pH') { const h = Carta.huecos().find((x) => x.iso.slice(0, 16) === e.target.value); Cesta.para = h ? h.iso : null; } });
  }
};
Object.assign(CLUB, {
  suyo: ['comandas'], padres: { plato: 'carta', pedido: 'carta', comanda: 'pedidos', pedidos: 'cuenta', precios: 'carta', ...CLUB.padres },
  pantallas: { ...CLUB.pantallas, carta: Pedir.carta, precios: Pedir.lista, _plato: Pedir.plato, pedido: Pedir.carrito, pedidos: Pedir.historial, _comanda: Pedir.comanda },
  abre: { plato: (ref, atras) => Pedir.empiezaPlato(ref, atras), comanda: () => setTimeout(() => Pedir.vigila()) },
  alPintar: { ...CLUB.alPintar, plato: () => Pedir.refresca(), carta: () => Pedir.espia() },
  async trae(C) {
    const [, l] = await Promise.all([Carta.trae().then(() => { if (Pedir.P.ref && C.en.startsWith('plato-') && !Object.keys(Pedir.P.sel).length) Pedir.empiezaPlato(C.en.slice(6)); }), Api.ses ? Api.rpc('app_comandas') : []]);
    const id = await Cesta.resuelve().catch(() => null); if (id) setTimeout(() => { toast('Tu pedido sí que llegó'); C.ve('comanda-' + id); }); setTimeout(() => Pedir.vigila()); return { comandas: l };
  }
});
