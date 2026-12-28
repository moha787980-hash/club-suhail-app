/* La frase de arriba: dice qué probar ahora, según lo que se lleva hecho, con uno o dos botones que lo hacen.
   Cada paso es [texto, botón, qué hace, otro botón, qué hace]. En el iPhone tiene que caber en dos líneas al lado del botón: unas 55 letras.
   Cada tienda tiene la suya, con cuatro cosas: mira (lo que hay en la base, después de cada cambio), nota (qué ha cambiado desde la última vez), ve (lo que cuenta cada pantalla de sí misma) y paso (la frase de ahora).
   E es lo que se sabe: base, cliente, movil, tienda, gestion (lo que enseña cada una, ver COMO en marco.js), hecho (lo que ya se ha probado) y cambio (algo recién guardado, por enseñar).
   que son los dedos: ve(pantalla), manda(pantalla, orden, datos), mira(pantalla): ¿se está viendo?, usa(): la que se está usando. */

const puntos = (n) => `${n} ${n === 1 ? 'punto' : 'puntos'}`;
const CLIENTE = (usuario, mas) => `(select jsonb_build_object('id', c.id, 'nombre', split_part(c.nombre, ' ', 1), 'tarjeta', (select codigo from tarjetas t where t.cliente_id = c.id and t.estado = 'activa' limit 1)${mas || ''})
  from accesos a join clientes c on c.id = a.cliente_id where a.user_id = ${usuario ? `'${usuario}'` : 'null'} and c.baja is null limit 1)`;
const verlo = (E, { ve, manda, mira }) => [E.cambio.t, E.cambio.p === 'inicio' && mira('movil') ? 'Seguir' : 'Verlo en el móvil', () => { const { t, que, ...x } = E.cambio; E.cambio = null; ve('movil'); manda('movil', que ? 'agotado' : 've', { que, ...x }); }];
// Guardar la tarjeta: aquí se enseña la foto en grande, porque la muestra no puede abrir el menú del móvil. En la app de verdad, sí
const guarda = ({ ve, manda }) => () => { ve('movil'); manda('movil', 'guarda'); };
const enFotos = (E, { manda }) => [E.movil.apple ? 'En la app de verdad basta con tocar «Guardar imagen».' : 'En la app de verdad la foto se descarga sola.', 'Seguir', () => manda('movil', 'cierra')];

// =====================================================================
// EL KEBAB: el cliente elige en el móvil, pide y paga solo en el kiosco, y lleva su tarjeta en el móvil
// =====================================================================
const EJEMPLO = 'alitas';                                                                                // lo que se marca agotado para probar: el montador mira que esté en la carta
const DA = { app: 'la da la app', kiosco: 'la da el kiosco', plastico: 'solo vale la de plástico' };
const enKiosco = (b) => b.pide === 'kiosco' && !b.puntos;
const toca = (que, k, s) => () => { que.ve(k); que.manda(k, 'toca', { s }); };
const sube = (t) => { const n = Math.round(parseFloat(String(t).replace(',', '.')) * 100) + 50; return n > 0 ? (n / 100).toFixed(2).replace('.', ',') : ''; };      // 50 céntimos más, para que se note

/* Los pasos, en orden. en: en qué pantalla. falta: ¿queda por hacer? aqui: ¿está metido en él ahora mismo?
   lejos: lo que se dice si se ha quedado a medias en el móvil y ahora se mira otra pantalla: «Toca «Añadir»» no se entendería sin tenerlo delante */
