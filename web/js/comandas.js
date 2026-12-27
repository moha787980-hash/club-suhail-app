// Los pedidos de la app, en el mostrador: lo que falta por pagar, lo que está en cocina y lo que ya se puede dar.
// Cada toque se puede repetir: si se corta internet y se vuelve a pulsar, un pedido no se cobra ni cambia dos veces.
{
const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICO = {
  son: svg('<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z"/><path d="M15.500 9a4.200 4.200 0 0 1 0 6M18.200 6.500a7.800 7.800 0 0 1 0 11"/>'), mudo: svg('<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z"/><path d="m16 9.500 5 5M21 9.500l-5 5"/>'),
  imp: svg('<path d="M7 8V3.500h10V8M7 17H4V10.500A2.500 2.500 0 0 1 6.500 8h11a2.500 2.500 0 0 1 2.500 2.500V17h-3"/><path d="M7 14h10v6.500H7z"/>'), tel: svg('<path d="M6 3.500h3.200l1.600 4.200-2 1.600a12 12 0 0 0 5.900 5.900l1.600-2 4.200 1.600V18a2.500 2.500 0 0 1-2.700 2.500A16.300 16.300 0 0 1 3.500 6.200 2.500 2.500 0 0 1 6 3.500z"/>'),
};
const HORA = (x) => new Date(x).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
const HACE = (x) => { const m = Math.max(0, Math.floor((Date.now() - new Date(x)) / 60000)); return m < 1 ? 'ahora mismo' : m < 60 ? `hace ${m} min` : `hace ${Math.floor(m / 60)} h`; };
const VIVOS = ['recibido', 'preparando', 'listo'], ACABADOS = { entregado: 'Entregado', cancelado: 'Cancelado', no_recogido: 'No vino' };
const MOTIVOS = ['No queda algo de lo que has pedido', 'Estamos cerrando', 'Ahora mismo no damos abasto'];
const lee = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, pon = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };

const Comandas = window.Comandas = {
  neg: '', D: null, marca: null, col: 'recibido', busca: '', tocados: new Set(), llaman: new Set(), malo: null, latido: null, puede: () => true, al: () => {}, hechos: false,
  mudo: lee('clubSuhail.mudo') === 'si', papelSolo: lee('clubSuhail.papel') === 'si',
  get modo() { return this.D ? this.D.pedidos.modo : 'no'; },
  cols() { return this.modo === 'antes' ? [['recibido', 'Nuevos'], ['preparando', 'En cocina'], ['listo', 'Para recoger']] : [['recibido', 'Por pagar'], ['preparando', 'En cocina'], ['listo', 'Para entregar']]; },

  // ---- traer y vigilar ----
  async abre(neg, puede, al) { Object.assign(this, { neg, puede, al, D: null, marca: null, busca: '', hechos: false }); this.llaman.clear(); await this.trae(); this.late(); },
  cierra() { this.neg = ''; this.D = null; this.llaman.clear(); },
  // el reloj va aparte (en un «worker») para que el navegador no lo duerma si hay otra ventana delante, como la caja de siempre
  late() {
    if (this.latido) return; const t = () => { if (!this.neg) return; this.trae().catch(() => {}); if (this.llaman.size) this.suena(); this.horas(); };
    try { this.latido = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),4000)'], { type: 'text/javascript' }))); this.latido.onmessage = t; this.latido.onerror = () => { this.latido = setInterval(t, 4000); }; } catch (e) { this.latido = setInterval(t, 4000); }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { t(); this.despierta(); } });
  },
  async trae() {
    if (this.yendo) return; this.yendo = true; const neg = this.neg;
    try {
      const d = await Api.rpc('caja_comandas', { p_negocio: neg, p_marca: this.marca }); if (neg !== this.neg) return;
      if (this.malo) { this.malo = null; this.franja(); } if (!d.igual) { this.marca = d.marca; this.llega(d); }
    } catch (e) { if (!e.red) throw e; if (!this.malo) { this.malo = Date.now(); this.franja(); } } finally { this.yendo = false; }
  },
  llega(d) {
    const era = this.D && new Map(this.D.vivas.map((k) => [k.id, k])); this.D = d;
    if (era) d.vivas.filter((k) => !era.has(k.id)).forEach((k) => { if (!k.antes) this.suena(1); this.dice(`Pedido nuevo, el ${k.numero}`); });
    this.quienes(); this.pinta(); this.al(this);
  },
  // los que piden atención: uno nuevo que hay que aceptar, o alguien que ya está en la tienda para pagar
  quienes() { this.llaman = new Set(this.D.vivas.filter((k) => k.estado === 'recibido' && (k.antes || (k.aqui && !this.tocados.has(k.id)))).map((k) => k.id)); document.title = (this.llaman.size ? `(${this.llaman.size}) ` : '') + 'Caja · Suhail'; },
  // lo que contesta la base se ve al momento, sin esperar a la siguiente vuelta
  cambia(k) { const D = this.D; if (!D) return; D.vivas = D.vivas.filter((x) => x.id !== k.id); D.hechas = D.hechas.filter((x) => x.id !== k.id); if (VIVOS.includes(k.estado)) { D.vivas.push(k); D.vivas.sort((a, b) => a.id - b.id); } else D.hechas.unshift(k); this.marca = null; this.quienes(); this.pinta(); this.al(this); },
  async haz(id, accion, mas, b) { return seguro(async () => { const antes = this.uno(id), k = await Api.rpc('caja_comanda', { p_id: +id, p_accion: accion, ...(mas || {}) }); this.cambia(k); if (this.papelSolo && !k.aviso && antes && antes.estado === 'recibido' && k.estado === 'preparando') this.papel(k); return k; }, b); },
  uno(id) { return this.D && [...this.D.vivas, ...this.D.hechas].find((k) => k.id === +id); },

  // ---- sonido y pantalla encendida ----
  suena(n = 2) {
    if (this.mudo) return; try {
      const a = this.audio || (this.audio = new (window.AudioContext || window.webkitAudioContext)()); if (a.state === 'suspended') a.resume().catch(() => {});
      for (let i = 0; i < n; i++) [[988, 0], [1319, 0.16]].forEach(([f, d]) => { const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + i * 0.55 + d; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42); o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.45); });
    } catch (e) {} if (navigator.vibrate) try { navigator.vibrate([120, 60, 120]); } catch (e) {}
  },
  async despierta() { try { if (!this.luz && !document.hidden) { this.luz = await navigator.wakeLock.request('screen'); this.luz.addEventListener('release', () => { this.luz = null; }); } } catch (e) {} },
  dice(t) { const e = $('#pdVoz'); if (e) e.textContent = t; },

  // ---- el tablero ----
  opciones(l) { return (l.op || []).map((o) => { const t = `${o.n > 1 ? o.n + ' ' : ''}${esc(o.t)}`; return o.g === 'sin' ? `<em>${t}</em>` : o.s ? `<strong>${t}</strong>` : t; }).join(', '); },
  lineas(k) { return `<ul class="cm-l">${k.lineas.map((l) => `<li><b>${l.n}</b><div><span>${esc(l.t)}</span>${l.op && l.op.length ? `<small>${this.opciones(l)}</small>` : ''}</div></li>`).join('')}</ul>`; },
  cuando(k) {
    const p = k.pasos || {}, d = (x, t) => `<span data-hace="${x}" data-t="${t}">${t} ${HACE(x)}</span>`;
    if (k.estado === 'recibido') return k.antes ? (k.para ? `Lo quiere a las ${HORA(k.para)}` : 'Lo quiere cuanto antes') : k.aqui ? '<mark>Ya está en la tienda</mark>' : d(k.creado, 'Lo pidió');
    if (k.estado === 'preparando') return k.lista_para && k.antes ? `<span class="${new Date(k.lista_para) < Date.now() ? 'tarde' : ''}">Para las ${HORA(k.lista_para)}</span>` : d(k.cobrado || p.preparando || k.creado, 'En cocina');
    if (k.estado === 'listo') return d(p.listo || k.cambio || k.creado, 'Listo'); return `${ACABADOS[k.estado]}${p[k.estado] ? ' a las ' + HORA(p[k.estado]) : ''}`;
  },
  botones(k, ficha) {
    const b = (a, t, c) => `<button class="${c || 'cta'}" data-c="${a}:${k.id}">${t}</button>`;
    if (k.estado === 'recibido') return k.antes ? b('acepta', 'Aceptar') + (ficha ? '' : b('no', 'No podemos', 'cta dos')) : b('cobra', `Cobrar ${eur(k.total)}`);
    if (k.estado === 'preparando') return b('listo', 'Está listo', 'cta azul'); if (k.estado === 'listo') return k.cobrado ? b('da', 'Entregado', 'cta azul') : b('cobra', `Cobrar ${eur(k.total)} y entregar`); return '';
  },
  carta(k) {
    return `<article class="cm ${k.estado}${this.llaman.has(k.id) ? ' llama' : ''}"><button class="cm-h" data-c="ver:${k.id}" aria-label="Ver el pedido ${k.numero}"><b>${k.numero}</b><span><strong>${esc(k.nombre)}</strong><small>${this.cuando(k)}</small></span><i class="${k.cobrado ? 'si' : ''}">${k.cobrado ? 'Pagado' : eur(k.total)}</i></button>
      ${this.lineas(k)}${k.nota ? `<p class="cm-n">${esc(k.nota)}</p>` : ''}<footer>${this.botones(k)}</footer></article>`;
  },
  coincide(k) { const q = this.busca.trim().toLowerCase(); return !q || String(k.numero) === q || k.codigo.toLowerCase().includes(q) || (k.nombre || '').toLowerCase().includes(q) || (k.telefono || '').endsWith(q.length > 2 ? q : 'x'); },
  pinta() {
    const e = $('#pdCols'); if (!e || !this.D || $('#ped').hidden) return; const D = this.D, n = (q) => D.vivas.filter((k) => k.estado === q).length;
    $('#pdE').innerHTML = this.estado(); $('#pdQ').innerHTML = this.cols().map(([q, t]) => `<button role="tab" aria-selected="${!this.hechos && q === this.col}" data-c="col:${q}">${t}${n(q) ? ` <b>${n(q)}</b>` : ''}</button>`).join('') + `<button role="tab" class="hch" aria-selected="${this.hechos}" data-c="hechos:1">Hechos${D.hechas.length ? ` <b>${D.hechas.length}</b>` : ''}</button>`;
    const vacio = { recibido: this.modo === 'antes' ? 'Aquí entran los pedidos nuevos.' : 'Aquí entran los pedidos. Se cobran cuando el cliente llega.', preparando: 'Nada en cocina.', listo: 'Nada por entregar.' };
    const h = this.hechos ? `<section class="col entera"><h2>Hechos en las últimas horas</h2><div class="cm-t">${D.hechas.filter((k) => this.coincide(k)).map((k) => `<button class="hc" data-c="ver:${k.id}"><b>${k.numero}</b><span><strong>${esc(k.nombre)}</strong><small>${this.cuando(k)}</small></span><i>${eur(k.total)}</i></button>`).join('') || '<p class="nada">Todavía no hay ninguno.</p>'}</div></section>`
      : this.cols().map(([q, t]) => { const l = D.vivas.filter((k) => k.estado === q && this.coincide(k)).sort((a, b) => (q === 'recibido' ? !!b.aqui - !!a.aqui : 0) || (a.lista_para && b.lista_para ? new Date(a.lista_para) - new Date(b.lista_para) : a.id - b.id)); return `<section class="col${q === this.col ? ' on' : ''}"><h2>${t}<b>${l.length || ''}</b></h2>${l.map((k) => this.carta(k)).join('') || `<p class="nada">${this.busca ? 'Ninguno con eso.' : vacio[q]}</p>`}</section>`; }).join('');
    if (e._h !== h) { e._h = h; e.innerHTML = h; e.classList.toggle('uno', this.hechos); } this.franja();
  },
  horas() { $$('[data-hace]').forEach((e) => { const t = `${e.dataset.t} ${HACE(e.dataset.hace)}`; if (e.textContent !== t) e.textContent = t; }); },
  estado() {
    const p = this.D.pedidos, pu = this.puede('pausa'), ce = p.modo === 'antes' && p.abierto === false;
    return `<div class="pdE${p.pausa || ce ? ' para' : ''}"><i></i><p><b>${p.pausa ? 'Pedidos en pausa' : ce ? 'Cerrado a esta hora' : 'Recibiendo pedidos'}</b><small>${p.pausa ? 'En la app no se puede pedir' : ce ? 'En la app se puede pedir para más tarde' : p.modo === 'antes' ? 'Se preparan al aceptarlos' : 'Se preparan cuando el cliente llega y paga'}</small></p>
      ${p.modo === 'antes' && pu ? `<div class="paso"><small>Tardamos</small><button data-c="min:-5" aria-label="Cinco minutos menos">−</button><b>${p.minutos} min</b><button data-c="min:5" aria-label="Cinco minutos más">+</button></div>` : ''}${pu ? `<button class="boton${p.pausa ? ' ok' : ''}" data-c="pausa:${p.pausa ? 0 : 1}">${p.pausa ? 'Volver a recibir' : 'Pausar'}</button>` : ''}</div>`;
  },
  franja() { const e = $('#pdMal'); if (!e) return; e.hidden = !this.malo; if (this.malo) e.textContent = `Sin internet desde las ${HORA(this.malo)}. No entran pedidos nuevos hasta que vuelva.`; },

  // ---- un pedido entero ----
  ficha(k) {
    this.tocados.add(k.id); this.quienes(); this.pinta(); const viva = VIVOS.includes(k.estado), t = (k.telefono || '').replace(/\D/g, '');
    const atras = (k.estado === 'listo' ? 'Aún no está listo' : k.estado === 'entregado' && Date.now() - new Date((k.pasos || {}).entregado || 0) < 1800000 ? 'No se ha entregado' : k.estado === 'preparando' && !k.cobrado ? 'Quitar de cocina' : '');
    const s = modal(`<div class="fk"><header><b>${k.numero}</b><div><h3>${esc(k.nombre)}</h3><p>${this.cuando(k)}</p></div><i class="${k.cobrado ? 'si' : ''}">${k.cobrado ? 'Pagado' : viva ? 'Por pagar' : ''}</i></header>
      ${this.lineas(k)}${k.nota ? `<p class="cm-n">${esc(k.nota)}</p>` : ''}<div class="fk-t">${k.descuento ? `<p><span>${esc(k.vale || 'Descuento')}</span><b>−${eur(k.descuento)}</b></p>` : ''}<p class="g"><span>Total</span><b>${eur(k.total)}</b></p></div>
      ${k.motivo ? `<p class="info">${esc(k.motivo)}</p>` : ''}${k.plantones && viva ? `<p class="cm-n">Ojo: ${k.plantones === 1 ? 'una vez no vino' : `${k.plantones} veces no vino`} a recoger.</p>` : ''}
      ${viva ? this.botones(k, true) : ''}<div class="fk-b">${k.estado === 'preparando' ? `<button class="boton" data-c="mas:${k.id}">Cambiar la hora</button>` : ''}${atras ? `<button class="boton" data-c="atras:${k.id}">${atras}</button>` : ''}<button class="boton" data-c="imp:${k.id}">${ICO.imp}Imprimir</button>${t ? `<a class="boton" href="tel:+34${t}">${ICO.tel}${t.replace(/(\d{3})(?=\d)/g, '$1 ')}</a>` : ''}
      ${k.estado === 'listo' && k.antes && !k.cobrado ? `<button class="boton mal" data-c="novino:${k.id}">No ha venido</button>` : ''}${viva ? `<button class="boton mal" data-c="no:${k.id}">Cancelar el pedido</button>` : ''}</div>
      <p class="info">Código ${esc(k.codigo)} · ${fechaHora(k.creado)}${k.veces ? ` · ha pedido ${k.veces} ${k.veces === 1 ? 'vez' : 'veces'}` : ' · es su primer pedido'}</p><button class="cta dos" onclick="cerrarModal()">Cerrar</button></div>`);
    s.classList.add('ancha'); return s;
  },
  async busca1(cod) { const k = await Api.rpc('caja_comanda_ver', { p_negocio: this.neg, p_codigo: cod }); if (!k) return toast('Ese pedido no es de esta tienda', true); this.cambia(k); this.ficha(k); if (k.estado === 'recibido' && !k.antes) this.cobra(k); },
  cobra(k, aviso) {
    this.tocados.add(k.id); this.quienes(); const da = k.estado === 'listo';
    const s = modal(`<div class="fk co"><p class="info">Pedido ${k.numero}, ${esc(k.nombre)}</p><p class="co-t">${eur(k.total)}</p>${aviso ? `<p class="cm-n">${esc(aviso)}</p>` : ''}${k.descuento ? `<p class="info">Ya lleva quitado ${esc(k.vale || 'su descuento')}: −${eur(k.descuento)}</p>` : ''}${this.lineas(k)}<p class="info">Cóbralo en tu caja, como siempre.</p><button class="cta" id="coS">${da ? 'Cobrado y entregado' : k.estado === 'preparando' ? 'Cobrado' : 'Cobrado, a cocina'}</button><button class="cta dos" onclick="cerrarModal()">Todavía no</button></div>`);
    $('#coS', s).onclick = async (e) => { const r = await this.haz(k.id, da ? 'entregar' : 'cobrar', null, e.currentTarget); if (!r) return; if (r.aviso) return this.cobra(r, r.aviso); cerrarModal(); this.hecho(da ? `Pedido ${k.numero} cobrado y entregado` : `Pedido ${k.numero} cobrado. A cocina`); };
  },
  acepta(k, cambia) {
    const s = modal(`<div class="fk"><h3>${cambia ? 'Nueva hora' : `Pedido ${k.numero}: ¿en cuánto está?`}</h3><p class="info">${k.para && !cambia ? `Lo quiere a las ${HORA(k.para)}.` : 'Se lo decimos al cliente en la app.'}</p>${k.para && !cambia ? `<button class="cta" data-m="">Para las ${HORA(k.para)}</button>` : ''}<div class="mins">${[5, 10, 15, 20, 30, 45].map((m) => `<button data-m="${m}"><b>${m}</b> min</button>`).join('')}</div><button class="cta dos" onclick="cerrarModal()">Cancelar</button></div>`);
    $$('[data-m]', s).forEach((b) => { b.onclick = async () => { const r = await this.haz(k.id, cambia ? 'minutos' : 'aceptar', b.dataset.m ? { p_minutos: +b.dataset.m } : null, b); if (!r) return; cerrarModal(); this.hecho(`Pedido ${k.numero} para las ${HORA(r.lista_para)}`); }; });
  },
  noPuede(k) {
    const s = modal(`<div class="fk"><h3>Cancelar el pedido ${k.numero}</h3><p class="info">${k.cobrado ? `Devuélvele ${eur(k.total)}. Los puntos se quitan solos.` : 'El cliente lo verá en su app con el motivo que elijas.'}</p><div class="mot">${[...MOTIVOS, 'Lo ha pedido el cliente'].map((m, i) => `<label><input type="radio" name="mot" value="${esc(m)}"${i ? '' : ' checked'}><span>${esc(m)}</span></label>`).join('')}</div><button class="cta" id="noS">Cancelar el pedido</button><button class="cta dos" onclick="cerrarModal()">Volver</button></div>`);
    $('#noS', s).onclick = async (e) => { const r = await this.haz(k.id, 'cancelar', { p_motivo: $('[name=mot]:checked', s).value }, e.currentTarget); if (r) { cerrarModal(); toast(`Pedido ${k.numero} cancelado`); } };
  },
  // lo que se acaba de hacer, con su «Deshacer» a mano
  hecho(t, id) { let e = $('#hecho'); if (!e) { e = document.createElement('div'); e.id = 'hecho'; e.setAttribute('role', 'status'); document.body.append(e); } e.innerHTML = `<span>${esc(t)}</span>${id ? `<button data-c="atras:${id}">Deshacer</button>` : ''}`; e.className = 'on'; clearTimeout(e._t); e._t = setTimeout(() => { e.className = ''; }, 7000); },
  papel(k) {
    let e = $('#papel'); if (!e) { e = document.createElement('div'); e.id = 'papel'; document.body.append(e); }
    e.innerHTML = `<h1>${k.numero}</h1><p class="c">${esc(k.nombre)}</p><p class="c">${fechaHora(k.creado)}${k.lista_para && k.antes ? ` · para las ${HORA(k.lista_para)}` : ''}</p><hr>${k.lineas.map((l) => `<p class="l">${l.n} x ${esc(l.t)}</p>${(l.op || []).map((o) => `<p class="o${o.g === 'sin' ? ' s' : ''}">${o.n > 1 ? o.n + ' x ' : ''}${esc(o.t)}</p>`).join('')}`).join('')}${k.nota ? `<p class="n">${esc(k.nota)}</p>` : ''}<hr><p class="t"><span>${k.cobrado ? 'PAGADO' : 'POR PAGAR'}</span><span>${eur(k.total)}</span></p><p class="c">Kebab Suhail · ${esc(k.codigo)}</p>`; window.print();
  },

  // ---- lo que se ha acabado ----
  async agotado() {
    const e = $('#agL'); if (Carta.club !== this.neg) Carta.abre(this.neg); await Carta.trae(); const D = Carta.D; if (!D) return;
    const cosas = new Map(), pon = (id, t, f) => { const c = cosas.get(id); if (!c) cosas.set(id, { t, f }); else { c.t = c.t || t; c.f = c.f || f; } };
    D.productos.forEach((p) => { (p.usa || []).forEach((u) => pon(u, '', '')); });
    const grupos = [...Object.values(D.grupos), ...D.productos.flatMap((p) => (p.opciones || []).filter((g) => g && g.opciones))]; grupos.filter((g) => g.tipo !== 'quita').forEach((g) => g.opciones.forEach((o) => { if (o.foto && o.id !== 'mixto') pon(o.id, o.nombre, o.foto); })); // lo que no tiene foto no es una cosa: «Así está bien», un tamaño…
    cosas.forEach((c, id) => { if (!c.t) c.t = id[0].toUpperCase() + id.slice(1); if (!c.f) c.f = (D.productos.filter((p) => p.ref.includes(id) && !/^(menu|pack)/.test(p.ref)).sort((a, b) => a.ref.length - b.ref.length)[0] || D.productos.find((p) => (p.usa || []).includes(id)) || {}).foto; });
    const q = ($('#agQ').value || '').trim().toLowerCase(), va = (t) => !q || t.toLowerCase().includes(q), fuera = new Map(((this.D && this.D.agotados) || (D.agotados || []).map((x) => ({ que: x }))).map((a) => [a.que, a]));
    const fila = (id, t, f, s) => { const a = fuera.get(id); return `<button class="ag${a ? ' no' : ''}" data-c="ago:${esc(id)}" data-t="${esc(t)}"><img src="${esc(Carta.mini(f || ''))}" alt="" loading="lazy" width="56" height="50"><span><strong>${esc(t)}</strong><small>${a ? (a.hasta ? 'Agotado por hoy' : 'Agotado hasta que lo pongas') : s || ''}</small></span><i>${a ? 'No queda' : 'Hay'}</i></button>`; };
    const ing = [...cosas].filter(([, c]) => va(c.t)).map(([id, c]) => fila(id, c.t, c.f)).join('');
    e.innerHTML = `${ing ? `<h2>Ingredientes, panes, bebidas y salsas</h2><p class="info">Si se acaba el pollo, se quitan solos todos los platos con pollo.</p><div class="ags">${ing}</div>` : ''}${Carta.familias().map((s) => { const l = Carta.de(s).filter((p) => va(p.nombre)); return l.length ? `<h2>${esc(s.nombre)}</h2><div class="ags">${l.map((p) => fila(p.ref, p.nombre, p.foto, p.precio == null ? '' : eur(p.precio))).join('')}</div>` : ''; }).join('')}` || '<p class="nada">Nada con ese nombre.</p>';
  },
  marcaAgotado(id, t) {
    const a = this.D && this.D.agotados.find((x) => x.que === id), pone = (h, x) => async (e) => { const r = await seguro(() => Api.rpc('caja_agotado', { p_negocio: this.neg, p_que: id, p_hasta: h }), e.currentTarget); if (!r) return; if (this.D) this.D.agotados = r; this.marca = null; cerrarModal(); toast(x); this.agotado(); };
    const s = modal(`<div class="fk"><h3>${esc(t)}</h3><p class="info">${a ? 'Ahora mismo no se puede pedir en la app.' : 'En la app saldrá «Agotado» y no se podrá pedir.'}</p>${a ? '<button class="cta" id="aSi">Ya hay otra vez</button>' : '<button class="cta" id="aHoy">Se ha acabado por hoy</button><button class="cta azul" id="aSiempre">Se ha acabado hasta que yo lo ponga</button>'}<button class="cta dos" onclick="cerrarModal()">Cancelar</button></div>`);
    if (a) $('#aSi', s).onclick = pone('no', `${t}: ya se puede pedir`); else { $('#aHoy', s).onclick = pone('hoy', `${t}: agotado por hoy`); $('#aSiempre', s).onclick = pone('siempre', `${t}: agotado`); }
  },

  // ---- los toques ----
  toca(b) {
    const [q, a] = b.dataset.c.split(':'), k = this.uno(a); if (!this.audio && !this.mudo) this.suena(0);
    if (q === 'col') { this.col = a; this.hechos = false; return this.pinta(); } if (q === 'hechos') { this.hechos = !this.hechos; return this.pinta(); }
    if (q === 'ver') return k && this.ficha(k); if (q === 'cobra') return k && this.cobra(k); if (q === 'acepta') return k && this.acepta(k); if (q === 'mas') return k && this.acepta(k, true); if (q === 'no') return k && this.noPuede(k); if (q === 'imp') return k && this.papel(k);
    if (q === 'listo') return this.haz(a, 'listo', null, b).then((r) => { if (r) { cerrarModal(); this.hecho(`Pedido ${r.numero} listo. Ya lo sabe`, r.id); } }); if (q === 'da') return this.haz(a, 'entregar', null, b).then((r) => { if (r) { cerrarModal(); this.hecho(`Pedido ${r.numero} entregado`, r.id); } });
    if (q === 'atras') return this.haz(a, 'atras', null, b).then((r) => { if (r) { cerrarModal(); const e = $('#hecho'); if (e) e.className = ''; toast(`Pedido ${r.numero}: hecho`); } }); if (q === 'novino') return this.haz(a, 'no_viene', null, b).then((r) => { if (r) { cerrarModal(); toast('Apuntado: no ha venido'); } });
    if (q === 'ago') return this.marcaAgotado(a, b.dataset.t);
    if (q === 'pausa') return seguro(async () => { this.D.pedidos = await Api.rpc('caja_comandas_pausa', { p_negocio: this.neg, p_pausa: a === '1', p_minutos: null }); this.marca = null; this.pinta(); toast(a === '1' ? 'En pausa: en la app no se puede pedir' : 'Ya se puede pedir en la app'); }, b);
    if (q === 'min') return seguro(async () => { this.D.pedidos = await Api.rpc('caja_comandas_pausa', { p_negocio: this.neg, p_pausa: null, p_minutos: Math.max(5, this.D.pedidos.minutos + +a) }); this.marca = null; this.pinta(); }, b);
    if (q === 'son') { this.mudo = !this.mudo; pon('clubSuhail.mudo', this.mudo ? 'si' : 'no'); this.boton(); if (!this.mudo) this.suena(1); return toast(this.mudo ? 'Sonido apagado' : 'Sonido encendido'); }
    if (q === 'papel') { this.papelSolo = !this.papelSolo; pon('clubSuhail.papel', this.papelSolo ? 'si' : 'no'); this.boton(); return toast(this.papelSolo ? 'Cada pedido se imprime al ir a cocina' : 'Ya no se imprime solo'); }
  },
  boton() { const e = $('#bSon'); if (e) { e.innerHTML = this.mudo ? ICO.mudo : ICO.son; e.setAttribute('aria-label', this.mudo ? 'Encender el sonido' : 'Apagar el sonido'); e.classList.toggle('no', this.mudo); } const i = $('#bImp'); if (i) { i.innerHTML = ICO.imp; i.setAttribute('aria-pressed', this.papelSolo); i.setAttribute('aria-label', 'Imprimir solo al ir a cocina'); } },
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b) Comandas.toca(b); });
}
