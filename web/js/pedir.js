/* El pedido del Kebab: la carta con sus fotos, cada plato con sus opciones y el carrito.
   Lo normal es el kiosco (Carta.kiosco): aquí se elige con calma y allí se pide y se paga; la app no manda nada. Con Carta.manda lo manda ella, y sigue cómo va.
   Necesita catalogo.js (la carta y las cuentas) y club.js (pantallas y sesión). Los toques de aquí llevan data-p="acción:dato". */
const Pedir = {
  MARCHA: ['recibido', 'preparando', 'listo'],
  di(t) { let e = $('#dice'); if (!e) { e = document.createElement('p'); e.id = 'dice'; e.className = 'solo-voz'; e.setAttribute('aria-live', 'polite'); document.body.append(e); } e.textContent = ''; setTimeout(() => { e.textContent = t; }, 50); }, // para quien usa lector de pantalla
  llena: (u) => (/-ll(-t)?\.|\/fotos\//.test(u || '') ? ' llena' : ''),                      // foto con su fondo: llena el hueco. Recortada: se ve entera
  img: (u, clase) => `<img src="${esc(Carta.mini(u))}" alt="" width="440" height="352" loading="lazy" decoding="async"${clase ? ` class="${clase}"` : ''}>`,
  precio(p) { if (p.precio == null) return ''; const d = Carta.desde(p); return `${d.desde ? '<i>Desde</i> ' : ''}${euros(d.cent)}${p.antes ? ` <s>${euros(p.antes)}</s>` : ''}`; },
  // Lo que se añade con el «+» sin preguntar nada. null: hay que abrir el plato y elegir
  directo(p) { const op = {}; for (const g of Carta.grupos(p)) if (g.min) { const o = g.opciones.length === 1 ? g.opciones[0] : g.opciones.find((x) => x.id === g.defecto); if (!o || g.min > 1 || Carta.fuera.has(o.id)) return null; op[g.ref] = [o.id]; } return op; },
  // Una elección guardada, con la carta de hoy: fuera lo que ya no está o se ha acabado
  hoy(p, op) { const r = {}; for (const g of Carta.grupos(p)) { const l = ((op || {})[g.ref] || []).filter((id) => g.opciones.some((o) => o.id === id) && (g.tipo === 'quita' || !Carta.fuera.has(id))).filter((id, i, L) => g.repite || L.indexOf(id) === i).slice(0, g.max); if (l.length) r[g.ref] = l; } return r; },
  // Al carrito. Con 20 iguales o 30 platos distintos ya no cabe más, y hay que decirlo
  mete(l, en) { const n = Cesta.n; Cesta.pon(l, en); if (en == null && Cesta.n - n < l.n) toast('En un pedido no cabe más', true); return en != null || Cesta.n > n; },
  // La tarjeta de un plato: foto, nombre, precio y el botón de añadir
  tarjeta(p) {
    const fuera = Carta.agotado(p), et = p.etiquetas || [];
    return `<article class="pl${fuera ? ' fuera' : ''}"><button class="pl-v" data-ve="plato-${p.ref}"><span class="pl-f${this.llena(p.foto)}">${this.img(p.foto)}${fuera ? '<em>Agotado hoy</em>' : p.antes ? '<em class="of">Oferta</em>' : et.includes('novedad') ? '<em class="nv">Nuevo</em>' : ''}</span><b>${uni(p.nombre)}</b>${p.detalle ? `<small>${uni(p.detalle)}</small>` : ''}<span class="pl-p">${this.precio(p)}</span></button>${Carta.enciende && !fuera && p.precio != null ? `<button class="pl-m" data-p="mas:${p.ref}" aria-label="Añadir ${esc(p.nombre)}">${ico('mas')}</button>` : ''}</article>`;
  },
  fila(t, l, nota) { return l.length ? `<div class="sobre"><h2>${t}</h2></div>${nota ? `<p class="info baja">${nota}</p>` : ''}<div class="tira pls">${l.map((p) => this.tarjeta(p)).join('')}</div>` : ''; },
  // ¿Se le prepara antes de que venga? A quien ha dejado dos sin recoger, no: la base se lo apunta como «al llegar», y hay que decírselo antes
  antes: () => Carta.pedidos.modo === 'antes' && (Club.D.comandas || []).filter((k) => k.estado === 'no_recogido' && Date.now() - Date.parse(k.creado) < 15552e6).length < 2,
  // Cómo va lo de pedir, en una frase
  como() {
    const p = Carta.pedidos; if (!Carta.enciende) return '';
    if (Carta.kiosco) { const abre = Carta.cuandoAbre(), cierra = Carta.cierra(); return `<p class="estado lin">Elige aquí con calma. <span>Pides y pagas en el kiosco.</span>${Carta.abierto() === false ? ` <b>Ahora está cerrado.${abre ? ` ${abre}.` : ''}</b>` : cierra ? ` <b>Cerramos a las ${cierra}.</b>` : ''}</p>`; }
    if (p.pausa) return '<p class="estado para">Ahora mismo no cogemos pedidos por la app. Pide en el mostrador o prueba en un rato.</p>';
    if (Carta.abierto() === false) { const abre = Carta.cuandoAbre(); return `<p class="estado para">Ahora está cerrado.${abre ? ` ${abre}.` : ''}${this.no() ? '' : ' Puedes dejarlo pedido.'}</p>`; }
    const cierra = Carta.cierra(); return `<p class="estado">${cierra ? `Cerramos a las ${cierra}. ` : ''}${this.antes() ? `Lo tienes en unos ${p.minutos} minutos. Pagas al recogerlo.` : 'Pide aquí y paga en el mostrador. Lo preparamos cuando llegues.'}</p>`;
  },

  // A qué horas puede venir. Recién abierto aún no da tiempo a prepararlo
  horas() { return Carta.huecos().filter((h) => Carta.abierto(new Date(h.en - Carta.pedidos.minutos * 6e4)) !== false); },
  // Por qué no se puede pedir ahora mismo. Vacío: sí se puede
  no() {
    const m = Carta.pedidos; if (!Carta.manda || m.pausa) return 'Ahora no cogemos pedidos'; if (this.vivas(Club).length > 1) return 'Ya tienes dos en marcha'; if (Carta.abierto() !== false) return '';
    const h = this.horas()[0]; return h && (this.antes() || h.en - Carta.ahora() < 216e5) ? '' : 'Ahora está cerrado'; // cerrado, solo si abre pronto: el que se paga al llegar se borra solo a las 12 horas
  },

  // ---- un plato, con sus opciones ----
  P: { ref: '', sel: {}, n: 1, en: null, prepara: null, antes: new Map() },
  empiezaPlato(ref, atras) {
    const S = this.P, x = S.prepara, p = Carta.plato(ref); S.prepara = null; if (!p) return;
    if (atras && !x && S.antes.has(ref)) return Object.assign(S, S.antes.get(ref));           // ha vuelto atrás: como lo dejó
    const gusto = lee('clubSuhail.gusto') || {}, sel = {};
    for (const g of Carta.grupos(p)) {
      const viene = x && x.op && x.op[g.ref];
      sel[g.ref] = viene || (g.tipo === 'elige' && g.max === 1 ? [g.defecto || (g.opciones.length === 1 ? g.opciones[0].id : gusto[g.ref])] : []);   // el pan y la bebida de la última vez salen ya puestos
    }
    Object.assign(S, { ref, sel: this.hoy(p, sel), n: (x && x.n) || 1, en: (x && x.en) || null, de: !!(x && x.de) }); // en: la línea del carrito que se está cambiando
  },
  mas: (o) => (o.suma ? `+${euros(o.suma)}` : ''),
  grupo(g) {
    const id = `g-${g.ref}`, fuera = (o) => (Carta.fuera.has(o.id) ? ' disabled' : ''), pide = g.max > 1 ? `Elige ${g.max}` : 'Elige una';
    if (g.tipo === 'quita') return `<section class="gr" id="${id}"><header><h2>${esc(g.nombre)}</h2></header><p class="info">Toca lo que no quieras.</p><div class="chips">${g.opciones.map((o) => `<button class="chip" aria-pressed="false" data-p="op:${g.ref}:${o.id}">${esc(o.nombre)}</button>`).join('')}</div></section>`;
    if (g.tipo === 'extra') {
      const min = Math.min(...g.opciones.map((o) => o.suma || 0)), filas = g.opciones.map((o) => `<div class="ex" data-o="${g.ref}:${o.id}">${o.foto ? this.img(o.foto) : ''}<div><b>${uni(o.nombre)}</b>${o.nota ? `<small>${esc(o.nota)}</small>` : ''}${fuera(o) ? '<small>Hoy no queda</small>' : `<i>${this.mas(o) || 'Gratis'}</i>`}</div>${fuera(o) ? '' : `<span class="cuenta"><button data-p="qt:${g.ref}:${o.id}" aria-label="Quitar ${esc(o.nombre)}">${ico('menos')}</button><b>0</b><button data-p="op:${g.ref}:${o.id}" aria-label="Añadir ${esc(o.nombre)}">${ico('mas')}</button></span>`}</div>`).join('');
      return `<details class="gr desp" id="${id}"${g.opciones.length < 4 ? ' open' : ''}><summary><h2>${esc(g.nombre)}</h2><small>${min ? `Desde ${euros(min)}` : ''}</small>${ico('va')}</summary>${filas}</details>`;
    }
    const varias = g.max > 1, n = g.opciones.length, foto = g.opciones.some((o) => o.foto);
    return `<section class="gr" id="${id}"><header><h2>${esc(g.nombre)}</h2><span class="ped">${pide}</span></header><div class="ops ${foto ? '' : 'sinf '}c${n === 2 || n === 4 ? 2 : 3}" role="${varias ? 'group' : 'radiogroup'}" aria-label="${esc(g.nombre)}">${g.opciones.map((o) => `<div class="op-c"><button class="op"${varias ? '' : ' role="radio" aria-checked="false"'} data-p="op:${g.ref}:${o.id}"${fuera(o)}>${foto ? `<span>${o.foto ? this.img(o.foto) : ''}</span>` : ''}<b>${uni(o.nombre)}</b>${o.nota ? `<small>${esc(o.nota)}</small>` : ''}<i data-s="${o.id}">${fuera(o) ? 'Hoy no queda' : this.mas(o)}</i></button>${varias ? `<button class="op-q" data-p="qt:${g.ref}:${o.id}" aria-label="Quitar ${esc(o.nombre)}" hidden>${ico('menos')}</button><u hidden></u>` : `<u class="si">${ico('ok')}</u>`}</div>`).join('')}</div></section>`;
  },
  // «Hazlo menú por 1 € más»: pasa lo que ya ha elegido
  alMenu(p) {
    const m = p.menu && Carta.plato(p.menu.ref); if (!m || Carta.agotado(m) || !Carta.enciende) return ''; const l = Carta.linea({ ref: m.ref, n: 1, op: p.menu.op || {} }), d = l.p - p.precio, s = Carta.seccion(m.seccion);
    return d >= 0 ? `<button class="alm" data-p="menu">${this.img(l.f)}<span><b>Hazlo menú por ${d ? euros(d) + ' más' : 'el mismo precio'}</b>${s && s.nota ? `<small>${esc(s.nota)}</small>` : ''}</span>${ico('va')}</button>` : '';
  },
  // Los precios de un plato según lo que se elija: [qué, nota, precio]. Si dos cosas cambian el precio (los tacos: carne y tamaño) salen todas las parejas
  tabla(p) {
    const [a, b, ...otros] = Carta.grupos(p).filter((g) => g.tipo === 'elige' && g.max === 1 && g.opciones.some((o) => o.suma || o.segun)), L = []; if (!a) return L;
    for (const x of a.opciones) for (const y of b ? b.opciones : [null]) { const s = Carta.claves({ [a.ref]: [x.id], ...(y && { [b.ref]: [y.id] }) }); L.push([y ? `${x.nombre}, ${y.nombre}` : x.nombre, (y || x).nota, euros((p.precio || 0) + Carta.suma(x, s) + (y ? Carta.suma(y, s) : 0))]); }
    for (const g of otros) for (const o of g.opciones) { const s = [...new Set([o.suma || 0, ...Object.values(o.segun || {})])].filter(Boolean).sort((m, n) => m - n); if (s.length) L.push([o.nombre, o.nota, `${s.map(euros).join(' o ')} más`]); }
    return L;
  },
  // Cuando no se puede pedir desde la app salen a la vista en el plato
  precios(p) { const L = this.tabla(p); return L.length ? `<ul class="precios">${L.map(([t, nota, x]) => `<li><span>${esc(t)}${nota ? `<small>${esc(nota)}</small>` : ''}</span><b>${x}</b></li>`).join('')}</ul>` : ''; },
  ALERGENOS: { gluten: 'Gluten', crustaceos: 'Crustáceos', huevo: 'Huevo', pescado: 'Pescado', cacahuetes: 'Cacahuetes', soja: 'Soja', lacteos: 'Lácteos', frutos: 'Frutos secos', apio: 'Apio', mostaza: 'Mostaza', sesamo: 'Sésamo', sulfitos: 'Sulfitos', altramuces: 'Altramuces', moluscos: 'Moluscos' },
  pregunta: () => (Carta.kiosco ? 'Pregunta al personal' : 'Pregunta en el mostrador'),       // con el kiosco no hay nadie en un mostrador
  alergia() { return `<p class="info aler">¿Tienes alguna alergia? ${this.pregunta()} antes de pedir.</p>`; },
  alergias(p) { const a = p.alergenos; return a ? `<p class="info aler">${a.length ? `<b>Alérgenos:</b> ${a.map((x) => esc(this.ALERGENOS[x] || x)).join(', ').toLowerCase()}.` : 'No lleva ninguno de los 14 alérgenos que hay que declarar.'} ¿Dudas? ${this.pregunta()}.</p>` : this.alergia(); },
  plato(ref) {
    const p = Carta.plato(ref), P = Pedir; if (p && P.P.ref !== ref) P.empiezaPlato(ref); if (!p) return `<button class="redondo suelto" data-vuelve aria-label="Volver">${ico('volver')}</button><p class="caja nada">${Carta.D ? 'Ese plato ya no está en la carta.' : 'Cargando…'}</p><button class="cta" data-ve="carta">Ver la carta</button>`;
    const fuera = Carta.agotado(p), pide = Carta.enciende && !fuera && p.precio != null, s = Carta.seccion(p.seccion);
    return `<div class="fi"><div class="fi-f${P.llena(p.foto)}"><img id="fiF" src="${esc(p.foto || '')}" alt="${esc(p.nombre)}" width="960" height="768"><button class="redondo" data-vuelve aria-label="Volver">${ico('volver')}</button></div>
      <h1>${uni(p.nombre)}</h1>${p.descripcion || p.texto ? `<p class="fi-q">${uni(p.texto)}</p>` : ''}${p.lleva && !p.texto ? `<p class="fi-q">${p.lleva.map(uni).join(', ')}.</p>` : ''}
      <p class="fi-p"><b>${pide ? euros(p.precio) : P.precio(p)}</b>${p.antes ? `<s>${euros(p.antes)}</s><small>Precio más bajo de los últimos 30 días: ${euros(p.antes)}</small>` : ''}</p>
      ${fuera ? '<p class="estado para">Se ha acabado por hoy.</p>' : pide && Carta.manda && Carta.pedidos.pausa ? P.como() : ''}${pide ? P.alMenu(p) + Carta.grupos(p).map((g) => P.grupo(g)).join('') : P.precios(p)}
      ${p.saber ? `<section class="saber"><h2>${esc(p.saber.t)}</h2><p>${esc(p.saber.x)}</p></section>` : ''}${P.alergias(p)}
      ${pide ? `<div class="pie"><span class="cuenta g"><button data-p="n:-1" aria-label="Uno menos">${ico('menos')}</button><b id="fiN" aria-live="polite">1</b><button data-p="n:1" aria-label="Uno más">${ico('mas')}</button></span><button class="cta" id="fiC" data-p="echa">Añadir</button></div>` : fuera ? '' : Carta.kiosco ? '<p class="info">Mira su precio en el kiosco.</p>' : CLUB.sinPedir ? CLUB.sinPedir(this) : ''}</div>`;
  },
  // Pone en la pantalla lo elegido, sin volver a dibujarla: ni parpadea la foto ni se mueve nada
  refresca() {
    const S = this.P, p = Carta.plato(S.ref); if (!p || !$('#fiC')) return; S.sel = this.hoy(p, S.sel); const l = Carta.linea({ ref: S.ref, n: S.n, op: S.sel }), c = Carta.claves(S.sel);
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
    $('#fiN').textContent = S.n; $('#fiC').innerHTML = `<span>${l.falta ? 'Falta elegir' : Cesta.L.includes(S.en) ? 'Guardar' : 'Añadir'}</span><b>${euros(l.i)}</b>`;
    $('[data-p="n:-1"]').disabled = S.n <= 1; $('[data-p="n:1"]').disabled = S.n >= 20; S.antes.set(S.ref, { ref: S.ref, sel: JSON.parse(JSON.stringify(S.sel)), n: S.n, en: S.en, de: S.de });
  },
  elige(gr, id, quita) {
    const S = this.P, p = Carta.plato(S.ref); if (!p) return Club.pinta(); const g = Carta.grupos(p).find((x) => x.ref === gr), l = [...(S.sel[gr] || [])], i = l.lastIndexOf(id); if (!g) return;
    if (quita) { if (i >= 0) l.splice(i, 1); }
    else if (g.max === 1) { l.length = 0; if (i < 0 || g.min) l.push(id); }
    else if (!g.repite && i >= 0) l.splice(i, 1);
    else if (l.length < g.max) l.push(id);
    else if (g.tipo !== 'elige') return toast(`Como mucho, ${g.max} en «${g.nombre}»`);
    else { const otro = l.findIndex((x) => x !== id); if (otro < 0) return; l.splice(otro, 1); l.push(id); }   // ya están todas: cambia una por esta
    S.sel[gr] = l; if (g.tipo === 'elige' && g.max === 1 && ['pan', 'bebida'].includes(gr)) pon('clubSuhail.gusto', { ...lee('clubSuhail.gusto'), [gr]: id });
    this.refresca();
  },
  senala(e) { if (!e) return; e.classList.remove('mira'); void e.offsetWidth; e.classList.add('mira'); e.scrollIntoView({ block: 'center', behavior: quieto() ? 'auto' : 'smooth' }); },
  echa() {
    const S = this.P, l = Carta.linea({ ref: S.ref, n: S.n, op: S.sel });
    if (l.falta) return this.senala($(`#g-${l.falta.ref}`));
    if (l.mal) return toast(l.mal, true);
    const en = Cesta.L.indexOf(S.en), cambia = en >= 0; if (!this.mete({ ref: S.ref, n: S.n, op: S.sel }, cambia ? en : null)) return; S.antes.delete(S.ref); this.quieta(); this.di(cambia ? 'Cambiado' : `Añadido: ${l.t}`); if (navigator.vibrate) try { navigator.vibrate(15); } catch (e) {} if (S.de && (history.state || {}).n > 1) history.go(-2); else Club.vuelve(); // desde «Hazlo menú» se salta la ficha del plato suelto
  },
  quieta() { const B = document.body.style; B.pointerEvents = 'none'; clearTimeout(this.tq); this.tq = setTimeout(() => { B.pointerEvents = ''; }, 400); }, // el segundo toque de quien toca dos veces no cae en lo que sale debajo

  // ---- el carrito ----
  linea(l, i) {
    const p = Carta.plato(l.ref), mal = l.mal || (l.falta ? `Falta: ${l.falta.nombre}` : ''), fuera = l.n < 2 || !!l.mal; // lo que ya no se puede pedir se quita de una vez
    return `<article class="li${mal ? ' mal' : ''}" data-i="${i}">${this.img(l.f || 'img/logo-kebab.webp')}<div><p class="li-a"><b>${uni(l.t)}</b><b>${l.mal ? '' : euros(l.i)}</b></p>${l.op.length ? `<small>${esc(Carta.resumen(l.op))}</small>` : ''}${mal ? `<em>${esc(mal)}</em>` : ''}<p class="li-b">${p && (p.opciones || []).length ? `<button class="enlace" data-p="cambia:${i}">Cambiar</button>` : ''}<span class="cuenta"><button data-p="ln:${i}:${fuera ? -l.n : -1}" aria-label="${fuera ? 'Quitar' : 'Uno menos'}">${ico(fuera ? 'borra' : 'menos')}</button><b>${l.n}</b><button data-p="ln:${i}:1" aria-label="Uno más"${l.n >= 20 || l.mal ? ' disabled' : ''}>${ico('mas')}</button></span></p></div></article>`;
  },
  // Lo que va bien con lo que ya lleva: lo dice cada apartado de la carta
  combina(c) {
    const hay = new Set(c.lineas.map((l) => l.ref)), bebe = c.lineas.some((l) => l.op.some((o) => o.g === 'bebida')), L = [];
    for (const l of c.lineas) { const p = Carta.plato(l.ref), s = p && Carta.seccion(p.seccion); for (const r of (s && s.combina) || []) { const x = Carta.plato(r); if (x && !hay.has(r) && !Carta.agotado(x) && !L.includes(x) && !(r === 'lata' && bebe)) L.push(x); } }
    return L.slice(0, 6);
  },
  F: {}, // lo que ha escrito de sus datos: si sale a mirar la carta y vuelve, sigue puesto
  // Los cupones y premios que se pueden meter en el pedido
  cupon: (o) => ({ oferta: { id: o.id, titulo: o.titulo, foto: o.foto_url, dto_tipo: o.dto_tipo, dto_valor: o.dto_valor, dto_minimo: o.dto_minimo, dto_producto: o.dto_producto } }),
  cual: (v) => (v.oferta ? 'o' + v.oferta.id : 'p' + v.premio.id),
  vales(suma, lineas) {
    const D = Club.D, y = Club.yo, L = [];
    for (const o of D.ofertas || []) { if (!o.cupon || !o.dto_tipo || (y && y.canjes.some((k) => k.oferta_id === o.id && k.estado === 'entregado'))) continue;
      const v = this.cupon(o), q = Cesta.quita(v, lineas, suma), p = Carta.plato(o.dto_producto), nuevo = (!y || y.ha_comprado === false) && !['nuevos', 'cliente'].includes(o.segmento);
      L.push({ v, id: 'o' + o.id, t: o.titulo, f: o.foto_url || (p && p.foto), q, no: y && y.canjes.some((k) => k.oferta_id === o.id && k.estado === 'pendiente' && Club.enPedido(k)) ? 'Ya va en otro pedido' : nuevo ? `Vale después de tu ${Club.estreno}` : q ? '' : suma < (o.dto_minimo || 0) ? `Para pedidos de ${euros(o.dto_minimo)} o más` : p ? `Añade antes: ${p.nombre}` : 'No vale para este pedido' }); }
    if (y && !Club.cerrado) for (const x of D.premios || []) { const p = x.producto && Carta.plato(x.producto); if (!p || x.stock <= 0) continue;
      const v = { premio: { id: x.id, nombre: x.nombre, producto: x.producto } }, q = Cesta.quita(v, lineas, suma); L.push({ v, id: 'p' + x.id, t: `${x.nombre} · ${plural(x.puntos, 'punto', 'puntos')}`, f: x.foto_url || p.foto, q, no: Club.pedida(x.id) ? 'Ya va en otro pedido' : y.puntos < x.puntos ? `Te faltan ${plural(x.puntos - y.puntos, 'punto', 'puntos')}` : q ? '' : `Añade antes: ${p.nombre}` }); }
    return L;
  },
  // El cupón o el premio que ya está puesto: el encargado lo puede haber cambiado o quitado mientras tanto
  alDia() {
    const v = Cesta.vale; if (!v || !Club.D.ofertas) return; const c = Cesta.cuentas(), x = this.vales(c.suma, c.lineas).find((y) => y.id === this.cual(v)); if (x && JSON.stringify(x.v) === JSON.stringify(v)) return;
    Cesta.vale = x ? x.v : null; Cesta.guarda(); if (!x) toast(`${v.oferta ? 'Ese cupón' : 'Ese premio'} ya no está`, true);
  },
  // La hora que eligió ya no vale: se dice. Cambiarla por «cuanto antes» sin avisar es hacerle la comida cuando no está
  horaAlDia() { if (!Cesta.para || !Cesta.n || !Carta.D || (this.antes() && this.horas().some((h) => h.iso.slice(0, 16) === Cesta.para.slice(0, 16)))) return; const t = this.hora(Cesta.para); Cesta.para = null; Cesta.guarda(); if (this.antes()) toast(`Para ${t} ya no da tiempo. Elige otra hora.`, true); },
  nada: () => '<section class="vacio"><img src="img/k/kebabs.webp" alt="" width="960" height="768"><h2>Aún no has puesto nada</h2><p>Elige en la carta y lo verás aquí.</p><button class="cta" data-ve="carta">Ver la carta</button></section>',
  // Con el kiosco no hay descuentos, y la suma y el total serían la misma cifra dos veces: solo el total
  sumas: (c) => `<section class="caja sumas">${Carta.kiosco ? '' : `<p><span>${plural(c.lineas.reduce((s, l) => s + (l.mal ? 0 : l.n), 0), 'producto', 'productos')}</span><span>${eur(c.suma)}</span></p>`}${c.dto ? `<p class="dto"><span>Descuento</span><span>−${eur(c.dto)}</span></p>` : ''}<p class="tot"><span>Total</span><span>${eur(c.total)}</span></p><p class="info">${Carta.kiosco ? 'El precio final es el del kiosco.' : `${Club.yo ? `A nombre de ${esc(Club.yo.nombre)}. ` : ''}Se paga en el mostrador.`}</p></section>`,
  // El botón lleva puesto el total que enseña: si al tocarlo la cuenta ya es otra, no se pide y se dice
  boton() { const no = this.no(), t = Cesta.cuentas().total; return `<button class="cta" id="pB" data-p="pide:${t}"${this.enviando || no ? ' disabled' : ''}><span>${this.enviando ? 'Enviando…' : no || 'Pedir'}</span><b>${euros(t)}</b></button>`; },
  carrito() {
    const P = Pedir; if (!Carta.kiosco) { P.alDia(); P.horaAlDia(); } const c = Cesta.cuentas(), y = this.yo, m = Carta.pedidos, cab = `<header class="alto"><button class="redondo" data-vuelve aria-label="Volver">${ico('volver')}</button><h1>Tu pedido</h1></header>`;
    if (!c.n) return `${cab}${P.nada()}${P.repite(this)}`;
    const comb = P.combina(c), lista = `<section class="caja lis">${c.lineas.map((l, i) => P.linea(l, i)).join('')}<button class="fila mas" data-ve="carta">${ico('mas')}<b>Añadir algo más</b></button></section>
      ${comb.length ? `<div class="sobre"><h2>¿Te falta algo?</h2></div><div class="tira pls">${comb.map((p) => P.tarjeta(p)).join('')}</div>` : ''}`;
    if (Carta.kiosco) return `${cab}${P.como()}${lista}${P.sumas(c)}${P.alergia()}<div class="pie"><button class="cta kio" data-ve="kiosco">Ya estoy en el kiosco</button></div>`;
    const v = Cesta.vale, hay = P.vales(c.suma, c.lineas), H = P.antes() ? P.horas() : [], ya = Carta.abierto() !== false, es = (h) => h.iso.slice(0, 16) === (Cesta.para || '').slice(0, 16), junto = ya && H.length && !es(H[0]) && H[0].en - Carta.ahora() < (m.minutos + 15) * 6e4, valen = hay.filter((x) => !x.no).length;
    return `${cab}${P.vivas(this).length > 1 ? `<p class="estado para">Ya tienes dos pedidos en marcha. Cuando recojas uno, podrás hacer otro.</p>${P.activa(this)}` : P.como() || '<p class="estado para">Ahora no se puede pedir desde la app. Pide en el mostrador.</p>'}${lista}
      ${v ? `<section class="caja"><div class="fila val"><div><b>${esc(v.oferta ? v.oferta.titulo : v.premio.nombre)}</b><small>${c.dto ? `Te quita ${euros(c.dto)}` : esc((hay.find((x) => x.id === P.cual(v)) || {}).no || 'No vale para este pedido')}</small></div><button class="enlace" data-p="quitavale">Quitar</button></div></section>` : hay.length ? `<section class="caja"><button class="fila va" data-p="vales"><div><b>Usar un cupón${Club.cerrado ? '' : ' o un premio'}</b><small>${valen ? `${plural(valen, 'vale', 'valen')} para este pedido` : 'Mira cuáles tienes'}</small></div>${ico('va')}</button></section>` : ''}
      ${H.length ? `<label class="fld"><span>¿Cuándo vienes?</span><select id="pH">${ya ? `<option value="">Cuanto antes, en unos ${m.minutos} min</option>` : ''}${H.slice(junto ? 1 : 0).map((h) => `<option value="${h.iso.slice(0, 16)}"${es(h) ? ' selected' : ''}>${h.t}</option>`).join('')}</select></label>` : ''}
      <label class="fld"><span>¿Algo que tengamos que saber?</span><textarea id="pNota" rows="2" maxlength="200" placeholder="Por ejemplo: la carne muy hecha">${esc(Cesta.nota)}</textarea></label><p class="info">Si tienes una alergia, dilo en el mostrador.</p>
      ${y ? '' : `<section class="caja datos"><div class="b"><h2>Tus datos</h2><p class="info">Para llamarte por tu nombre cuando esté listo.</p><label class="fld"><span>Nombre</span><input id="pN" autocomplete="given-name" maxlength="60"></label><label class="fld"><span>Teléfono móvil</span><input id="pT" type="tel" inputmode="tel" autocomplete="tel" maxlength="16"></label>
        <label class="chk"><input type="checkbox" id="pC"><span>Tengo ${CLUB.edad} años o más y acepto las condiciones.</span></label><label class="chk"><input type="checkbox" id="pO"><span>Quiero recibir ofertas de ${esc(CLUB.nombre)} en la app y por WhatsApp. Puedo quitarlo cuando quiera.</span></label>
        <p class="info mt">${esc(CLUB.titular || CLUB.nombre)} usa tu nombre, tu teléfono y tus pedidos para prepararlos. Lee las ${enlaza('condiciones', 'condiciones')} y la ${enlaza('privacidad', 'política de privacidad')}.</p><p class="mt"><button class="enlace" data-p="tengo">Ya tengo cuenta</button></p></div></section>`}
      ${P.sumas(c)}
      <p class="err" id="pE" role="alert"></p>
      <div class="pie">${P.boton()}</div>`;
  },

  // ---- delante del kiosco, con el móvil en la mano: el QR para el lector y lo que hay que tocar en la pantalla. La app no puede mandar el pedido, y hay que dejarlo claro ----
  kiosco() {
    const P = Pedir, c = Cesta.cuentas(), n = this.numero, cab = `<header class="alto"><button class="redondo" data-vuelve aria-label="Volver">${ico('volver')}</button><h1>En el kiosco</h1></header>`;
    if (!Carta.kiosco) { setTimeout(() => { if (Club.en === 'kiosco' && Carta.D && !Carta.kiosco) Club.ve('pedido', true); }); return `${cab}<p class="caja nada">Cargando…</p>`; } // un enlace viejo, con otra forma de pedir puesta
    if (!c.n) return cab + P.nada();
    return `${cab}${n ? `<section class="kq">${codigoQRSVG(n)}<p>Pásala por el lector del kiosco</p></section>` : CLUB.soloCarta && !CLUB.hazte(this) ? '' : `<section class="kq sin"><p>¿Tienes tarjeta? Pásala por el lector del kiosco.</p>${CLUB.hazte ? CLUB.hazte(this, 'dos') : ''}</section>`}
      <div class="sobre kt"><h2>Toca esto en el kiosco</h2><b id="kN" aria-live="polite"></b></div><p class="kd"><b>La app no ha pedido nada.</b> Pides y pagas tú en el kiosco.</p>
      ${c.lineas.map((l, i) => { const x = l.mal || (l.falta ? `Te falta elegir: ${l.falta.nombre}` : ''), t = `${P.img(l.f || Carta.logo)}<span><b><i>${l.n}×</i> ${uni(l.t)}</b>${Carta.partes(l.op).map(([k, y]) => `<small class="${k}">${y.map((z, j) => `<span>${esc(z)}${y[j + 1] ? ',' : ''}</span>`).join(' ')}</small>`).join('')}${x ? `<em>${esc(x)}</em>` : ''}</span>`; return l.mal ? `<div class="kl mal">${t}</div>` : `<button class="kl" role="checkbox" aria-checked="false" data-i="${i}" data-p="hecha:${i}">${t}<u>${ico('ok')}</u></button>`; }).join('')}
      ${P.sumas(c)}<button class="cta" id="kB" data-p="hecho">Ya he pedido</button>`;
  },
  // Lo ya tocado se marca sin volver a dibujar la pantalla: ni parpadean las fotos ni se mueve la lista
  marcas() {
    const e = $('#kN'); if (!e) return; const L = $$('.kl[data-i]'), ya = L.filter((b) => { const si = Cesta.hecha(Cesta.L[+b.dataset.i] || {}); b.setAttribute('aria-checked', si); return si; }).length;
    e.textContent = L.length ? `${ya} de ${L.length}` : ''; $('#kB').hidden = !L.length; $('#kB').classList.toggle('dos', ya < L.length); // si no queda nada de lo que eligió, no hay nada que dar por pedido
  },
  // Y la pantalla no se apaga, como cuando se enseña el código. El móvil la suelta al cambiar de app: al volver se pide otra vez.
  // Se guarda la suya aparte: si desde aquí se abre el código, Club pide otra encima, y esta se quedaría puesta para siempre
  async luz() {
    if (this.pidiendo || Club.abierto || document.hidden) return;
    if (Club.en === 'kiosco') {
      this.sube = true; if (this.vela && !this.vela.released) return Club.brillo(true);
      this.pidiendo = true; await Club.despierta(); this.vela = Club.luz; this.pidiendo = false; if (Club.en !== 'kiosco') this.luz();
    } else if (this.sube) { this.sube = false; Club.brillo(false); if (this.vela && !this.vela.released) this.vela.release().catch(() => {}); if (Club.luz === this.vela) Club.luz = null; this.vela = null; }
  },

  async pide(visto) {
    if (this.enviando) return; if (document.activeElement) document.activeElement.blur(); // en iPhone el teclado sigue abierto, y con él abierto no se repinta
    const er = (x) => { const e = $('#pE'); if (!e) return x && toast(x, true); e.textContent = x; if (x) e.scrollIntoView({ block: 'center' }); }, c = Cesta.cuentas(), s = $('#pH'), h = s && s.value && this.horas().find((x) => x.iso.slice(0, 16) === s.value); er('');
    const i = c.lineas.findIndex((l) => l.mal || l.falta); if (i >= 0) { this.senala($(`.li[data-i="${i}"]`)); return toast('Mira ese plato antes de pedir', true); }
    if (visto !== c.total) { Club.pinta(); return er(`El precio ha cambiado. Ahora son ${eur(c.total)}: míralo y toca «Pedir» otra vez.`); }
    if (Carta.pedidos.max && c.suma > Carta.pedidos.max) return er('Para un pedido tan grande, habla antes con la tienda.');
    if (s && s.value && !h) { Cesta.para = null; Club.pinta(); return er('Para esa hora ya no da tiempo. Elige otra.'); }
    if (!s || !s.value) Cesta.para = null; else if ((Cesta.para || '').slice(0, 16) !== s.value) Cesta.para = h.iso;
    let corte = false; const pon = (v) => { this.enviando = v; const b = $('#pB'); if (b) b.outerHTML = this.boton(); }; pon(true);
    try {
      await this.mira; if (!Cesta.n) return;                                          // el de antes sí que llegó: ya se está enseñando
      if (Club.yo && !Api.ses) throw new Error('Tu sesión ha caducado.');
      if (!Club.yo && !await this.crea(er)) return;
      if (Cesta.cuentas().total !== visto) { Club.pinta(); return er(`El precio ha cambiado. Ahora son ${eur(Cesta.cuentas().total)}: míralo y toca «Pedir» otra vez.`); } // al crear la cuenta se vuelve a leer la carta
      const r = await Cesta.pide(); if (r.error) return await this.noPudo(r, er);
      if (r.ya) await Club.trae(true); else { await Club.trayendo; Club.D.comandas = [r, ...(Club.D.comandas || []).filter((k) => k.id !== r.id)]; Club.guarda(); } // lo que ya se estaba leyendo no lo trae: se espera, para que no lo borre
      Club.ve('comanda-' + r.id, true); if (r.ya) toast('Tu pedido ya había llegado. Lo que has cambiado después no va en él.', true); else Club.trae(true);
    } catch (e) {
      corte = e.red; if (!e.red && Club.yo && !Api.ses) { await Club.trae(true); er('Tu sesión ha caducado. Toca «Ya tengo cuenta» para entrar.'); }
      else er(e.red ? `${/internet/.test(e.message) ? 'Se ha cortado internet.' : 'Ahora no funciona.'} Toca «Pedir» otra vez: si ya nos ha llegado, no sale dos veces.` : e.message);
    } finally { pon(false); if (corte) Club.trae(true); }                               // y si llegó, en cuanto vuelva internet se va solo a él
  },
  // Se cortó justo al pedir: ¿llegó o no? Aunque no conste se guarda la clave. Puede llegar tarde, y pedir otra vez con la misma nunca hace dos
  llego() {
    if (!Cesta.duda || !Api.ses || this.enviando) return null;
    return this.mira = Api.sel('comandas', `clave=eq.${Cesta.duda}&select=id`).then((r) => { if (!r.length) return null; Cesta.vacia(); return r[0].id; }).catch(() => null);
  },
  // La cuenta se hace aquí mismo, con el primer pedido
  async crea(er) {
    const v = (id) => ($('#' + id) || {}).value || '', tel = v('pT').replace(/\D/g, '');
    const falta = v('pN').trim().length < 2 ? ['Escribe tu nombre.', 'pN'] : tel.length < 9 ? ['Escribe tu teléfono, con sus 9 cifras.', 'pT'] : !$('#pC').checked ? ['Acepta las condiciones para seguir.', 'pC'] : null;
    if (falta) { const c = $('#' + falta[1]), l = c.closest('label'); l.classList.add('mal2'); l.dataset.falta = falta[0]; this.di(falta[0]); c.focus({ preventScroll: true }); l.scrollIntoView({ block: 'center', behavior: quieto() ? 'auto' : 'smooth' }); return false; }
    await Api.refreshIfNeeded(true); if (!Api.ses) await Api.entrarAnonimo(); // como en Club.entra(): una sesión que ya no se renueva no sirve para abrir la cuenta
    const r = await Api.rpc('app_alta', { p_nombre: v('pN').trim(), p_telefono: tel, p_acepta_datos: true, p_acepta_ofertas: $('#pO').checked, p_cumple: null, p_club: CLUB.club, p_codigo: (!Club.cerrado && Club.plast) || null });
    if (r.error && Club.plast && /tarjeta no se puede usar/.test(r.error)) { Club.plastico = null; er('Tu tarjeta de plástico no se puede usar. Toca «Pedir» otra vez para seguir sin ella, y pregunta en el mostrador.'); return false; }
    if (r.error) { er(r.error); if (!/ya tiene una cuenta/i.test(r.error)) return false; }
    document.activeElement.blur(); await Club.trae(true); if (Club.yo) this.F = {}; else er('Se ha cortado internet. Toca «Pedir» otra vez.'); return !!Club.yo;
  },
  async noPudo(r, er) {
    if (r.por === 'cupon') Cesta.vale = null; if (r.por === 'hora' || r.por === 'cerrado') Cesta.para = null; Cesta.guarda(); await Club.trae(true); // la carta, el horario y lo suyo, como están ahora
    er(r.por === 'precio' ? `El precio ha cambiado mientras pedías. Ahora son ${eur(r.total)}: míralo y toca «Pedir» otra vez.` : r.por === 'cuenta' ? 'Escribe tus datos y toca «Pedir» otra vez.' : r.error);
  },

  // ---- el pedido, ya hecho ----
  vivas: (C) => (C.D.comandas || []).filter((k) => Pedir.MARCHA.includes(k.estado)),
  hora(f) { const d = new Date(f), z = { timeZone: 'Europe/Madrid' }, dia = (x) => x.toLocaleDateString('es-ES', z); return `${d > Date.now() && dia(d) !== dia(new Date()) ? 'mañana a ' : ''}las ${d.toLocaleTimeString('es-ES', { ...z, hour: 'numeric', minute: '2-digit' })}`; },
  dicho(k) { // [título, qué hacer]
    const paga = k.cobrado ? '' : ' Pagas al recogerlo.', tarde = k.lista_para && Date.now() - Date.parse(k.lista_para) > 18e4;
    return { recibido: k.antes ? ['Pedido enviado', `${k.para ? `Para ${this.hora(k.para)}. ` : ''}${Carta.abierto() === false ? 'La tienda te lo confirma al abrir.' : 'Esperando a que la tienda lo confirme.'}`] : ['Di tu número al llegar', 'Paga en el mostrador y lo preparamos en ese momento.'],
      preparando: ['Lo estamos preparando', (tarde ? 'Tarda un poco más de lo previsto.' : k.lista_para ? `Listo sobre ${this.hora(k.lista_para)}.` : '') + paga], listo: ['¡Está listo!', `Recógelo en el mostrador${k.cobrado ? '' : ' y paga allí'}.`],
      entregado: ['Que aproveche', 'Gracias por venir.'], cancelado: ['Pedido cancelado', `${k.motivo ? k.motivo.replace(/\.?$/, '.') : ''}${k.cobrado ? ` Pide en el mostrador que te devuelvan los ${eur(k.total)}.` : ''}`], no_recogido: ['No recogido', 'Este pedido se quedó en la tienda.'] }[k.estado];
  },
  pasos(k) { const n = this.MARCHA.indexOf(k.estado); return n < 0 ? '' : `<ol class="pasos">${[k.antes ? 'Enviado' : 'Pedido', k.antes ? 'En cocina' : 'Pagado y en cocina', 'Listo'].map((t, i) => `<li class="${i < n || k.estado === 'listo' ? 'ya' : i === n ? 'va' : ''}"><i></i>${t}</li>`).join('')}</ol>`; },
  // La tarjeta de arriba del inicio cuando hay un pedido en marcha
  activa(C) { return this.vivas(C).map((k) => { const [t, x] = this.dicho(k); return `<button class="act e-${k.estado}" data-ve="comanda-${k.id}"><span class="act-n">${k.numero}</span><span><b>${t}</b><small>${esc(x)}</small></span>${ico('va')}</button>`; }).join(''); },
  comanda(con) {
    const P = Pedir, k = (this.D.comandas || []).find((x) => x.id === +con), cab = (t) => `<header class="alto"><button class="redondo" data-vuelve aria-label="Volver">${ico('volver')}</button><h1>${t}</h1></header>`;
    if (!k) return `${cab('Pedido')}<p class="caja nada">${this.D.comandas && !this.trayendo && !this.sinRed ? 'No encontramos ese pedido.' : 'Cargando…'}</p>`;
    const [t, x] = P.dicho(k), viva = P.MARCHA.includes(k.estado), qr = k.estado === 'recibido' && !k.antes, wa = (((this.D.negocio || {}).enlaces || {}).whatsapp || '').replace(/\D/g, ''); // en Gestión se guarda como enlace: https://wa.me/34…
    return `${cab(viva ? 'Tu pedido' : `Pedido ${k.numero}`)}<section class="com e-${k.estado}"><p class="com-t">${t}</p>${viva ? `<p class="com-n"><small>Pedido</small>${k.numero}</p>` : ''}<p>${esc(x)}</p>${P.pasos(k)}</section>
      ${viva && this.sinRed ? '<p class="estado">Esto es lo último que sabemos. Tu número vale igual: pregunta en el mostrador.</p>' : ''}
      ${viva && !k.aqui && !k.antes && k.estado === 'recibido' ? `<button class="cta sec" data-p="aqui:${k.id}">Ya estoy aquí</button>` : k.aqui && k.estado === 'recibido' ? '<p class="estado">Ya saben que has llegado.</p>' : ''}
      ${qr ? `<section class="caja cqr">${codigoQRSVG(k.codigo)}<p class="num letras">${esc(k.codigo)}</p><p class="info">O enseña este código.</p></section>` : ''}
      ${viva && P.avisa() ? '<button class="cta dos" data-p="avisame">Avísame cuando esté listo</button>' : ''}
      <section class="caja det"><div class="b"><h2>Lo que has pedido</h2>${k.lineas.map((l) => `<div class="dl"><span>${l.n}</span><div><b>${uni(l.t)}</b>${l.op ? `<small>${esc(Carta.resumen(l.op))}</small>` : ''}</div><b>${eur(l.i)}</b></div>`).join('')}${k.nota ? `<p class="info">«${esc(k.nota)}»</p>` : ''}${k.descuento ? `<div class="dl dto"><span></span><div>${esc((k.vale || 'Descuento').replace('Cupón: ', '').replace(/ · -[\d.,]+\s?€$/, ''))}</div><b>−${eur(k.descuento)}</b></div>` : ''}<div class="dl tot"><span></span><div><b>Total</b></div><b>${eur(k.total)}</b></div></div></section>
      ${viva && /^34\d{9}$/.test(wa) ? `<a class="cta dos" href="https://wa.me/${wa}?text=${encodeURIComponent(P.mensaje(k))}" target="_blank" rel="noopener">Enviarlo también por WhatsApp</a>` : ''}
      ${viva ? CLUB.llegar ? CLUB.llegar(this) : '' : `<button class="cta" data-p="repite:${k.id}">Pedir lo mismo</button>`}${k.estado === 'recibido' ? `<p class="centro"><button class="enlace" data-p="cancela:${k.id}">Cancelar el pedido</button></p>` : ''}<p class="info centro hecho">Hecho el ${fechaHora(k.creado).replace(',', ' a las')}</p>`;
  },
  mensaje: (k) => `Hola, soy ${Club.yo ? Club.yo.nombre : ''}. Mi pedido de la app es el ${k.numero} (${k.codigo}):\n${k.lineas.map((l) => `${l.n} ${l.t}${l.op ? ` (${Carta.resumen(l.op)})` : ''}`).join('\n')}\nTotal: ${eur(k.total)}`,
  ficha(k) {
    const viva = this.MARCHA.includes(k.estado), q = k.lineas.map((l) => (l.n > 1 ? `${l.n}\u00a0${l.t}` : l.t)).join(', '); // el número, siempre pegado a su plato
    const v = Carta.kiosco ? ['div class="hi-v"', 'div'] : [`button class="hi-v" data-ve="comanda-${k.id}"`, 'button']; // lo pedido en el kiosco no tiene más que ver: se repite y ya está
    return `<article class="caja hi"><${v[0]}><span class="hi-f">${k.lineas.slice(0, 3).map((l) => this.img(l.f || 'img/logo-kebab.webp')).join('')}</span><span><b>${esc(q)}</b><small>${fecha(k.creado).replace(`/${new Date().getFullYear()}`, '')} · ${eur(k.total)}${k.estado === 'entregado' ? '' : ` · ${{ recibido: 'en marcha', preparando: 'en cocina', listo: 'listo', cancelado: 'cancelado', no_recogido: 'no recogido' }[k.estado]}`}</small></span></${v[1]}>${viva ? '' : `<button class="boton" data-p="repite:${k.id}">Repetir</button>`}</article>`;
  },
  // Con el kiosco, lo que él dijo que había pedido, guardado en este móvil. Si no, los pedidos de la base
  suyos: (C) => (Carta.kiosco ? Cesta.H : C.D.comandas),
  repite(C) { const k = (this.suyos(C) || []).find((x) => x.estado === 'entregado'); return k && Carta.enciende ? `<div class="sobre"><h2>Repite tu pedido</h2><button class="enlace" data-ve="pedidos">Ver todos</button></div>${this.ficha(k)}` : ''; },
  historial() { const L = Pedir.suyos(this); return `<header class="alto"><button class="redondo" data-vuelve aria-label="Volver">${ico('volver')}</button><h1>Mis pedidos</h1></header>${L && L.length ? L.map((k, i) => Pedir.ficha(k) + (!i && Carta.kiosco && Cesta.puedeVolver() ? '<p class="info centro aun">¿Aún no has pedido? <button class="enlace" data-p="aun">Volver a la lista</button></p>' : '')).join('') : `<section class="vacio"><img src="img/k/box-pollo.webp" alt="" width="960" height="768"><h2>${L || !this.yo ? 'Aún no has pedido nada' : 'Cargando…'}</h2><button class="cta" data-ve="carta">Ver la carta</button></section>`}`; },

  // ---- toda la carta en una lista, para ver los precios de un vistazo ----
  lista() {
    const f = (p) => { const L = Pedir.tabla(p); return L.length ? `<div class="l v"><b>${uni(p.nombre)}</b>${L.map(([t, , x]) => `<span>${esc(t)}<b>${x}</b></span>`).join('')}</div>` : `<div class="l"><b>${uni(p.nombre)}</b><b>${euros(p.precio || 0)}</b></div>`; };
    return `<header class="alto"><button class="redondo" data-vuelve aria-label="Volver">${ico('volver')}</button><h1>Todos los precios</h1></header>${Carta.familias().map((s) => `<section class="caja lp"><div class="b"><h2>${esc(s.nombre)}</h2>${s.nota ? `<p class="info">${esc(s.nota)}</p>` : ''}${Carta.de(s.ref).filter((p) => p.precio != null).map(f).join('')}</div></section>`).join('')}`;
  },
  carta() {
    const F = Carta.familias().map((s) => [s, Carta.de(s.ref)]).filter(([, l]) => l.length); if (!F.length) return `<h1>¿Qué te apetece?</h1><p class="caja nada">${this.sinRed ? 'Necesitas internet para ver la carta la primera vez.' : 'Cargando la carta…'}</p>`;
    return `<h1>¿Qué te apetece?</h1>${Pedir.como()}<div class="rail" role="navigation" aria-label="Apartados de la carta">${F.map(([s]) => `<button data-p="fam:${s.ref}">${Pedir.img(s.foto)}<span>${esc(s.corto || s.nombre)}</span></button>`).join('')}</div>
      ${F.map(([s, l]) => `<section class="fam" id="f-${s.ref}"><h2>${esc(s.nombre)}</h2>${s.nota ? `<p class="info">${esc(s.nota)}</p>` : ''}<div class="platos">${l.map((p) => Pedir.tarjeta(p)).join('')}</div></section>`).join('')}<button class="cta dos" data-ve="precios">Ver todos los precios en una lista</button>${Pedir.alergia()}${CLUB.sinPedir ? CLUB.sinPedir(this) : ''}`;
  },
  // Al bajar por la carta se marca el apartado en el que se está
  espia() {
    if (this.ojo) this.ojo.disconnect(); const rail = $('.rail'); if (!rail) return;
    const marca = (ref) => { const b = $(`[data-p="fam:${ref}"]`, rail); if (!b || b.getAttribute('aria-current')) return; $$('button', rail).forEach((x) => x.removeAttribute('aria-current')); b.setAttribute('aria-current', 'true'); rail.scrollTo({ left: b.offsetLeft - rail.clientWidth / 2 + b.clientWidth / 2, behavior: quieto() ? 'auto' : 'smooth' }); };
    this.ojo = new IntersectionObserver((es) => { const v = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (v && !this.salta) marca(v.target.id.slice(2)); }, { rootMargin: '-170px 0px -60% 0px' });
    $$('.fam').forEach((s) => this.ojo.observe(s)); this.marca = marca; if (!$('[aria-current]', rail)) marca($('.fam').id.slice(2));
  },
  // con scrollTo y no con scrollIntoView: en Chrome hasta el 88, el movimiento de la tira cortaba el de la página y no se bajaba. Y iOS hasta 14.4 no entiende scroll-margin
  vaA(ref) { const s = $('#f-' + ref); if (!s) return; this.salta = true; if (this.marca) this.marca(ref); const y = s.getBoundingClientRect().top - (parseFloat(getComputedStyle(s).scrollMarginTop) || 86); scrollTo({ top: scrollY + y, behavior: quieto() || Math.abs(y) > 3000 ? 'auto' : 'smooth' }); clearTimeout(this.ts); this.ts = setTimeout(() => { this.salta = false; }, 900); },

  // ---- la barra del carrito, siempre a mano ----
  barra() {
    let b = $('#barra'); if (!b) { b = document.createElement('button'); b.id = 'barra'; b.dataset.ve = 'pedido'; $('.app').append(b); }
    const n = Cesta.n, ve = n && Carta.enciende && !/^(pedido|plato|comanda|entrar|kiosco)/.test(Club.en) && !(Carta.kiosco && /^tarjeta/.test(Club.en)) && !$('#fEntrar'); /* en su tarjeta tapaba «Guardar en mi móvil» */ document.body.classList.toggle('con-barra', !!ve); b.hidden = !ve;
    if (ve) { const t = `<u>${n}</u><span>${Carta.kiosco ? 'Mi' : 'Ver'} pedido</span><b>${euros(Cesta.cuentas().total)}</b>`; if (b.innerHTML !== t) { b.innerHTML = t; b.classList.remove('salta'); void b.offsetWidth; b.classList.add('salta'); } }
  },

  // ---- mientras hay un pedido en marcha se pregunta cómo va. Y en el carrito con los pedidos parados, si ya se puede ----
  vigila() {
    clearTimeout(this.reloj); const v = Api.ses ? this.vivas(Club) : [], parado = Club.en === 'pedido' && Carta.manda && Carta.pedidos.pausa; if (!v.length && !parado) return;
    this.reloj = setTimeout(async () => {
      if (!document.hidden && !Club.sinRed) { // sin internet ya prueba Club, cada vez más despacio
        if (!v.length || Date.now() - (Club.D.cuando || 0) > 60000) await Club.trae(true);    // todo, una vez por minuto: así la base cierra también el que nadie ha atendido
        else for (const k of v) try { const x = await Api.rpc('app_comanda_ver', { p_id: k.id }); if (x) this.cambia(x); } catch (e) { if (e.red) { await Club.trae(true); break; } }
      }
      this.vigila();
    }, Club.en.startsWith('comanda-') ? 4000 : 12000);
  },
  cambia(x) {
    const L = Club.D.comandas || [], a = L.find((k) => k.id === x.id); if (!a) return; L[L.indexOf(a)] = x; Club.guarda(); Club.pinta(); this.noticia(a, x); if (a.estado !== x.estado && x.cobrado) Club.trae(true);
  },
  // Lo que no se le puede pasar, esté en la pantalla que esté o acabe de abrir la app
  noticia(a, x) {
    if (!a || a.estado === x.estado || Date.now() - Date.parse(x.creado) > 432e5) return;
    if (x.estado === 'listo') Club.fiesta(String(x.numero), '¡Está listo!', 'Recógelo en el mostrador');
    if (x.estado === 'cancelado') modal(`<h3>Tu pedido ${x.numero} se ha cancelado</h3><p>${esc(this.dicho(x)[1])}</p><button class="cta" onclick="cerrarModal()">Vale</button>`);
  },
  avisa: () => Club.push.vale() && Notification.permission === 'default',
  async toca(e) {
    const b = e.target.closest('[data-p]'); if (!b || b.disabled) return; const [q, a, z] = b.dataset.p.split(':'), S = this.P;
    if (this.enviando && ['mas', 'ln', 'cambia', 'echa', 'usa', 'vale', 'quitavale', 'repite'].includes(q)) return toast('Espera, estamos enviando tu pedido'); // lo que se añadiera ahora no iría en él
    if (q === 'mas') { const p = Carta.plato(a), op = p && this.directo(p); if (!p) return; if (!op) return Club.ve('plato-' + a); if (!this.mete({ ref: a, n: 1, op })) return; this.di(`Añadido: ${p.nombre}`); b.classList.add('ya'); setTimeout(() => b.classList.remove('ya'), 700); if (Club.en === 'pedido') this.pinta(); return; }
    if (q === 'fam') { if (Club.en !== 'carta') { Club.ve('carta'); return requestAnimationFrame(() => this.vaA(a)); } return this.vaA(a); }
    if (q === 'op' || q === 'qt') return this.elige(a, z, q === 'qt');
    if (q === 'n') { S.n = Math.min(20, Math.max(1, S.n + +a)); return this.refresca(); }
    if (q === 'echa') return this.echa();
    if (q === 'menu') { const p = Carta.plato(S.ref); S.prepara = { n: S.n, op: { ...S.sel, ...(p.menu.op || {}) }, en: S.en, de: true }; return Club.ve('plato-' + p.menu.ref); }
    if (q === 'ln') { const n = Cesta.L[+a].n + +z; Cesta.cuantos(+a, n); if (+z < 0 && n < 2) this.quieta(); return this.pinta(); } // al bajar a uno, el menos pasa a ser la papelera; y al borrar, el plato de abajo sube a su sitio
    if (q === 'cambia') { const l = Cesta.L[+a]; S.prepara = { op: l.op, n: l.n, en: l }; return Club.ve('plato-' + l.ref); }
    if (q === 'quitavale') { Cesta.vale = null; Cesta.guarda(); return this.pinta(); }
    if (q === 'vales') { const c = Cesta.cuentas(), L = this.vales(c.suma, c.lineas); this.hay = L; modal(`<h3>Cupones${Club.cerrado ? '' : ' y premios'}</h3>${L.map((x) => `<button class="vl" data-p="vale:${x.id}"${x.no ? ' disabled' : ''}>${x.f ? this.img(x.f) : ''}<span><b>${esc(x.t)}</b><small>${esc(x.no || `Te quita ${euros(x.q)}`)}</small></span></button>`).join('')}<button class="cta dos" onclick="cerrarModal()">Cerrar</button>`); return; }
    if (q === 'vale') { const x = (this.hay || []).find((y) => y.id === a); if (x) { Cesta.vale = x.v; Cesta.guarda(); cerrarModal(); this.pinta(); } return; }
    if (q === 'usa') { // desde la pantalla de cupones
      const o = (Club.D.ofertas || []).find((x) => x.id === +a); if (!o) return; Cesta.vale = this.cupon(o); cerrarModal();
      const p = Carta.plato(o.dto_producto); if (p && !Cesta.L.some((l) => l.ref === p.ref)) { Cesta.guarda(); toast('Cupón puesto. Añade el plato y se descuenta solo.'); return Club.ve('plato-' + p.ref); } Cesta.guarda(); if (Cesta.n) return Club.ve('pedido'); toast('Cupón puesto. Se descuenta solo al pedir.'); return Club.ve('carta');
    }
    if (q === 'tengo') { Club.ve('entrar'); Club.alta = 'ya'; Club.tras = 'pedido'; return Club.pinta(); }
    if (q === 'pide') return this.pide(+a);
    if (q === 'aqui') return seguro(async () => { this.cambia(await Api.rpc('app_comanda_aqui', { p_id: +a })); }, b);
    if (q === 'cancela') return Club.pregunta('¿Cancelar el pedido?', 'Aún no lo hemos empezado. No tienes que pagar nada.', 'Sí, cancelar', async () => {
      let x; try { x = await Api.rpc('app_comanda_cancela', { p_id: +a }); } catch (e) { if (!e.red) { cerrarModal(); Club.trae(true); } throw e; } // ya está en cocina: se cierra la pregunta y se ve cómo va
      Club.D.comandas = Club.D.comandas.map((y) => (y.id === x.id ? x : y)); Club.guarda(); Club.pinta();
    });
    if (q === 'hecha') { Cesta.marca(+a); if (navigator.vibrate) try { navigator.vibrate(15); } catch (e) {} return this.marcas(); }
    if (q === 'hecho') { Cesta.hecho(); this.quieta(); Club.ve('pedidos', true); return toast('Que aproveche. Lo tienes aquí para repetirlo.'); }
    if (q === 'aun') { Cesta.deshace(); this.quieta(); return Club.ve('kiosco', true); }
    if (q === 'repite') {
      const k = (this.suyos(Club) || []).find((x) => x.id === +a), cuantas = (o) => Object.values(o || {}).flat().length; if (!k) return; const fuera = []; let mira = 0, antes = 0, ahora = 0;
      for (const l of k.lineas) { const p = Carta.plato(l.ref), op = p && this.hoy(p, l.sel), x = p && Carta.linea({ ref: l.ref, n: l.n, op }); if (!p || x.mal) { fuera.push(l.t); continue; } if (cuantas(op) < cuantas(l.sel)) mira++; else { antes += l.i; ahora += x.i; } this.mete({ ref: l.ref, n: l.n, op }); }
      const falta = fuera.length === k.lineas.length ? 'Hoy no hay nada de eso' : fuera.length ? `${Carta.kiosco ? `Hoy no hay: ${fuera.join(', ')}` : 'Hay algo que hoy no está'}. ${Carta.kiosco && mira ? 'Mira también lo demás, que hay algo que no queda.' : 'Lo demás ya lo tienes puesto.'}` : mira ? 'Hay algo que hoy no queda. Míralo antes de pedir.' : '';
      const otro = Carta.kiosco && antes !== ahora ? `El precio ha cambiado: antes ${eur(antes)}, ahora ${eur(ahora)}.` : ''; if (falta || otro) toast(`${falta} ${otro}`.trim(), !!falta); if (Cesta.n) Club.ve('pedido'); return;
    }
    if (q === 'avisame') return seguro(async () => { await Club.push.activa(); toast('Te avisaremos cuando esté listo'); Club.pinta(); }, b);
  },
  pinta() { const a = document.activeElement; if (a && a.closest('#pantalla')) a.blur(); Club.pinta(); }, // sin esto, con el teclado abierto no se repinta
  empieza() {
    Carta.abre(CLUB.club); Cesta.abre(); Cesta.cambia = () => this.barra();
    document.addEventListener('click', (e) => this.toca(e));
    document.addEventListener('input', (e) => { const i = e.target, l = i.closest('.mal2'); if (l) l.classList.remove('mal2'); if (i.closest('.datos')) this.F[i.id] = i.type === 'checkbox' ? i.checked : i.value; if (e.target.id === 'pNota') { Cesta.nota = e.target.value.slice(0, 200); Cesta.guarda(); } });
    document.addEventListener('visibilitychange', () => this.luz());
    addEventListener('storage', (e) => { if (![Cesta.K, Cesta.KH].includes(e.key) || this.enviando) return; Object.assign(Cesta, { L: [], vale: null, nota: '', para: null, duda: null, dudaDe: null }); Cesta.abre(); this.barra(); Club.pinta(); this.marcas(); }); // la misma app abierta en dos sitios: es un solo carrito
    document.addEventListener('change', (e) => { if (e.target.id === 'pH') { const h = Carta.huecos().find((x) => x.iso.slice(0, 16) === e.target.value); Cesta.para = h ? h.iso : null; Cesta.guarda(); } });
  }
};
Object.assign(CLUB, {
  suyo: ['comandas'], padres: { plato: 'carta', pedido: 'carta', kiosco: 'pedido', comanda: 'pedidos', pedidos: 'cuenta', precios: 'carta', ...CLUB.padres },
  pantallas: { ...CLUB.pantallas, carta: Pedir.carta, precios: Pedir.lista, _plato: Pedir.plato, pedido: Pedir.carrito, kiosco: Pedir.kiosco, pedidos: Pedir.historial, _comanda: Pedir.comanda },
  abre: { entrar: (con, atras) => { if (!atras) { Club.alta = 'nueva'; Club.tras = null; } }, plato: (ref, atras) => Pedir.empiezaPlato(ref, atras), comanda: () => setTimeout(() => Pedir.vigila()), pedido: () => setTimeout(() => Pedir.vigila()) },
  alPintar: { ...CLUB.alPintar, plato: () => Pedir.refresca(), carta: () => Pedir.espia(), kiosco: () => Pedir.marcas(), pedido: () => { for (const id in Pedir.F) { const i = $('#' + id); if (i && !i.checked && (i.type === 'checkbox' || !i.value)) i[i.type === 'checkbox' ? 'checked' : 'value'] = Pedir.F[id]; } } },
  async trae(C) {
    const cuenta = () => { const c = Cesta.cuentas(); return [JSON.stringify([Cesta.L, Cesta.vale, c.lineas.map((x) => !!x.mal)]), c.total]; }, [que, total] = cuenta(), [, l] = await Promise.all([Carta.trae(), (async () => {
      const id = await Pedir.llego(), l = Api.ses ? await Api.rpc('app_comandas') : []; if (id) setTimeout(() => { toast('Tu pedido sí que llegó'); C.ve('comanda-' + id); }); return l;
    })()]);
    const [ahora, son] = cuenta(), lo = ['pedido', 'kiosco'].includes(C.en); if ((lo || Carta.kiosco) && !Pedir.enviando && ahora === que && son !== total) toast(`El precio ${lo ? '' : 'de tu pedido '}ha cambiado: ahora son ${eur(son)}`); // lo mismo de antes, a otro precio. Con el kiosco se puede haber dejado a medias ayer: se dice nada más volver
    const eran = C.D.comandas || []; C.D.comandas = l; Promise.resolve(C.trayendo).then(() => { for (const x of l) Pedir.noticia(eran.find((k) => k.id === x.id), x); Pedir.vigila(); }); // después de los puntos: que esté listo es lo último que se tiene que ver
    return { comandas: l };
  }
});
