/* La carta y el carrito. Los productos vienen de la base (Gestión, Productos) y se guardan en el móvil: la próxima vez abre al momento y sin internet.
   El precio que cuenta es siempre el que calcula la base al pedir (comanda_linea, en la 011). Aquí se hacen las mismas cuentas, solo para enseñarlas.
   Una elección es { grupo: [ids] }: { pan: ['pita'], bebida: ['fanta'], extras: ['queso', 'queso'] } */
const Carta = {
  D: null, club: '', fallo: false,                                                           // fallo: no se ha podido traer y no hay ninguna guardada
  get logo() { return `img/logo-${this.club === 'kebab' ? 'kebab' : 'super'}.webp`; },
  get K() { return 'clubSuhail.carta.' + this.club; },
  abre(club) { // una guardada por otra versión de la app puede no valer: se deja y se pide entera
    this.club = club; let d = null; try { d = JSON.parse(localStorage.getItem(this.K)); } catch (e) {} this.pone(d && d.grupos && Array.isArray(d.productos) && Array.isArray(d.secciones) ? d : null); return this;
  },
  pone(d) {
    this.D = d; this.P = new Map((d ? d.productos : []).map((p) => [p.ref, p])); this.S = new Map((d ? d.secciones : []).map((s) => [s.ref, s])); this.fuera = new Set(d ? d.agotados : []);
    if (d && this.club === 'kebab') { // sin foto sale el logo, y la carta dice lo que va incluido aunque nadie lo haya escrito en Gestión: lo que trae un pack, y la bebida si se elige sin pagar más
      for (const x of [...d.productos, ...d.secciones]) if (!x.foto) Object.assign(x, { foto: this.logo, sinFoto: true });
      for (const p of d.productos)
        if (p.lleva) p.detalle = p.detalle || p.lleva.map((x, i) => (i ? `${i === p.lleva.length - 1 ? ' y' : ','} ${x.charAt(0).toLowerCase()}${x.slice(1)}` : x)).join('');
        else if (!['menus', 'bebidas'].includes(p.seccion) && !/bebida|lata/i.test(p.nombre + p.detalle) && this.grupos(p).some((g) => g.ref === 'bebida' && g.min && g.opciones.every((o) => !o.suma))) p.detalle = p.detalle ? p.detalle + ', con bebida' : 'Con bebida';
    }
    if (this.fuera.has('pollo') || this.fuera.has('ternera')) this.fuera.add('mixto');       // el mixto lleva las dos
    if (this.fuera.has('patatas')) this.fuera.add('l-patatas').add('menu-patatas');          // y el taco L y el taco en menú, las patatas
  },
  // Pregunta si hay algo nuevo. Si la carta es la misma, la base contesta con dos palabras
  async trae() {
    let d; try { d = await Api.rpc('app_catalogo', { p_negocio: this.club, p_version: (this.D && this.D.version) || null }); } finally { this.fallo = !d && !this.D; } if (!d) return;
    this.pone({ ...(d.igual ? { ...this.D, pedidos: d.pedidos } : d), visto: Date.now() });
    try { localStorage.setItem(this.K, JSON.stringify(this.D)); } catch (e) {}
  },
  get pedidos() { return (this.D && this.D.pedidos) || { modo: 'no' }; },
  get enciende() { return this.pedidos.modo !== 'no'; },                                     // ¿hay carrito? Para mandarlo a la tienda o para llevarlo preparado al kiosco
  get kiosco() { return this.pedidos.modo === 'kiosco'; },                                   // se pide y se paga en el kiosco del local: la app no manda nada
  get manda() { return ['llegar', 'antes'].includes(this.pedidos.modo); },                   // la app manda el pedido y lo cobra una persona
  plato(ref) { return this.P && this.P.get(ref); },
  seccion(ref) { return this.S && this.S.get(ref); },
  familias() { return this.D ? this.D.secciones.filter((s) => this.D.productos.some((p) => p.seccion === s.ref)) : []; }, // un apartado vacío no sale
  de(sec) { return this.D ? this.D.productos.filter((p) => p.seccion === sec) : []; },
  con(etiqueta) { return this.D ? this.D.productos.filter((p) => (p.etiquetas || []).includes(etiqueta)) : []; },
  quedan(g) { return g.tipo === 'quita' ? g.opciones : g.opciones.filter((o) => !this.fuera.has(o.id)); },
  agotado(p) { return this.fuera.has(p.ref) || (p.usa || []).some((x) => this.fuera.has(x)) || this.grupos(p).some((g) => { const n = this.quedan(g).length; return g.min && (g.repite ? !n : n < g.min); }); }, // también si no queda con qué hacerlo
  mini: (u) => (u || Carta.logo).replace(/^(img\/k\/.+?)(-t)?\.webp$/, '$1-t.webp'),       // la foto pequeña, para las listas
  // Los grupos de opciones de un plato, ya completos
  grupos(p) {
    return (p.opciones || []).map((o) => {
      if (typeof o === 'object' && !o.de) return { tipo: 'elige', min: 1, max: 1, repite: false, ...o };
      const g = this.D.grupos[o.de || o], { de, solo, ...cambia } = typeof o === 'object' ? o : {};
      return g && { ...g, opciones: solo ? g.opciones.filter((x) => solo.includes(x.id)) : g.opciones, ...cambia };
    }).filter((g) => g && (g.min || g.opciones.length));
  },
  claves: (sel) => new Set(Object.entries(sel || {}).flatMap(([g, ids]) => ids.map((x) => g + ':' + x))),
  suma(o, claves) { for (const k in o.segun || {}) if (claves.has(k)) return o.segun[k]; return o.suma || 0; },
  foto(p, sel) {
    const c = this.claves(sel); let f = p.foto, n = 0;
    for (const k in p.fotos || {}) { const partes = k.split('+'); if (partes.length > n && partes.every((x) => c.has(x))) { f = p.fotos[k]; n = partes.length; } }
    return f;
  },
  // Lo más barato que puede costar, y si es «desde»
  desde(p) {
    if (p.precio == null) return { cent: null, desde: false }; let min = p.precio, mas = false;
    for (const g of this.grupos(p)) if (g.min) { // lo agotado no cuenta: no se puede anunciar un precio que hoy nadie puede pagar
      const q = this.quedan(g), s = (q.length ? q : g.opciones).map((o) => o.suma || 0).sort((a, b) => a - b); if (!s.length) continue;
      min += g.repite ? s[0] * g.min : s.slice(0, g.min).reduce((a, b) => a + b, 0); if (s[s.length - 1] > s[0]) mas = true;
    }
    return { cent: min, desde: mas };
  },
  // Una línea del pedido con sus cuentas. falta: el grupo que queda por elegir. mal: por qué no se puede pedir
  linea(l) {
    const p = this.plato(l.ref); if (!p) return { ref: l.ref, n: l.n, t: l.t || '', p: 0, i: 0, op: [], mal: 'Ya no está en la carta' };
    const sel = l.op || {}, c = this.claves(sel), op = [], gs = this.grupos(p), otra = 'Vuelve a elegir sus opciones'; let pu = p.precio || 0, falta = null, mal = p.precio == null ? (this.kiosco ? 'Mira su precio en el kiosco' : 'No se puede pedir desde la app') : this.agotado(p) ? 'Agotado' : '';
    if (Object.keys(sel).some((k) => sel[k].length && !gs.some((g) => g.ref === k))) mal = mal || otra;
    for (const g of gs) {
      const ids = sel[g.ref] || []; let hay = 0; if (ids.length < g.min && !falta) falta = g;
      for (const o of g.opciones) { const n = ids.filter((x) => x === o.id).length; if (!n) continue; hay += n;
        if (g.tipo !== 'quita' && this.fuera.has(o.id)) mal = mal || `Se ha acabado: ${o.nombre}`;
        const s = this.suma(o, c); pu += s * n; if (!this.kiosco || o.id !== 'solo') op.push({ g: g.ref, k: g.tipo, t: g.tipo === 'quita' ? 'Sin ' + o.nombre.toLowerCase() : o.nombre, n, s }); } // «Así está bien» (el taco sin menú) no es nada que haya que tocar en el kiosco
      if (hay !== ids.length || ids.length > g.max || (!g.repite && new Set(ids).size < ids.length)) mal = mal || otra;
    }
    return { ref: p.ref, t: p.nombre, n: l.n, p: pu, i: pu * l.n, op, sel, f: this.foto(p, sel), falta, mal };
  },
  resumen: (op) => (op || []).map((x) => ((x.n || 1) > 1 ? `${x.n} ${x.t}` : x.t)).join(', '),
  // Lo mismo para leerlo delante de la máquina, quizá quien no lo ha elegido: en una línea lo que lleva, en otra lo que se le quita y en otra lo que se le añade. «Samurái» a secas no dice que es una salsa
  partes(op) {
    const t = (x) => `${x.n > 1 ? `${x.n} ` : ''}${x.g === 'salsas' && !/^salsa/i.test(x.t) ? `${x.n > 1 ? 'salsas' : 'Salsa'} ` : ''}${x.t}`, de = (k, antes) => op.filter((x) => x.k === k).map((x, i) => (k === 'elige' ? t(x) : i ? t(x).toLowerCase() : antes + t(x)[0] + t(x).slice(1).toLowerCase()));
    return [['', de('elige')], ['q', de('quita', '')], ['x', de('extra', '+ ')]].filter(([, l]) => l.length);
  },

  // ---- horario: solo si el encargado lo ha puesto ----
  ahora() { const h = this.pedidos.ahora; return h ? new Date(new Date(h + ':00Z').getTime() + Date.now() - (this.D.visto || Date.now())) : null; }, // la hora de Madrid, guardada como si fuera UTC, y lo que ha pasado desde que se miró
  tramos(d) { const H = this.pedidos.horas; if (!H) return []; const min = (t) => +t.slice(0, 2) * 60 + +t.slice(3); return (H[d.getUTCDay() || 7] || []).map((r) => { const [a, b] = r.split('-').map(min); return [a, b <= a ? b + 1440 : b]; }); },
  abierto(d = this.ahora()) { if (!d || !this.pedidos.horas) return null; const m = d.getUTCHours() * 60 + d.getUTCMinutes(), ayer = new Date(d - 864e5); return this.tramos(d).some(([a, b]) => m >= a && m < b) || this.tramos(ayer).some(([, b]) => m + 1440 < b); },
  // «Abrimos hoy a las 19:00»
  cuandoAbre() {
    const d = this.ahora(); if (!d || this.abierto(d) !== false) return ''; const m = d.getUTCHours() * 60 + d.getUTCMinutes(), dias = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
    for (let i = 0; i < 8; i++) { const x = new Date(+d + i * 864e5), t = this.tramos(x).find(([a]) => i || a > m); if (t) return `Abrimos ${i === 0 ? 'hoy' : i === 1 ? 'mañana' : 'el ' + dias[x.getUTCDay()]} a las ${this.hora(t[0])}`; } return '';
  },
  hora: (m) => `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`,
  // Si cierra en menos de una hora, a qué hora. Hay que decirlo antes de que pida
  cierra() { const d = this.ahora(); if (!d || !this.abierto(d)) return ''; for (let i = 1; i <= 60; i++) { const x = new Date(+d + i * 6e4); if (!this.abierto(x)) return this.hora(x.getUTCHours() * 60 + x.getUTCMinutes()); } return ''; },
  // Las horas a las que se puede recoger, de cuarto en cuarto, mientras esté abierto. Salen de la hora de Madrid y no del reloj del móvil, que puede ir mal: así la que se elige sigue siendo la misma aunque se vuelva a leer la carta
  huecos() {
    const d = this.ahora(), L = []; if (!d) return L; const t0 = Math.ceil((+d + this.pedidos.minutos * 6e4) / 9e5) * 9e5, M = new Intl.DateTimeFormat('es', { timeZone: 'Europe/Madrid', hour: 'numeric', hourCycle: 'h23' });
    const real = (t) => { const x = new Date(t - 36e5); return parseInt(M.format(x), 10) % 24 === new Date(t).getUTCHours() ? x : new Date(t - 72e5); }; // en invierno, una hora más que en el UTC; en verano, dos. Se mira con cada hora, por la noche en que cambia
    for (let t = t0; t < +d + 14 * 36e5 && L.length < 40; t += 9e5) { const x = new Date(t); if (this.abierto(x) !== false) L.push({ en: t, iso: real(t).toISOString(), t: `${x.getUTCDate() !== d.getUTCDate() ? 'Mañana, ' : ''}${this.hora(x.getUTCHours() * 60 + x.getUTCMinutes())}` }); }
    return L;
  }
};