const PASOS = [
  { en: 'movil', falta: (E) => (!E.hecho.pedido && (E.movil.lleva || E.movil.prueba !== null)) || !enKiosco(E.base), aqui: (E) => /^(plato-|pedido$|kiosco$|carta$)/.test(E.movil.en), lejos: (E) => enKiosco(E.base) && (E.movil.plato || E.movil.lleva) && 'El cliente está eligiendo en su móvil.',
    dice(E, que) {
      const { ve, manda } = que, m = E.movil, x = m.prueba || { ref: 'menu-kebab', menu: true }, al = (p, prueba) => () => { ve('movil'); manda('movil', 've', { p, prueba }); };
      if (!enKiosco(E.base)) return ['Lo normal es el kiosco: allí se pide y se paga.', 'Volver al kiosco', () => que.cambia("update negocios set pedidos = 'kiosco', suma_puntos = false, pedidos_pausa = false where id = 'kebab'")];   // lo ha cambiado él en Gestión
      if (m.plato === 'elige') return [m.en === 'plato-menu-kebab' ? 'Toca la carne, el pan y la bebida que quieras.' : 'Toca lo que quieras en cada cosa.', 'Elegir por mí', () => { ve('movil'); manda('movil', 'elige'); }];
      if (m.plato) return ['Ya está elegido. Ahora toca «Añadir».', 'Añadir', toca(que, 'movil', '#fiC')];
      if (m.mal) return ['Algo de lo que lleva se ha acabado. Quítalo.', 'Quitarlo', toca(que, 'movil', '.li.mal [data-p^="ln:"]')];
      if (m.lleva && m.en === 'kiosco' && m.acaba) return m.quedan ? ['En el kiosco pide y paga él solo, y va marcando la lista.', 'Marcarla', () => { ve('movil'); manda('movil', 'marca'); }]
        : ['Cuando ya ha pagado, toca «Ya he pedido».', 'Ya he pedido', toca(que, 'movil', '#kB')];
      if (m.lleva && m.en === 'pedido') return ['Al llegar al local toca «Ya estoy en el kiosco».', 'Ir al kiosco', toca(que, 'movil', '[data-ve=kiosco]')];
      if (m.lleva) return ['Lo que ha elegido se queda en «Mi pedido».', 'Ver mi pedido', al('pedido')];
      return x.menu ? ['Elige un menú, como un cliente desde su casa.', 'Elegir un menú', al('plato-' + x.ref, true)] : ['Elige algo, como un cliente desde su casa.', 'Elegir algo', al('plato-' + x.ref, true)];
    } },
  { en: 'movil', falta: (E, que) => E.hecho.pedido && !E.hecho.repite && E.movil.en === 'pedidos' && enKiosco(E.base) && que.mira('movil'), aqui: () => true,
    dice: (E, que) => ['Se queda guardado para repetirlo otro día.', 'Repetirlo', toca(que, 'movil', '.hi [data-p^="repite:"]')] },
  { en: 'movil', falta: (E) => !E.movil.numero && E.base.da === 'app' && E.base.quedan > 0, aqui: (E) => /^(tarjeta$|entrar$)/.test(E.movil.en), lejos: (E) => E.movil.alta && 'Al cliente le falta hacerse la tarjeta.',
    dice(E, que) {
      const { ve, manda } = que, m = E.movil; if (!m.alta) return ['Ahora, su tarjeta: es lo que sale al leer el QR del cartel.', 'Verlo', () => { ve('movil'); manda('movil', 've', { p: 'tarjeta' }); }];
      return m.alta === 'lista' ? ['Ahora toca «Crear mi tarjeta».', 'Crear mi tarjeta', toca(que, 'movil', '#fEntrar button.cta')]
        : ['Escribe un nombre y un teléfono. Valen inventados.', 'Rellenarlo', () => { ve('movil'); manda('movil', 'rellena', { nombre: 'Marina', telefono: E.base.telefono }); }];
    } },
  { en: 'movil', falta: (E, que) => !E.movil.numero && E.base.da !== 'app' && E.movil.en === 'tarjeta' && E.hecho.sitio !== E.base.da && que.mira('movil'), aqui: () => true,       // si en Gestión ha elegido que no la dé la app
    dice: (E, que) => (E.base.da === 'kiosco' ? ['Ese botón lleva al cliente al enlace que has puesto.', 'Seguir', () => { E.hecho.sitio = 'kiosco'; }] : ['El cliente escanea su tarjeta de plástico, y listo.', 'Escanearla', toca(que, 'movil', '[data-kb=camara]')]) },
  { en: 'movil', falta: (E) => E.movil.foto || (E.movil.numero && !E.hecho.foto), aqui: (E) => E.movil.guarda || E.movil.foto,
    dice: (E, que) => (E.movil.foto ? enFotos(E, que) : [`${E.cliente ? E.cliente.nombre : 'El cliente'} ya tiene su tarjeta. Falta guardarla en el móvil.`, 'Guardarla', guarda(que)]) },
  { en: 'tienda', falta: (E) => !E.hecho.agotado,
    dice(E, que) {
      const { ve, mira } = que, t = E.tienda; if (!mira('tienda')) return ['Si algo se acaba, se marca en la tienda.', 'Ir a la tienda', () => ve('tienda')];
      return t.ventana ? ['Toca «Se ha acabado por hoy».', 'Se ha acabado', toca(que, 'tienda', '#aHoy')]
        : t.en === 'ago' ? [`Toca lo que se ha acabado. Por ejemplo, las ${EJEMPLO}.`, `Las ${EJEMPLO}`, toca(que, 'tienda', `[data-c="ago:${EJEMPLO}"]`)] : ['Si algo se acaba, se marca en «Agotado».', 'Ir a «Agotado»', toca(que, 'tienda', '[data-tab=ago]')];
    } },
  { en: 'gestion', falta: (E) => !E.hecho.precio, aqui: (E) => /^producto-/.test(E.gestion.en),
    dice(E, que) {
      const { ve, manda } = que, g = E.gestion, p = sube(g.precio);
      if (que.mira('gestion') && g.precio && g.pregunta) return ['Termina lo que has abierto, o ciérralo.', 'Cerrarlo', () => manda('gestion', 'cierra')];
      if (que.mira('gestion') && g.precio) return g.sucio ? ['Ahora toca «Guardar».', 'Guardar', toca(que, 'gestion', '#ok')] : ['Cambia el precio y toca «Guardar».', ...(p ? [`Poner ${p} €`, () => manda('gestion', 'escribe', { s: '#pP', v: p })] : [])];
      return ['En Gestión cambias un precio y sale al momento.', 'Cambiarlo', () => { ve('gestion'); manda('gestion', 've', { p: 'producto-' + (E.movil.prueba || { ref: 'menu-kebab' }).ref, hasta: '#pP' }); }];
    } },
  { en: 'gestion', falta: (E) => !E.hecho.quien || E.gestion.ventana, aqui: (E) => E.gestion.en === 'tarjetas',
    dice(E, que) {
      const { ve, manda, mira } = que, g = E.gestion, aqui = mira('gestion') && g.en === 'tarjetas';
      return aqui && g.ventana ? ['Si la da el kiosco, elígelo y pega el enlace de Mosaico.', 'Seguir', () => manda('gestion', 'cierra')] : aqui ? [`Ahora ${DA[E.base.da]}. Se elige aquí, en «Cambiar».`, 'Verlo', toca(que, 'gestion', '#tmC')]
        : ['En Gestión eliges también quién da la tarjeta del móvil.', 'Ver dónde', () => { ve('gestion'); manda('gestion', 've', { p: 'tarjetas', hasta: '#tmP' }); }];
    } },
];

