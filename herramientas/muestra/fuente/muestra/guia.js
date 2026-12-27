/* La frase de arriba: dice qué probar ahora, según lo que se lleva hecho, con uno o dos botones que lo hacen.
   Cada paso es [texto, botón, qué hace, otro botón, qué hace]. En el iPhone tiene que caber en dos líneas al lado del botón: unas 55 letras. */

// Cómo va el cliente del móvil. Lo mira en la base después de cada cambio
export const COMO_VA = (usuario) => `select jsonb_build_object('id', c.id, 'nombre', split_part(c.nombre, ' ', 1), 'puntos', c.puntos,
    'tarjeta', (select codigo from tarjetas t where t.cliente_id = c.id and t.estado = 'activa' limit 1),
    'pedido', (select jsonb_build_object('id', k.id, 'numero', k.numero, 'codigo', k.codigo, 'estado', k.estado, 'plato', k.lineas->0->>'ref') from comandas k where k.cliente_id = c.id order by k.id desc limit 1),
    'compra', (select jsonb_build_object('id', m.id, 'puntos', m.puntos) from movimientos m where m.cliente_id = c.id and m.tipo = 'compra' order by m.id desc limit 1),
    'premio', (select jsonb_build_object('codigo', k.codigo, 'que', nombre_canje(k)) from canjes k where k.cliente_id = c.id and k.estado = 'pendiente' and k.expira > now() order by k.creado desc limit 1))
  from accesos a join clientes c on c.id = a.cliente_id where a.user_id = '${usuario}' and c.baja is null`;

const puntos = (n) => `${n} ${n === 1 ? 'punto' : 'puntos'}`;
const verlo = (E, { ve, manda }) => [E.cambio.t, 'Verlo en el móvil', () => { ve('movil'); manda('movil', 've', { p: E.cambio.p }); E.cambio = null; }];

// E: lo que se sabe (cliente, cambio en Gestión, carrito de la caja…). ve(pantalla), manda(pantalla, orden, datos), mira(pantalla): ¿se está viendo?
export function pasoKebab(E, que) {
  const { ve, manda, mira } = que, c = E.cliente, k = c && c.pedido, enTienda = mira('tienda'), enMovil = mira('movil');
  const alMovil = ['Ver el móvil', () => ve('movil')], aTienda = ['Ir a la tienda', () => ve('tienda')];
  const cobrar = () => { ve('tienda'); manda('tienda', 'lee', { codigo: k.codigo }); };
  const precio = ['Cambiar un precio', () => { E.enPrecio = true; ve('gestion'); manda('gestion', 've', { p: 'producto-' + (k && k.plato ? k.plato : 'menu-kebab'), hasta: '#pP' }); }];

  if (E.cambio) return verlo(E, que);
  if (E.enPrecio && mira('gestion')) return ['Cambia el precio y toca «Guardar»: el cliente lo ve al momento.'];
  if (c && c.premio) return E.premioLeido === c.premio.codigo && enTienda ? ['Dale el premio y toca «Entregar».']
    : [`${c.nombre} pide su premio: ${c.premio.que}.`, 'Pasar el código', () => { E.premioLeido = c.premio.codigo; ve('tienda'); manda('tienda', 'lee', { codigo: c.premio.codigo }); }];
  if (!k) {
    if (mira('gestion')) return ['Cambia precios, fotos y productos.', ...precio];
    return enMovil ? ['Pide algo en el móvil, como un cliente: toca «Pedir» y elige un menú.'] : ['Aquí entran los pedidos. Haz uno en el móvil del cliente.', ...alMovil];
  }
  if (k.estado === 'recibido') return enTienda ? [`El pedido ${k.numero} es de ${c.nombre}. Cóbralo.`, 'Pasar su código', cobrar] : [`El pedido ${k.numero} de ${c.nombre} ya está en la tienda.`, 'Cobrarlo', cobrar];
  if (k.estado === 'preparando') return enTienda ? [`El pedido ${k.numero} ya está en «Cocina». Cuando lo tengan, toca «Está listo».`] : [`${c.nombre} ve en su móvil que lo estáis preparando.`, ...aTienda];
  if (k.estado === 'listo') {
    if (enMovil) E.listoVisto = k.id;
    return enTienda && E.listoVisto !== k.id ? ['En el móvil ya pone «¡Está listo!».', ...alMovil] : enTienda ? ['Está en «Entregar». Cuando se lo des, toca «Entregado».'] : ['Cuando se lo des, toca «Entregado» en la tienda.', ...aTienda];
  }
  if (k.estado === 'entregado' && !E.precioVisto) return [c.compra && c.compra.puntos ? `Entregado. ${c.nombre} ya tiene ${puntos(c.puntos)}.` : 'Entregado.', ...precio];
  if (k.estado === 'cancelado') return ['Pedido cancelado. Haz otro cuando quieras.', ...(enMovil ? [] : alMovil)];
  return ['Sigue probando lo que quieras. En «Ayuda» puedes empezar de cero.'];
}

export function pasoSuper(E, que) {
  const { ve, manda, mira, aviso } = que, c = E.cliente, en = E.carrito || {}, n = c && c.nombre;
  const ficha = ['En Gestión', () => { ve('gestion'); manda('gestion', 've', { p: 'cliente-' + c.id }); }], ofertas = [c ? 'Cambiar una oferta' : 'Ver mis ofertas', () => { E.enPrecio = true; ve('gestion'); manda('gestion', 've', { p: 'ofertas' }); }];
  const pasa = (codigo) => { ve('tienda'); manda('tienda', 'lee', { codigo }); }, suCodigo = ['Pasar su código', () => { manda('movil', 've', { p: 'codigo' }); pasa(c.tarjeta); }];

  if (E.cambio) return verlo(E, que);
  if (E.enPrecio && mira('gestion')) return ['Toca «Editar» en una oferta, cambia el precio y guarda.'];
  if (!c) {
    if (mira('gestion')) return ['Desde aquí cambias tus ofertas.', ...ofertas];
    return mira('movil') ? ['Crea la cuenta en el móvil, como si fueras un cliente. Vale cualquier teléfono.'] : ['Aquí saldrá solo cada cliente que se apunte.', 'Crear uno', () => ve('movil')];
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
  if (!E.cajaVista) return [`${n} ya está en tu caja y en Gestión, sin que tú hagas nada.`, 'Ver la caja', () => { E.cajaVista = true; ve('tienda'); manda('tienda', 'socios'); }, ...ficha];
  if (c.compra && !E.precioVisto) return ['Cambia una oferta en Gestión y mira cómo sale en el móvil.', ...ofertas, ...suCodigo];
  return [`${n} enseña el móvil y tú pasas su código por el láser.`, ...suCodigo, 'Uno que no es tuyo', () => { pasa(E.ajena); aviso('Esa tarjeta no es de tu tienda: la caja lo avisa abajo y no suma puntos.'); }];
}