/* El carrito. Se queda en el móvil hasta que se pide, o hasta que el cliente dice que ya lo ha pedido en el kiosco. */
const Cesta = {
  L: [], H: [], vale: null, nota: '', para: null, duda: null, dudaDe: null,
  get K() { return 'clubSuhail.cesta.' + Carta.club; },
  get KH() { return 'clubSuhail.hechos.' + Carta.club; },
  abre() { let h = null; try { h = JSON.parse(localStorage.getItem(this.KH)); } catch (e) {} this.H = Array.isArray(h) ? h.filter((k) => k && Array.isArray(k.lineas)) : []; let d = null; try { d = JSON.parse(localStorage.getItem(this.K)); } catch (e) {} if (d && Array.isArray(d.L) && Date.now() - d.t < 1728e5) Object.assign(this, { L: d.L.filter((l) => l && l.ref && l.n > 0), vale: d.vale || null, nota: d.nota || '', para: d.para && Date.parse(d.para) > Date.now() ? d.para : null, duda: d.duda || null, dudaDe: d.dudaDe || null }); return this; }, // dos días
  guarda() { try { this.L.length || this.duda || this.vale ? localStorage.setItem(this.K, JSON.stringify({ t: Date.now(), L: this.L, vale: this.vale, nota: this.nota, para: this.para, duda: this.duda, dudaDe: this.dudaDe })) : localStorage.removeItem(this.K); } catch (e) {} if (this.cambia) this.cambia(); },
  firma: (l) => l.ref + '|' + Object.entries(l.op || {}).filter(([, v]) => v.length).map(([k, v]) => k + ':' + [...v].sort()).sort().join('|'),
  // Lo mismo con las mismas opciones se junta en una línea
  pon(l, en) {
    const limpio = { ref: l.ref, n: l.n || 1, op: Object.fromEntries(Object.entries(l.op || {}).filter(([, v]) => v.length)), t: (Carta.plato(l.ref) || {}).nombre || l.t };
    if (en != null) this.L.splice(en, 1);
    const igual = this.L.find((x) => this.firma(x) === this.firma(limpio)); if (igual) { igual.n = Math.min(20, igual.n + limpio.n); delete igual.ok; } else if (this.L.length < 30) this.L.splice(en == null ? this.L.length : en, 0, limpio);
    this.guarda();
  },
  cuantos(i, n) { if (n < 1) this.L.splice(i, 1); else { this.L[i].n = Math.min(20, n); delete this.L[i].ok; } if (!this.L.length) Object.assign(this, { vale: null, nota: '', para: null }); this.guarda(); },
  vacia() { Object.assign(this, { L: [], vale: null, nota: '', para: null, duda: null, dudaDe: null }); this.guarda(); },
  get n() { return this.L.reduce((s, l) => s + l.n, 0); },
  // En el kiosco: lo que ya ha tocado allí. Dura tres horas: dar por hecho lo de ayer sería dejarse algo sin pedir. Si la línea cambia, se vuelve a tocar
  hecha: (l) => Date.now() - (l.ok || 0) < 108e5,
  marca(i) { const l = this.L[i]; if (!l) return; if (this.hecha(l)) delete l.ok; else l.ok = Date.now(); this.guarda(); },
  // «Ya he pedido»: pasa a los 10 últimos, que están solo en este móvil. La app no se entera de lo que se paga en el kiosco. El último guarda también la lista (era), por si lo ha tocado sin querer
  hecho() {
    const c = this.cuentas(), L = c.lineas.filter((l) => !l.mal).map(({ ref, t, n, p, i, op, sel, f }) => ({ ref, t, n, p, i, op, sel, f }));
    if (L.length) { this.H = [{ id: Date.now(), creado: new Date().toISOString(), estado: 'entregado', total: c.total, lineas: L, era: this.L }, ...this.H.map(({ era, ...k }) => k)].slice(0, 10); this.guardaH(); } this.vacia();
  },
  guardaH() { try { localStorage.setItem(this.KH, JSON.stringify(this.H)); } catch (e) {} },
  // Aún no había pedido: la lista vuelve como estaba, con lo que ya llevaba tocado. Pasada media hora ya no se ofrece
  puedeVolver() { const k = this.H[0]; return !!k && Array.isArray(k.era) && Date.now() - k.id < 18e5; },
  deshace() { if (!this.puedeVolver()) return; const nuevas = this.L; this.L = this.H.shift().era; this.guardaH(); nuevas.forEach((l) => this.pon(l)); this.guarda(); },
  olvida() { this.H = []; try { localStorage.removeItem(this.KH); } catch (e) {} },         // al cerrar la sesión o borrar la cuenta
  // vale: { oferta: {…} } o { premio: {…} }. Lo que quita, con las mismas cuentas que la base
  quita(v, lineas, suma) {
    if (!v) return 0; const o = v.oferta || { dto_tipo: 'producto', dto_valor: 0, dto_minimo: 0, dto_producto: v.premio.producto };
    if (suma < (o.dto_minimo || 0)) return 0; if (o.dto_tipo === 'importe') return Math.min(o.dto_valor, suma); if (o.dto_tipo === 'porcentaje') return Math.floor(suma * o.dto_valor / 100);
    const p = Carta.plato(o.dto_producto); return p && lineas.some((l) => l.ref === p.ref && !l.mal) ? Math.max(0, (p.precio || 0) - o.dto_valor) : 0;
  },
  cuentas() {
    const lineas = this.L.map((l) => Carta.linea(l)), suma = lineas.reduce((s, l) => s + (l.mal ? 0 : l.i), 0), dto = Carta.manda ? this.quita(this.vale, lineas, suma) : 0; // al kiosco no se le puede pasar un cupón
    return { lineas, suma, dto, total: suma - dto, n: this.n, mal: lineas.some((l) => l.mal || l.falta) };
  },
  // Manda el pedido. Lleva una clave: si se corta internet y se repite, es el mismo pedido y nunca salen dos
  async pide() {
    const c = this.cuentas(), que = JSON.stringify([this.L, this.nota, this.para, this.vale && [this.vale.oferta && this.vale.oferta.id, this.vale.premio && this.vale.premio.id]]);
    if (this.duda && this.dudaDe !== que) { const id = await this.resuelve(); if (id) return { id, ya: true }; }     // ha cambiado el pedido después del corte: antes se mira si el otro llegó
    if (!this.duda) { this.duda = crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (x) => (x ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (x / 4)))).toString(16)); this.dudaDe = que; this.guarda(); }
    let r; try { r = await Api.rpc('app_comanda', { p_club: Carta.club, p_lineas: this.L.map(({ ref, n, op }) => ({ ref, n, op })), p_clave: this.duda, p_total: c.total, p_nota: this.nota || null, p_para: this.para || null,
      p_cupon: this.vale && this.vale.oferta ? this.vale.oferta.id : null, p_premio: this.vale && this.vale.premio ? this.vale.premio.id : null }); }
    catch (e) { if (!e.red) { this.duda = null; this.guarda(); } throw e; }
    if (r.error) { this.duda = null; this.guarda(); } else this.vacia(); return r;
  },
  // Se cortó internet justo al pedir: ¿llegó el pedido o no?
  async resuelve() {
    if (!this.duda || !Api.ses) return null; const r = await Api.sel('comandas', `clave=eq.${this.duda}&select=id`);
    if (r.length) { this.vacia(); return r[0].id; } this.duda = null; this.guarda(); return null;
  }
};