const kebab = {
  mira: (usuario) => `with fuera as (select que from cat_agotados where negocio = 'kebab' and (hasta is null or hasta >= hoy()))
    select jsonb_build_object('cliente', ${CLIENTE(usuario)}, 'clientes', (select count(*)::int from clientes), 'pide', n.pedidos, 'puntos', n.suma_puntos,
      'da', case when n.enlaces->>'tarjeta' <> '' then 'kiosco' when n.tarjeta_movil then 'app' else 'plastico' end, 'quedan', (select count(*)::int from tarjetas where serie = 'kebab' and movil and estado = 'disponible'),
      'fuera', (select coalesce(jsonb_object_agg(que, coalesce((select nombre from cat_productos where negocio = 'kebab' and ref = que), (select o->>'nombre' from cat_grupos g, jsonb_array_elements(g.opciones) o where g.negocio = 'kebab' and o->>'id' = que limit 1), initcap(que))), '{}') from fuera),
      'telefono', (select '600000' || t from generate_series(901, 999) t where not exists (select 1 from clientes where telefono = '600000' || t) limit 1))
    from negocios n where n.id = 'kebab'`,
  nota(E, antes, marca) {
    const b = E.base; if (!b || !antes.fuera) return;                                                    // la primera vez no hay con qué comparar
    if (b.clientes > antes.clientes) marca('gestion');
    const si = Object.keys(b.fuera).find((x) => !(x in antes.fuera)), no = Object.keys(antes.fuera).find((x) => !(x in b.fuera)), que = si || no;
    if (que) { E.cambio = { t: `${b.fuera[que] || antes.fuera[que]}: ya ${si ? '' : 'no '}sale agotado en el móvil.`, que, si: !!si }; if (si) E.hecho.agotado = true; marca('movil'); }
    if (enKiosco(b) !== enKiosco(antes) || b.pide !== antes.pide) { E.cambio = { t: enKiosco(b) ? 'Otra vez se pide y se paga en el kiosco.' : 'Guardado. Mira cómo queda en el móvil.', p: 'inicio' }; marca('movil'); }
    else if (b.da !== antes.da) { E.cambio = { t: 'Guardado. Así lo ve ahora un cliente nuevo.', p: 'tarjeta', nuevo: true }; E.hecho.sitio = ''; marca('movil'); }
  },
  ve({ movil: m, gestion: g, hecho: h }) {
    if (m.hechos) { h.pedido = true; if (m.lleva) h.repite = true; } else if (m.en === 'kiosco' && m.lleva) h.pedido = false;      // ha tocado «Volver a la lista»: aún no había pedido
    if (m.foto) h.foto = true; if (g.ventana) h.quien = true;
  },
  paso(E, que) {
    if (!E.base) return ['Un momento…']; if (E.cambio) return verlo(E, que);
    // primero, lo que se está haciendo en la pantalla que se usa; si ahí ya no falta nada, lo de la de al lado, y si no, lo siguiente
    const L = PASOS.filter((x) => x.falta(E, que)), aqui = (x) => x.aqui && x.aqui(E), suya = (x) => x.en === que.usa(), sale = (x) => que.mira(x.en);
    const x = L.find((y) => suya(y) && aqui(y)) || L.find(suya) || L.find((y) => sale(y) && aqui(y)) || L.find(sale) || L[0];
    const t = x && x.lejos && !sale(x) && x.lejos(E); if (t) return [t, 'Ir al móvil', () => que.ve('movil')];
    return x ? x.dice(E, que) : ['Ya lo has visto todo. Prueba lo que quieras.', 'Empezar de cero', que.deCero];
  },
};

