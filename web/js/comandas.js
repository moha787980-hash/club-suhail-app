// Los pedidos de la app, en el mostrador: lo que falta por pagar, lo que está en cocina y lo que ya se puede dar.
// Cada toque se puede repetir: si se corta internet y se vuelve a pulsar, un pedido no se cobra ni cambia dos veces.
{
const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICO = {
  son: svg('<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z"/><path d="M15.500 9a4.200 4.200 0 0 1 0 6M18.200 6.500a7.800 7.800 0 0 1 0 11"/>'), mudo: svg('<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z"/><path d="m16 9.500 5 5M21 9.500l-5 5"/>'),
  cam: svg('<path d="M4 8V5.500A1.500 1.500 0 0 1 5.500 4H8M16 4h2.500A1.500 1.500 0 0 1 20 5.500V8M20 16v2.500a1.500 1.500 0 0 1-1.500 1.500H16M8 20H5.500A1.500 1.500 0 0 1 4 18.500V16"/><path d="M8 8h3v3H8zM13.500 8H16v2.500h-2.500zM8 13.500h2.500V16H8zM13.500 13.500H16V16h-2.500z"/>'),
  imp: svg('<path d="M7 8V3.500h10V8M7 17H4V10.500A2.500 2.500 0 0 1 6.500 8h11a2.500 2.500 0 0 1 2.500 2.500V17h-3"/><path d="M7 14h10v6.500H7z"/>'), tel: svg('<path d="M6 3.500h3.200l1.600 4.200-2 1.600a12 12 0 0 0 5.900 5.900l1.600-2 4.200 1.600V18a2.500 2.500 0 0 1-2.700 2.500A16.300 16.300 0 0 1 3.500 6.200 2.500 2.500 0 0 1 6 3.500z"/>'),
};
const HORA = (x) => new Date(x).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
const HACE = (x) => { const m = Math.max(0, Math.floor((Date.now() - new Date(x)) / 60000)); return m < 1 ? 'ahora mismo' : m < 60 ? `hace ${m} min` : `hace ${Math.floor(m / 60)} h`; };
const VIVOS = ['recibido', 'preparando', 'listo'], ACABADOS = { entregado: 'Entregado', cancelado: 'Cancelado', no_recogido: 'No vino' };
const PEDIDO_SUYO = 'Nos has pedido quitarlo', MOTIVOS = [['No queda algo de lo que has pedido'], ['Estamos cerrando'], ['Ahora mismo tenemos demasiados pedidos'], [PEDIDO_SUYO, 'Lo ha pedido el cliente']]; // lo que lee el cliente y, si es distinto, lo que se lee aquí
const AQUI = { [PEDIDO_SUYO]: 'Lo ha pedido el cliente', 'Lo has cancelado tú': 'Lo ha cancelado el cliente', 'No viniste a por él': 'No vino a por él' };
const LLANO = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const QUIEN = (k) => esc(k.nombre || 'Sin nombre'); // quien borra su cuenta con el pedido en cocina
// Solo se vuelve a dibujar lo que ha cambiado: si no, el botón que se está tocando desaparece debajo del dedo y no hace nada
const escribe = (e, h) => { if (e._h !== h) { e._h = h; e.innerHTML = h; } };
const delante = () => { const e = $('#mod.on .sheet>*'); return e && (e.dataset.k || e); }; // qué ventana hay abierta: la de qué pedido, o cuál
const lee = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, pon = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };

const Comandas = window.Comandas = {
  neg: '', D: null, marca: null, entera: 0, va: 0, col: 'recibido', busca: '', tocados: new Set(), llaman: new Set(), dudas: new Map(), agot: null, vista: null, haciendo: 0, malo: null, latido: null, puede: () => true, al: () => {}, echa: () => {}, puntos: true, kiosco: false, hechos: false,
  mudo: lee('clubSuhail.mudo') === 'si', papelSolo: lee('clubSuhail.papel') === 'si',
  get modo() { return this.D ? this.D.pedidos.modo : 'no'; },
  cols() { return this.modo === 'antes' ? [['recibido', 'Nuevos', 'Nuevos'], ['preparando', 'En cocina', 'Cocina'], ['listo', 'Para recoger', 'Listos']] : [['recibido', 'Por pagar', 'Cobrar'], ['preparando', 'En cocina', 'Cocina'], ['listo', 'Para entregar', 'Entregar']]; }, // el nombre corto, para el móvil

  // ---- traer y vigilar ----
  // como: { mira: si ve los pedidos, puede, puntos, kiosco: si se pide y se paga allí, al: cuando cambia algo, echa: cuando la sesión o el permiso ya no valen }
  async abre(neg, como) { this.cierra(); Object.assign(this, { busca: '', hechos: false }, como, { neg }); if (!this.mira) return; $('#pdCols').innerHTML = '<p class="nada">Cargando los pedidos…</p>'; $('#pdCols')._t = null; this.altavoz(); await this.trae(); this.late(); },
  cierra() { Object.assign(this, { neg: '', mira: false, D: null, marca: null, agot: null, malo: null, yendo: null, vista: null }); this.llaman.clear(); this.dudas.clear(); clearTimeout(this.tm); this.tm = null; document.title = 'Caja · Suhail'; },
  // el reloj va aparte (en un «worker») para que el navegador no lo duerma si hay otra ventana delante, como la caja de siempre
  late() {
    if (this.latido) return; const t = () => { if (!this.mira) return; this.trae().catch((e) => this.echa(e)); if (this.llaman.size) this.suena(); this.horas(); };
    try { this.latido = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),4000)'], { type: 'text/javascript' }))); this.latido.onmessage = t; this.latido.onerror = () => { this.latido = setInterval(t, 4000); }; } catch (e) { this.latido = setInterval(t, 4000); }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { t(); this.altavoz(); this.despierta(); } }); addEventListener('online', t);
  },
  async trae() {
    if (this.yendo || this.tm) return; const yo = this.yendo = {}, va = this.va;
    try {
      const d = await Api.rpc('caja_comandas', { p_negocio: this.neg, p_marca: Date.now() - this.entera < 60000 ? this.marca : null }); // una vez por minuto se trae todo: la hora de abrir no cambia la marca
      if (yo !== this.yendo) return; if (this.malo) { this.malo = null; this.franja(); } if (va !== this.va) return; // mientras venía se ha tocado algo aquí: esto ya es viejo
      if (!d.igual) { this.marca = d.marca; this.entera = Date.now(); this.llega(d); }
    } catch (e) { if (yo !== this.yendo) return; if (!e.red) throw e; if (!this.malo) { this.malo = Date.now(); this.franja(); } } finally { if (yo === this.yendo) this.yendo = null; }
  },
  llega(d) {
    const era = this.D && new Set(this.D.vivas.map((k) => k.id)), nuevos = era ? d.vivas.filter((k) => k.estado === 'recibido' && !era.has(k.id)) : []; this.D = d; this.agot = d.agotados;
    if (nuevos.length) { this.suena(nuevos.some((k) => k.antes) ? 2 : 1); this.dice(nuevos.map((k) => `Pedido nuevo, el ${k.numero}`).join('. ')); }
    this.quienes(); this.pinta(); if (!$('#ago').hidden) this.pintaAgotado();
    this.dudas.forEach((x, id) => { const k = this.uno(id); if (k && x.ya(k)) { x.acaba(k); const e = $('#toast.mal'); if (e) e.className = ''; } else if (!k || Date.now() - x.t > 30000) this.dudas.delete(id); }); // pasado un rato, lo que no está es que no llegó
    this.alDia(); this.al();
  },
  // Con dos pantallas, la ficha abierta en una puede quedarse vieja: se pone al día o se cierra, y así nadie cobra dos veces
  // «fija» es lo que se contesta si con ella delante se pasa la tarjeta de un cliente: la caja no lo pone por detrás
  mirando(k, como) {
    const era = this.firma(k, como), t = VIVOS.includes(k.estado) && !k.cobrado && this.puntos ? 'Los puntos de este pedido se suman solos: no hace falta la tarjeta' : como === 'ficha' ? '' : 'Cierra antes esta ventana'; this.vista = { id: k.id, como, era };
    return `data-k="${k.id}" data-v="${era}"${t ? ` data-fija="${t}"` : ''}`;
  },
  firma: (k, como) => [k.estado, !!k.cobrado, k.total, ...(como === 'ficha' ? [k.lista_para, !!k.aqui] : como === 'no' ? [k.devuelto || 0] : [])].join(),
  alDia() {
    const v = this.vista; if (!v || this.haciendo) return; if (!$(`#mod.on [data-k="${v.id}"]`)) { this.vista = null; return; } const k = this.uno(v.id); if (k && this.firma(k, v.como) === v.era) return;
    if (k && v.como === 'ficha') return this.ficha(k); cerrarModal();
    toast(k && k.estado === 'cancelado' ? `El pedido ${k.numero} está cancelado` : k && k.cobrado && v.era.includes('false') ? `El pedido ${k.numero} ya está cobrado` : 'Ese pedido ha cambiado en otra pantalla. Míralo otra vez.', true);
  },
  // los que piden atención: uno nuevo que hay que aceptar, o alguien que ya está en la tienda para pagar
  quienes() { this.llaman = new Set(this.D.vivas.filter((k) => k.estado === 'recibido' && (k.antes || (k.aqui && !this.tocados.has(k.id)))).map((k) => k.id)); document.title = (this.llaman.size ? `(${this.llaman.size}) ` : '') + 'Caja · Suhail'; },
  // lo que contesta la base se ve al momento, sin esperar a la siguiente vuelta
  cambia(k) { const D = this.D; if (!D) return; this.va++; D.vivas = D.vivas.filter((x) => x.id !== k.id); D.hechas = D.hechas.filter((x) => x.id !== k.id); if (VIVOS.includes(k.estado)) { D.vivas.push(k); D.vivas.sort((a, b) => a.id - b.id); } else D.hechas.unshift(k); this.marca = null; this.quienes(); this.pinta(); this.al(); },
  // Lo que se toca en un pedido. «fin» es lo que viene cuando la base ya lo tiene: cerrar la ficha, avisar al cliente, la barra de «Deshacer».
  // Si se pierde la respuesta no se sabe si lo tiene. Se repite solo una vez y, si sigue sin internet, queda en duda: al volver a ver el pedido (llega) se termina lo que faltaba. Si no, el papel de cocina no salía nunca y al cliente no se le avisaba
  async haz(id, accion, mas, b, fin) {
    id = +id; const era = this.uno(id), atras = accion === 'atras', duda = this.dudas.get(id), manda = () => Api.rpc('caja_comanda', { p_id: id, p_accion: accion, ...(mas || {}) }), mira = () => Api.rpc('caja_comanda_ver', { p_negocio: this.neg, p_codigo: era.codigo });
    const va = atras ? { entregado: 'listo', listo: 'preparando', preparando: 'recibido' }[era && era.estado] : { aceptar: 'preparando', listo: 'listo', entregar: 'entregado', cancelar: 'cancelado', no_viene: 'no_recogido' }[accion];
    const ya = (k) => accion === 'cobrar' ? !!k.cobrado : accion === 'minutos' ? k.lista_para !== era.lista_para : k.estado === va;
    const acaba = (k) => { this.dudas.delete(id); if (this.papelSolo && !k.aviso && era && era.estado === 'recibido' && k.estado === 'preparando') this.papel(k); fin(k); };
    this.haciendo++;
    const r = await seguro(async () => {
      if (atras && duda) { const k = await mira(); if (k && k.estado !== era.estado) { this.cambia(k); if (duda.ya(k)) duda.acaba(k); return null; } } // repetirlo no hace daño, menos «atrás», que bajaría dos pasos: en la duda se mira primero
      const t = Date.now(); try { return await manda(); } catch (e) {
        if (!e.red || !era) throw e; this.dudas.set(id, { ya, acaba, t }); if (Date.now() - t > 4000) throw e;
        await new Promise((ok) => setTimeout(ok, 600)); const k = await (atras ? mira() : manda()); if (k && (!atras || ya(k))) return k; throw e;
      }
    }, b);
    this.haciendo--; if (r) { this.cambia(r); acaba(r); } else { this.marca = null; this.trae().catch((e) => this.echa(e)); } // si dice que no es que lo ha tocado otra pantalla: se trae como está
  },
  // Cierra la ficha de ese pedido. Si mientras contestaba la base se ha abierto la de otro, esa se queda
  quita(id) { if ($(`#mod.on [data-k="${id}"]`)) cerrarModal(); },
  // El aviso al móvil del cliente. Si falla no pasa nada: su app también lo mira sola
  avisa(k) { Api.req('POST', '/functions/v1/enviar-push', { comanda: k.id }).catch(() => {}); },
  uno(id) { return this.D && [...this.D.vivas, ...this.D.hechas].find((k) => k.id === +id); },

  // ---- sonido y pantalla encendida ----
  // El navegador no deja sonar hasta que alguien toca la página una vez, y el iPhone lo vuelve a cortar cuando se bloquea. Mientras esté así, se dice arriba
  altavoz() {
    if (this.mudo || !this.mira) return; try {
      if (!this.audio) { this.audio = new (window.AudioContext || window.webkitAudioContext)(); this.audio.onstatechange = () => this.franja(); }
      if (this.audio.state !== 'running') this.audio.resume().catch(() => {}); } catch (e) {} this.franja();
  },
  suena(n = 2) {
    const a = this.audio; if (this.mudo) return; if (navigator.vibrate) try { navigator.vibrate([120, 60, 120]); } catch (e) {}
    if (!a || a.state !== 'running') return this.franja(); // lo que se apunta con el sonido cortado suena luego todo junto
    for (let i = 0; i < n; i++) [[988, 0], [1319, 0.16]].forEach(([f, d]) => { const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + i * 0.55 + d; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42); o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.45); });
  },
  async despierta() { try { if (!this.luz && !document.hidden) { this.luz = await navigator.wakeLock.request('screen'); this.luz.addEventListener('release', () => { this.luz = null; }); } } catch (e) {} },
  dice(t) { const e = $('#pdVoz'); if (e) e.textContent = t; },

  // ---- el tablero ----
  opciones(l) { return (l.op || []).map((o) => { const t = `${o.n > 1 ? o.n + ' ' : ''}${esc(o.t)}`; return o.g === 'sin' ? `<em>${t}</em>` : o.s ? `<strong>${t}</strong>` : t; }).join(', '); },
  lineas(k) { return `<ul class="cm-l">${k.lineas.map((l) => `<li><b>${l.n}</b><div><span>${esc(l.t)}</span>${l.op && l.op.length ? `<small>${this.opciones(l)}</small>` : ''}</div></li>`).join('')}</ul>`; },
  cuando(k) {
    const p = k.pasos || {}, d = (x, t) => `<span data-hace="${x}" data-t="${t}"></span>`, para = (x) => `<span data-para="${x}">Para las ${HORA(x)}</span>`; // el «hace 3 min» lo pone horas()
    if (k.estado === 'recibido') return k.antes && k.para ? para(k.para) : !k.antes && k.aqui ? '<mark>Ya está aquí</mark>' : d(k.creado, 'Lo pidió');
    if (k.estado === 'preparando') return k.lista_para ? para(k.lista_para) : d(k.cobrado || p.preparando || k.creado, 'En cocina');
    if (k.estado === 'listo') return d(p.listo || k.cambio || k.creado, 'Listo'); return `${ACABADOS[k.estado]}${p[k.estado] ? ' a las ' + HORA(p[k.estado]) : ''}`;
  },
  botones(k, ficha) {
    const b = (a, t, c) => `<button class="${c || 'cta'}" data-c="${a}:${k.id}">${t}</button>`;
    if (k.estado === 'recibido') return k.antes ? b('acepta', 'Aceptar') + (ficha ? '' : b('no', 'No podemos', 'cta dos')) : b('cobra', `Cobrar ${eur(k.total)}`);
    if (k.estado === 'preparando') return b('listo', 'Está listo', 'cta azul'); if (k.estado === 'listo') return k.cobrado ? b('da', 'Entregado', 'cta azul') : b('cobra', `Cobrar ${eur(k.total)}`); return '';
  },
  carta(k) {
    return `<article class="cm ${k.estado}${this.llaman.has(k.id) ? ' llama' : ''}"><button class="cm-h" data-c="ver:${k.id}" aria-label="Ver el pedido ${k.numero}"><b>${k.numero}</b><span><strong>${QUIEN(k)}</strong><small>${this.cuando(k)}</small></span>${k.cobrado && this.modo === 'antes' ? '<i class="si">Pagado</i>' : ''}</button>
      ${this.lineas(k)}${k.nota ? `<p class="cm-n">${esc(k.nota)}</p>` : ''}<footer>${this.botones(k)}</footer></article>`;
  },
  // Con una, dos o tres cifras se busca el número del pedido; con más, el teléfono; con letras, el nombre o el código
  coincide(k) {
    const q = LLANO(this.busca).trim(), n = q.replace(/\s/g, ''), t = (k.telefono || '').replace(/\D/g, ''); if (!q) return true;
    return /^\d+$/.test(n) ? (n.length < 4 && String(k.numero) === n) || (n.length > 2 && t.endsWith(n)) || (n.length > 5 && t.includes(n)) : LLANO(k.nombre).includes(q) || k.codigo.toLowerCase().startsWith(n);
  },
  pinta() {
    const e = $('#pdCols'); if (!e || !this.D || $('#ped').hidden) return; const D = this.D, b = this.busca.trim(), ve = (l) => l.filter((k) => this.coincide(k)), hc = ve(D.hechas), C = this.cols().map(([q, t, c]) => ({ q, t, c, n: D.vivas.filter((k) => k.estado === q).length, l: ve(D.vivas.filter((k) => k.estado === q)) }));
    escribe($('#pdE'), this.estado()); escribe($('#pdQ'), C.map((c) => `<button role="tab" aria-selected="${!this.hechos && c.q === this.col}" data-c="col:${c.q}">${c.c}${c.n ? ` <b>${c.n}</b>` : ''}</button>`).join('') + `<button role="tab" class="hch" aria-selected="${this.hechos}" data-c="hechos:1">Hechos</button>`);
    const vacio = { recibido: this.modo === 'antes' ? 'Aquí entran los pedidos nuevos.' : 'Aquí entran los pedidos. Se cobran cuando el cliente llega.', preparando: 'Nada en cocina.', listo: 'Nada por entregar.' };
    const hechos = (t) => `<section class="col entera"><h2>${t}</h2><div class="cm-t">${hc.map((k) => `<button class="hc" data-c="ver:${k.id}"><b>${k.numero}</b><span><strong>${QUIEN(k)}</strong><small>${this.cuando(k)}</small></span><i>${eur(k.total)}</i></button>`).join('') || `<p class="nada">${b ? 'Ningún pedido con eso.' : 'Todavía no hay ninguno.'}</p>`}</div></section>`, nada = b && !hc.length && !C.some((c) => c.l.length), solo = this.hechos || nada;
    const orden = (q) => (x, y) => (q === 'recibido' ? !!y.aqui - !!x.aqui : 0) || (x.lista_para && y.lista_para ? new Date(x.lista_para) - new Date(y.lista_para) : x.id - y.id);
    const T = solo ? [hechos(nada ? 'Buscar' : 'Hechos en las últimas horas')] : C.map((c) => `<section class="col${c.q === this.col ? ' on' : ''}${c.l.length ? '' : ' vacia'}"><h2>${c.t}<b>${c.l.length || ''}</b></h2>${c.l.sort(orden(c.q)).map((k) => this.carta(k)).join('') || `<p class="nada">${b ? 'Ninguno con eso.' : vacio[c.q]}</p>`}</section>`); if (b && hc.length && !solo) T.push(hechos('Hechos'));
    if (!e._t || e._t.length !== T.length) e.innerHTML = T.join(''); else T.forEach((t, i) => { if (t !== e._t[i]) e.children[i].outerHTML = t; });
    e._t = T; e.classList.toggle('uno', solo); e.classList.toggle('busca', !!b); this.horas(); this.franja();
  },
  horas() { $$('[data-hace]').forEach((e) => { const t = `${e.dataset.t} ${HACE(e.dataset.hace)}`; if (e.textContent !== t) e.textContent = t; }); $$('[data-para]').forEach((e) => e.classList.toggle('tarde', new Date(e.dataset.para) < Date.now())); },
  estado() {
    const p = this.D.pedidos, pu = this.puede('pausa'), ce = p.modo === 'antes' && p.abierto === false;
    return `<div class="pdE${p.pausa || ce ? ' para' : ''}"><i></i><p><b>${p.pausa ? 'Pedidos en pausa' : ce ? 'Cerrado a esta hora' : 'Recibiendo pedidos'}</b><small>${p.pausa ? 'En la app no se puede pedir' : ce ? 'En la app se puede pedir para más tarde' : p.modo === 'antes' ? 'Se preparan al aceptarlos' : 'Se preparan cuando el cliente llega y paga'}</small></p>
      ${pu ? `<div class="paso"><small>Tardamos</small><button data-c="min:-5" aria-label="Cinco minutos menos">−</button><b>${p.minutos} min</b><button data-c="min:5" aria-label="Cinco minutos más">+</button></div><button class="boton${p.pausa ? ' ok' : ''}" data-c="pausa:${p.pausa ? 0 : 1}">${p.pausa ? 'Volver a recibir' : 'Pausar'}</button>` : ''}</div>`;
  },
  franja() {
    const e = $('#pdMal'), s = $('#pdSon'); if (!e) return; e.hidden = !this.malo; if (this.malo) e.textContent = `Sin internet desde las ${HORA(this.malo)}. No entran pedidos nuevos hasta que vuelva.`;
    s.hidden = this.mudo || !this.mira || !!(this.audio && this.audio.state === 'running');
  },

  // ---- un pedido entero ----
  ficha(k) {
    this.tocados.add(k.id); const de = this.mirando(k, 'ficha'); this.quienes(); this.pinta(); const viva = VIVOS.includes(k.estado), t = (k.telefono || '').replace(/\D/g, '');
    const atras = (k.estado === 'listo' ? 'Aún no está listo' : k.estado === 'entregado' && Date.now() - new Date((k.pasos || {}).entregado || 0) < 1800000 ? 'No se ha entregado' : k.estado === 'preparando' && !k.cobrado ? 'Quitar de cocina' : '');
    modal(`<div class="fk" ${de}><header><b>${k.numero}</b><div><h3>${QUIEN(k)}</h3><p>${this.cuando(k)}</p></div><i class="${k.cobrado ? 'si' : ''}">${k.cobrado ? 'Pagado' : viva ? 'Por pagar' : ''}</i></header>
      ${this.lineas(k)}${k.nota ? `<p class="cm-n">${esc(k.nota)}</p>` : ''}<div class="fk-t">${k.descuento ? `<p><span>${esc(k.vale || 'Descuento')}</span><b>−${eur(k.descuento)}</b></p>` : ''}<p class="g"><span>Total</span><b>${eur(k.total)}</b></p></div>
      ${k.motivo ? `<p class="info">${esc(AQUI[k.motivo] || k.motivo)}</p>` : ''}${k.plantones && viva ? `<p class="cm-n">Ojo: ${k.plantones === 1 ? 'una vez no vino' : `${k.plantones} veces no vino`} a recoger.</p>` : ''}
      ${viva ? this.botones(k, true) : ''}<div class="fk-b">${k.estado === 'preparando' ? `<button class="boton" data-c="mas:${k.id}">Cambiar la hora</button>${k.cobrado ? '' : `<button class="boton" data-c="cobra:${k.id}">Cobrar ahora</button>`}` : ''}${atras ? `<button class="boton" data-c="atras:${k.id}">${atras}</button>` : ''}<button class="boton" data-c="imp:${k.id}">${ICO.imp}Imprimir</button>${t ? `<a class="boton" href="tel:+34${t}">${ICO.tel}${t.replace(/(\d{3})(?=\d)/g, '$1 ')}</a>` : ''}
      ${k.estado === 'listo' && k.antes && !k.cobrado ? `<button class="boton mal" data-c="novino:${k.id}">No ha venido</button>` : ''}${viva ? `<button class="boton mal" data-c="no:${k.id}">Cancelar el pedido</button>` : ''}</div>
      <p class="info">Código ${esc(k.codigo)} · ${fechaHora(k.creado)}${k.veces ? ` · ha pedido ${k.veces} ${k.veces === 1 ? 'vez' : 'veces'}` : ' · es su primer pedido'}</p><button class="cta dos" onclick="cerrarModal()">Cerrar</button></div>`); this.horas();
  },
  // Vale el último código que se lee. Y si mientras contesta se ha abierto la ventana de otro pedido, no se pone encima: el dedo iba a cobrar ese
  async busca1(cod) {
    const n = this.leo = (this.leo || 0) + 1, v = delante(), k = await Api.rpc('caja_comanda_ver', { p_negocio: this.neg, p_codigo: cod }); if (n !== this.leo) return; if (!k) return toast('No encontramos ese pedido. Mira bien el código.', true);
    this.cambia(k); if (delante() && delante() !== v) return toast(`Cierra esta ventana y lee otra vez el código del pedido ${k.numero}`, true); this.ficha(k); if (k.estado === 'recibido' && !k.antes) this.cobra(k);
  },
  cobra(k, aviso) {
    this.tocados.add(k.id); const de = this.mirando(k, 'cobra'), da = k.estado === 'listo'; this.quienes(); this.pinta();
    const s = modal(`<div class="fk co" ${de}><p class="info">Pedido ${k.numero}, ${QUIEN(k)}</p><p class="co-t">${eur(k.total)}</p>${aviso ? `<p class="cm-n">${esc(aviso)}</p>` : ''}${k.descuento ? `<p class="info">Ya lleva quitado ${esc(k.vale || 'su descuento')}: −${eur(k.descuento)}</p>` : ''}${this.lineas(k)}<p class="info">Cóbralo en tu caja, como siempre.</p><button class="cta" id="coS">${da ? 'Cobrado y entregado' : k.estado === 'preparando' ? 'Cobrado' : 'Cobrado, a cocina'}</button><button class="cta dos" onclick="cerrarModal()">Todavía no</button></div>`);
    $('#coS', s).onclick = (e) => { this.haz(k.id, da ? 'entregar' : 'cobrar', null, e.currentTarget, (r) => { if (r.aviso) return delante() && delante() !== String(r.id) ? toast(`El pedido ${r.numero} está sin cobrar. ${r.aviso}`, true) : this.cobra(r, r.aviso); this.quita(r.id); this.hecho(`Pedido ${k.numero} cobrado${da ? ' y entregado' : k.estado === 'recibido' ? '. A cocina' : ''}`); }); };
  },
  acepta(k, cambia) {
    const de = this.mirando(k, 'acepta'), suyo = this.D.pedidos.minutos, M = [...new Set([5, 10, 15, 20, 30, 45, suyo])].sort((a, b) => a - b);
    const s = modal(`<div class="fk" ${de}><h3>${cambia ? `Pedido ${k.numero}: ¿cuánto le falta?` : `Pedido ${k.numero}: ¿en cuánto está?`}</h3><p class="info">${k.para && !cambia ? `Lo quiere a las ${HORA(k.para)}.` : 'Se lo decimos al cliente en la app.'}</p>${k.para && !cambia ? `<button class="cta" data-m="">Para las ${HORA(k.para)}</button>` : ''}<div class="mins">${M.map((m) => `<button data-m="${m}"${m === suyo && !k.para && !cambia ? ' class="si"' : ''}><b>${m}</b> min</button>`).join('')}</div><button class="cta dos" onclick="cerrarModal()">Volver</button></div>`);
    $$('[data-m]', s).forEach((b) => { b.onclick = () => { this.haz(k.id, cambia ? 'minutos' : 'aceptar', b.dataset.m ? { p_minutos: +b.dataset.m } : null, b, (r) => { if (!cambia) this.avisa(r); this.quita(r.id); this.hecho(`Pedido ${k.numero} para las ${HORA(r.lista_para)}`); }); }; });
  },
  noPuede(k) {
    const debe = k.total - (k.devuelto || 0); // lo que ya se le devolvió en Tarjetas no se le da otra vez
    const s = modal(`<div class="fk" ${this.mirando(k, 'no')}><h3>Cancelar el pedido ${k.numero}</h3><p class="info">${k.cobrado ? !k.total ? 'No pagó nada: no hay que devolverle dinero. Su premio o su cupón le vuelve solo.' : `${debe ? `Devuélvele ${eur(debe)}.` : 'Ya se le ha devuelto todo.'}${this.puntos ? ' Los puntos se quitan solos.' : ''}` : 'El cliente lo verá en su app con el motivo que elijas.'}</p><div class="mot">${MOTIVOS.map(([m, t], i) => `<label><input type="radio" name="mot" value="${esc(m)}"${i ? '' : ' checked'}><span>${esc(t || m)}</span></label>`).join('')}</div><button class="cta" id="noS">Cancelar el pedido</button><button class="cta dos" onclick="cerrarModal()">Volver</button></div>`);
    $('#noS', s).onclick = async (e) => {
      const b = e.currentTarget, m = $('[name=mot]:checked', s).value; // antes de decirle cuánto devolver se mira otra vez: puede que en la otra pantalla ya se haya devuelto una parte
      if (k.cobrado) { const x = await seguro(() => Api.rpc('caja_comanda_ver', { p_negocio: this.neg, p_codigo: k.codigo }), b); if (!x || !b.isConnected) return; if (this.firma(x, 'no') !== this.firma(k, 'no')) { this.cambia(x); return this.alDia(); } }
      this.haz(k.id, 'cancelar', { p_motivo: m }, b, (r) => {
        if (r.motivo === m && m !== PEDIDO_SUYO) this.avisa(r); this.quita(r.id); // si lo había quitado él, no se le avisa
        if (r.cobrado && !k.cobrado && r.total) modal(`<div class="fk" data-fija="Cierra antes esta ventana"><h3>Devuélvele ${eur(r.total)}</h3><p class="info">El pedido ${k.numero} está cancelado, pero se acababa de cobrar en otra pantalla.${this.puntos ? ' Los puntos se quitan solos.' : ''}</p><button class="cta" onclick="cerrarModal()">Hecho</button></div>`);
        else toast(`Pedido ${k.numero} cancelado${r.cobrado && debe ? `. Devuélvele ${eur(debe)}` : ''}`);
      });
    };
  },
  noVino(k) {
    const s = modal(`<div class="fk" ${this.mirando(k, 'no')}><h3>¿No ha venido a por el pedido ${k.numero}?</h3><p class="info">Queda apuntado. A quien deja dos sin recoger, la próxima vez se le prepara cuando llega y paga.</p><button class="cta" id="nvS">No ha venido</button><button class="cta dos" onclick="cerrarModal()">Volver</button></div>`);
    $('#nvS', s).onclick = (e) => { this.haz(k.id, 'no_viene', null, e.currentTarget, (r) => { this.quita(r.id); toast(`Pedido ${k.numero}: no ha venido`); }); };
  },
  // lo que se acaba de hacer, con su «Deshacer» a mano
  hecho(t, id) { let e = $('#hecho'); if (!e) { e = document.createElement('div'); e.id = 'hecho'; e.setAttribute('role', 'status'); document.body.append(e); e.onclick = (x) => { if (!x.target.closest('button')) e.className = ''; }; } e.innerHTML = `<span>${esc(t)}</span>${id ? `<button data-c="atras:${id}">Deshacer</button>` : ''}`; e.className = 'on'; clearTimeout(e._t); e._t = setTimeout(() => { e.className = ''; }, 7000); },
  papel(k) {
    let e = $('#papel'); if (!e) { e = document.createElement('div'); e.id = 'papel'; document.body.append(e); }
    e.innerHTML = `<h1>${k.numero}</h1><p class="c">${QUIEN(k)}</p><p class="c">${fechaHora(k.creado)}${k.lista_para && k.antes ? ` · para las ${HORA(k.lista_para)}` : ''}</p><hr>${k.lineas.map((l) => `<p class="l">${l.n} x ${esc(l.t)}</p>${(l.op || []).map((o) => `<p class="o${o.g === 'sin' ? ' s' : ''}">${o.n > 1 ? o.n + ' x ' : ''}${esc(o.t)}</p>`).join('')}`).join('')}${k.nota ? `<p class="n">${esc(k.nota)}</p>` : ''}<hr><p class="t"><span>${k.cobrado ? 'PAGADO' : 'POR PAGAR'}</span><span>${eur(k.total)}</span></p><p class="c">Kebab Suhail · ${esc(k.codigo)}</p>`; window.print();
  },

  // ---- lo que se ha acabado ----
  async agotado() {
    if (Carta.club !== this.neg) Carta.abre(this.neg); this.pintaAgotado();
    try { await Carta.trae(); } catch (e) { if (Carta.D) throw e; return escribe($('#agL'), `<div class="nada"><p>${esc(e.message)}</p><button class="boton" data-c="carta:1">Probar otra vez</button></div>`); } this.pintaAgotado();
  },
  // qué falta y hasta cuándo. Quien no lleva los pedidos lo sabe por la carta, que no dice hasta cuándo
  get faltan() { return new Map((this.agot || ((Carta.D || {}).agotados || []).map((que) => ({ que }))).map((a) => [a.que, a])); },
  pintaAgotado() {
    const e = $('#agL'), D = Carta.D; if (!D) return escribe(e, '<p class="nada">Cargando la carta…</p>');
    const cosas = new Map(), pon = (id, t, f) => { const c = cosas.get(id); if (!c) cosas.set(id, { t, f }); else { c.t = c.t || t; c.f = c.f || f; } };
    D.productos.forEach((p) => { (p.usa || []).forEach((u) => pon(u, '', '')); });
    const grupos = [...Object.values(D.grupos), ...D.productos.flatMap((p) => (p.opciones || []).filter((g) => g && g.opciones))]; grupos.filter((g) => g.tipo !== 'quita').forEach((g) => g.opciones.forEach((o) => { if (o.foto && o.id !== 'mixto') pon(o.id, o.nombre, o.foto); })); // lo que no tiene foto no es una cosa: «Así está bien», un tamaño…
    cosas.forEach((c, id) => { if (!c.t) c.t = id[0].toUpperCase() + id.slice(1); if (!c.f) c.f = (D.productos.filter((p) => p.ref.includes(id) && !/^(menu|pack)/.test(p.ref)).sort((a, b) => a.ref.length - b.ref.length)[0] || D.productos.find((p) => (p.usa || []).includes(id)) || {}).foto; });
    const q = LLANO($('#agQ').value).trim(), va = (t) => !q || LLANO(t).includes(q), fuera = this.faltan;
    const fila = (id, t, f, s, por) => { const a = fuera.get(id), no = a || por; return `<button class="ag${no ? ' no' : ''}" data-c="ago:${esc(por && !a ? por : id)}" data-t="${esc(por && !a ? cosas.get(por).t : t)}"><img src="${esc(Carta.mini(f || ''))}" alt="" loading="lazy" width="56" height="50"><span><strong>${esc(t)}</strong><small>${a ? (a.hasta === undefined ? 'Agotado' : a.hasta ? 'Agotado por hoy' : 'Agotado hasta que lo pongas') : por ? `No queda ${esc(cosas.get(por).t.toLowerCase())}` : s || ''}</small></span><i>${no ? 'No queda' : 'Hay'}</i></button>`; };
    const ing = [...cosas].filter(([, c]) => va(c.t)).map(([id, c]) => fila(id, c.t, c.f)).join('');
    const h = `${ing ? `<h2>Ingredientes, panes, bebidas y salsas</h2><p class="info">Si se acaba el pollo, se quitan solos todos los platos con pollo.</p><div class="ags">${ing}</div>` : ''}${Carta.familias().map((s) => { const l = Carta.de(s.ref).filter((p) => va(p.nombre)); return l.length ? `<h2>${esc(s.nombre)}</h2><div class="ags">${l.map((p) => fila(p.ref, p.nombre, p.foto, p.precio == null ? '' : eur(p.precio), (p.usa || []).find((u) => fuera.has(u)))).join('')}</div>` : ''; }).join('')}` || '<p class="nada">Nada con ese nombre.</p>';
    escribe(e, h);
  },
  marcaAgotado(id, t) {
    const a = this.faltan.has(id), pone = (h, x) => async (e) => { const r = await seguro(() => Api.rpc('caja_agotado', { p_negocio: this.neg, p_que: id, p_hasta: h }), e.currentTarget); if (!r) return; this.agot = r; if (this.D) this.D.agotados = r; this.va++; this.marca = null; cerrarModal(); toast(x); this.pintaAgotado(); };
    const s = modal(`<div class="fk"><h3>${esc(t)}</h3><p class="info">${this.kiosco ? (a ? 'En la app sale agotado. Si ya hay, ponlo también en el kiosco.' : 'En la app saldrá agotado. En el kiosco hay que marcarlo aparte.') : a ? 'Ahora mismo no se puede pedir en la app.' : 'En la app saldrá «Agotado» y no se podrá pedir.'}</p>${a ? '<button class="cta" id="aSi">Ya hay otra vez</button>' : '<button class="cta" id="aHoy">Se ha acabado por hoy</button><button class="cta azul" id="aSiempre">Se ha acabado hasta que yo lo ponga</button>'}<button class="cta dos" onclick="cerrarModal()">Cancelar</button></div>`);
    if (a) $('#aSi', s).onclick = pone('no', `${t}: ${this.kiosco ? 'ya no sale agotado' : 'ya se puede pedir'}`); else { $('#aHoy', s).onclick = pone('hoy', `${t}: agotado por hoy`); $('#aSiempre', s).onclick = pone('siempre', `${t}: agotado`); }
  },

  // ---- los toques ----
  toca(b) {
    const [q, a] = b.dataset.c.split(':'), k = this.uno(a);
    if (q === 'col') { this.col = a; this.hechos = false; return this.pinta(); } if (q === 'hechos') { this.hechos = !this.hechos; return this.pinta(); } if (q === 'carta') return seguro(() => this.agotado(), b);
    const abre = { ver: 'ficha', cobra: 'cobra', acepta: 'acepta', no: 'noPuede', novino: 'noVino', imp: 'papel' }[q]; if (abre) return k && this[abre](k); if (q === 'mas') return k && this.acepta(k, true);
    if (q === 'listo') return this.haz(a, 'listo', null, b, (r) => { this.avisa(r); this.quita(r.id); this.hecho(`Pedido ${r.numero} listo. Ya lo sabe`, r.id); }); if (q === 'da') return this.haz(a, 'entregar', null, b, (r) => { this.quita(r.id); this.hecho(`Pedido ${r.numero} entregado`, r.id); });
    if (q === 'atras') return this.haz(a, 'atras', null, b, (r) => { this.quita(r.id); const e = $('#hecho'); if (e) e.className = ''; toast(`Pedido ${r.numero}: vuelve a «${(this.cols().find(([x]) => x === r.estado) || [])[1]}»`); });
    if (q === 'ago') return this.marcaAgotado(a, b.dataset.t);
    if (q === 'pausa') return seguro(async () => { const m = this.tm ? this.D.pedidos.minutos : null; clearTimeout(this.tm); this.tm = null; this.D.pedidos = await Api.rpc('caja_comandas_pausa', { p_negocio: this.neg, p_pausa: a === '1', p_minutos: m }); this.va++; this.marca = null; this.pinta(); toast(a === '1' ? 'En pausa: en la app no se puede pedir' : 'Ya se puede pedir en la app'); }, b);
    if (q === 'min') { // se ve al momento y se guarda al dejar de tocar, que suelen ser varios toques seguidos
      const p = this.D.pedidos, neg = this.neg; p.minutos = Math.min(180, Math.max(5, (Math.round(p.minutos / 5) + Math.sign(a)) * 5)); this.va++; this.pinta(); clearTimeout(this.tm);
      this.tm = setTimeout(async () => { const r = await seguro(() => Api.rpc('caja_comandas_pausa', { p_negocio: neg, p_pausa: null, p_minutos: p.minutos })); this.tm = null; this.marca = null; if (r && this.D && this.neg === neg) { this.D.pedidos = r; this.pinta(); } }, 700); return;
    }
    if (q === 'son') { this.mudo = !this.mudo; pon('clubSuhail.mudo', this.mudo ? 'si' : 'no'); this.boton(); this.altavoz(); this.franja(); if (!this.mudo) setTimeout(() => this.suena(1), 150); return toast(this.mudo ? 'Sonido apagado' : 'Sonido encendido'); }
    if (q === 'papel') { this.papelSolo = !this.papelSolo; pon('clubSuhail.papel', this.papelSolo ? 'si' : 'no'); this.boton(); return toast(this.papelSolo ? 'Cada pedido se imprime al ir a cocina' : 'Ya no se imprime solo'); }
  },
  boton() { const e = $('#bSon'); if (e) { e.innerHTML = this.mudo ? ICO.mudo : ICO.son; e.setAttribute('aria-label', this.mudo ? 'Encender el sonido' : 'Apagar el sonido'); e.classList.toggle('no', this.mudo); } const i = $('#bImp'); if (i) { i.innerHTML = ICO.imp; i.setAttribute('aria-pressed', this.papelSolo); i.setAttribute('aria-label', 'Imprimir solo al ir a cocina'); } const c = $('#pdCam'); if (c) c.innerHTML = ICO.cam; },
};
// Dos toques seguidos en el mismo sitio son uno. En cuanto contesta la base la lista se recoloca, o sube una ficha, y debajo del dedo queda otro botón que nadie ha querido tocar: se daba por listo el pedido de al lado.
// Donde se acaba de tocar no vale lo que ha aparecido hace un momento. En otro sitio sí, por deprisa que sea, si lo ha abierto quien toca.
// Y cuando la pantalla cambia sola (una respuesta que llega tarde, la otra pantalla), en cada sitio solo vale un momento lo que ya había: el dedo iba a «Está listo» de uno y daba por listo al siguiente, o iba al total y gastaba un cupón. Con el ratón, solo si ya estaba encima o iba de camino.
// El toque que no cuenta tampoco se lleva el cursor: se quedaba en «Usar», el total que se escribía no salía en ningún sitio y el Intro gastaba el cupón. Si iba a una casilla, el cursor va a esa; y si cae en una, vale: ahí no se aprieta nada
{
  let x = 0, y = 0, era = '', hay = '', toque = 0, sale = 0, suyo = false, raton = false, rx = 0, ry = 0, va = 0, mal = 0, mueve = 0, rueda = 0, fotos = []; // fotos: qué botón había en cada sitio y desde cuándo
  // Dos ventanas seguidas tienen el botón con el mismo nombre: cuenta de qué pedido es y lo que dice. Y una casilla y su letrero son lo mismo: al tocar el letrero, el navegador toca él solo la casilla
  const cual = (e) => { const l = e && e.closest('label'), b = l ? l.control : e && e.closest('button,a,input,select,#mod'), w = b && b.closest('[data-k]'); return b ? (w ? w.dataset.k + ' ' + w.dataset.v + ' ' : '') + (Object.values(b.dataset).join() || b.id + (/^(BUTTON|A)$/.test(b.tagName) ? b.textContent : '')) : ''; };
  const tapa = () => $('#cam:not([hidden])') || $('#mod.on'), botones = () => { const m = tapa(); return [...$$('button,a,input,select,label', m), ...(m ? [m] : [])].map((e) => [cual(e), e.getBoundingClientRect()]).filter(([, r]) => r.width); };
  const saca = () => { if (suyo) fotos = []; const t = Date.now(); fotos.push({ t: fotos.length ? t : 0, rx, ry, va: t - va < 150, l: botones() }); vieja(t); }, vieja = (t) => { while (fotos.length > 1 && fotos[1].t < t - 400) fotos.shift(); };
  new MutationObserver(() => { const q = era && cual(document.elementFromPoint(x, y)); if (q !== hay) { hay = q; sale = Date.now(); } saca(); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  // La página que mueve quien toca, con el dedo o con la rueda, no cuenta como cambio; la que se mueve sola, sí
  for (const q of ['touchmove', 'wheel']) addEventListener(q, () => { mueve = Date.now(); }, { capture: true, passive: true });
  for (const q of ['scroll', 'resize', 'transitionend', 'animationend']) addEventListener(q, () => { const t = Date.now(); if (q === 'scroll' && t - mueve < 150) { mueve = t; fotos = []; } clearTimeout(rueda); rueda = setTimeout(() => { if (fotos.length) fotos[fotos.length - 1].l = botones(); else saca(); }, 100); }, { capture: true, passive: true });
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { rx = e.clientX; ry = e.clientY; va = Date.now(); } }, { capture: true, passive: true }); addEventListener('pointerdown', (e) => { raton = e.pointerType === 'mouse'; }, { capture: true, passive: true });
  const mano = () => { suyo = true; setTimeout(() => { suyo = false; }); }; addEventListener('keydown', mano, true); // lo que se abre o se cierra en el momento de tocar o de dar a una tecla lo ha hecho quien toca
  const dentro = (r, cx, cy) => cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom, igual = (f, q, cx, cy) => f.l.some(([k, r]) => (!q || k === q) && dentro(r, cx, cy)) === !!q; // en ese sitio había lo mismo que ahora, o nada
  const cambiado = (q, cx, cy, t) => { vieja(t); if (fotos.length < 2 || igual(fotos[0], q, cx, cy)) return false; const f = fotos.find((f) => igual(f, q, cx, cy)) || fotos[fotos.length - 1]; return !raton || f.va || Math.hypot(f.rx - cx, f.ry - cy) < 20; };
  const otro = (e, q, t) => !!era && q !== era && Math.hypot(e.clientX - x, e.clientY - y) < 30 && (t - toque < 350 || t - sale < 600);
  const casilla = (k) => { const e = k && document.getElementById(k), m = tapa(); return e && e.tagName === 'INPUT' && !/^(radio|checkbox)$/.test(e.type) && (!m || m.contains(e)) ? e : null; };
  addEventListener('mousedown', (e) => {
    const t = Date.now(), q = cual(e.target), dos = otro(e, q, t), si = !dos && cambiado(q, e.clientX, e.clientY, t), iba = si && fotos[0].l.map(([k, r]) => dentro(r, e.clientX, e.clientY) && casilla(k)).find(Boolean);
    mal = si && (iba || !casilla(q)) ? t : 0; if (dos || mal) e.preventDefault(); if (iba) iba.focus({ preventScroll: true });
  }, true);
  addEventListener('click', (e) => {
    if (!e.detail) return; const t = Date.now(), q = cual(e.target), no = otro(e, q, t) || (q && t - mal < 500); toque = t; va = 0; // con el teclado no hay sitio. Y quien aprieta y tarda en soltar lo hace a propósito
    if (no) { e.stopPropagation(); return e.preventDefault(); } x = e.clientX; y = e.clientY; era = hay = q; fotos = fotos.slice(-1); mano();
  }, true);
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b) Comandas.toca(b); });
for (const t of ['pointerup', 'touchend', 'keydown']) document.addEventListener(t, () => { if (!Comandas.audio || Comandas.audio.state !== 'running') Comandas.altavoz(); }, { capture: true, passive: true });
}