// =====================================================================
// EL SÚPER: el cliente se apunta en el móvil, y la caja de siempre lo conoce
// =====================================================================
const supermercado = {
  mira: (usuario) => `select jsonb_build_object('cliente', ${CLIENTE(usuario, `, 'puntos', c.puntos,
    'compra', (select jsonb_build_object('id', m.id, 'puntos', m.puntos) from movimientos m where m.cliente_id = c.id and m.tipo = 'compra' order by m.id desc limit 1),
    'premio', (select jsonb_build_object('codigo', k.codigo, 'que', nombre_canje(k)) from canjes k where k.cliente_id = c.id and k.estado = 'pendiente' and k.expira > now() order by k.creado desc limit 1)`)})`,
  nota(E, antes, marca) {
    const c = E.cliente, de = antes.cliente;
    if (c && !de) { E.cajaVista = false; marca('tienda'); marca('gestion'); }
    if (c && de && c.compra && c.compra.id !== (de.compra || {}).id) { E.ganados = c.compra; marca('movil'); marca('gestion'); }
    if (!c) Object.assign(E, { ganados: null, carrito: null });
  },
  ve({ movil: m, hecho: h }) { if (m.foto) h.foto = true; },
  paso(E, que) {
    const { ve, manda, mira, aviso } = que, c = E.cliente, en = E.carrito || {}, n = c && c.nombre;
    const ficha = ['En Gestión', () => { ve('gestion'); manda('gestion', 've', { p: 'cliente-' + c.id }); }], ofertas = [c ? 'Cambiar una oferta' : 'Ver mis ofertas', () => { E.enPrecio = true; ve('gestion'); manda('gestion', 've', { p: 'ofertas' }); }];
    const pasa = (codigo) => { ve('tienda'); manda('tienda', 'lee', { codigo }); }, suCodigo = ['Pasar su código', () => { manda('movil', 've', { p: 'codigo' }); pasa(c.tarjeta); }], caja = ['Ver la caja', () => { E.cajaVista = true; ve('tienda'); manda('tienda', 'socios'); }];

    if (E.cambio) return verlo(E, que);
    if (E.enPrecio && mira('gestion')) return ['Toca «Editar» en una oferta, cambia el precio y guarda.'];
    if (!c) {
      if (mira('gestion')) return ['Desde aquí cambias tus ofertas.', ...ofertas];
      return mira('movil') ? ['Toca «Crear mi cuenta» en el móvil, como si fueras un cliente. Vale cualquier teléfono.'] : ['Aquí saldrá solo cada cliente que se apunte.', 'Crear uno', () => ve('movil')];
    }
    if (c.premio) return E.premioLeido === c.premio.codigo ? ['Dale el premio y toca «Entregado».', 'Otra vez', () => pasa(c.premio.codigo)]
      : [`${n} pide su premio: ${c.premio.que}.`, 'Pasar el código', () => { E.premioLeido = c.premio.codigo; pasa(c.premio.codigo); }];
    if (E.ganados) return [`${n} ha ganado ${puntos(E.ganados.puntos)}. Ya están en su móvil, con el ticket.`, 'Ver el ticket', () => { ve('movil'); manda('movil', 've', { p: 'tickets-' + E.ganados.id }); E.ganados = null; }, ...ficha];
    if (en.socio) {
      if (!mira('tienda')) return [`La caja ya sabe que es ${n}.`, 'Ver la caja', () => ve('tienda')];
      if (!en.n) return [`La caja ya sabe que es ${n}.`, `Meter ${E.compra.euros} €`, () => manda('tienda', 'mete', { lista: E.compra.lista })];
      if (en.puntos >= 10 && !en.usa) return [`${n} tiene ${puntos(en.puntos)}. Toca «Puntos» para quitarle ${Math.floor(en.puntos / 10)} €, o cobra.`];
      return ['Cobra como siempre: Efectivo o Tarjeta.'];
    }
    if (E.movil.foto && mira('movil')) return enFotos(E, que);
    if (!E.cajaVista && !E.hecho.foto && mira('movil')) return [`${n} ya tiene su tarjeta. La guarda en el móvil con un toque.`, 'Guardarla', guarda(que), ...caja];
    if (!E.cajaVista) return [`${n} ya está en tu caja y en Gestión, sin que tú hagas nada.`, ...caja, ...ficha];
    if (c.compra && !E.hecho.precio) return ['Cambia una oferta en Gestión y mira cómo sale en el móvil.', ...ofertas, ...suCodigo];
    return [`${n} enseña el móvil y tú pasas su código por el láser.`, ...suCodigo, 'Uno que no es tuyo', () => { pasa(E.ajena); aviso('Esa tarjeta no es de tu tienda: la caja lo avisa abajo y no suma puntos.'); }];
  },
};

export const GUIA = { kebab, supermercado };
