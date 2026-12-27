/* =====================================================================
   Club Suhail · módulo para Caja Suhail (o cualquier TPV en navegador)
   1) Copia este archivo a la carpeta de Caja Suhail.
   2) En el HTML de la caja: <script src="club-suhail-tpv.js"></script>
   3) Rellena CLUB_TPV con la dirección de tu proyecto y la clave de la caja
      (se crea en la base: LEEME.md, «La caja y el servidor»).
   ===================================================================== */
window.CLUB_TPV = window.CLUB_TPV || {
  url: 'https://TU-PROYECTO.supabase.co/functions/v1/tpv',
  cajaId: 'super-caja-1',
  clave: 'PEGA-AQUI-LA-CLAVE-DE-LA-CAJA'
};

const ClubSuhail = {
  async _post(body) {
    const r = await fetch(CLUB_TPV.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-caja-id': CLUB_TPV.cajaId, 'x-caja-clave': CLUB_TPV.clave },
      body: JSON.stringify(body)
    });
    const d = await r.json().catch(() => ({ error: 'respuesta no válida' }));
    if (!r.ok || d.error) throw new Error(d.error || ('error ' + r.status));
    return d;
  },
  /** Pasa la tarjeta → {tipo:'cliente'|'nueva'|'bloqueada'|'desconocido'|'canje', cliente:{nombre,puntos,valor_cent,canjeable_puntos,...}} */
  identificar(codigo) { return this._post({ accion: 'identificar', codigo: String(codigo).trim() }); },
  /** Al cobrar. importeEuros = total del ticket. ticket = número único del ticket. usarPuntos = 0 o puntos a descontar */
  compra(codigo, importeEuros, ticket, usarPuntos = 0) {
    return this._post({ accion: 'compra', codigo, importe_cent: Math.round(importeEuros * 100), ticket: String(ticket), usar_puntos: usarPuntos });
  },
  /** Alta de socio con tarjeta nueva (el cliente debe aceptar el uso de sus datos) */
  alta(codigo, nombre, apellidos, telefono, aceptaDatos, aceptaOfertas) {
    return this._post({ accion: 'alta', codigo, nombre, apellidos, telefono, acepta_datos: !!aceptaDatos, acepta_ofertas: !!aceptaOfertas });
  },
  /** Entregar un premio canjeado en la app (código de 6 letras). Solo funciona una vez. */
  entregar(codigo) { return this._post({ accion: 'entregar', codigo }); },
  /** ¿Es una tarjeta del club? (13 cifras) o un código de premio (6 letras) */
  esCodigoClub(c) { return /^\d{13}$/.test(c) || /^[A-HJ-NP-Z2-9]{6}$/i.test(c); },
  /** Texto para el ticket (ancho 32 caracteres, impresora de 58/80 mm) */
  textoTicket(r) {
    const e = (c) => (c / 100).toFixed(2).replace('.', ',') + ' €';
    const c = r.cliente;
    return [
      '--------------------------------',
      '      TARJETA CLUB SUHAIL',
      c.nombre,
      r.descuento_cent ? 'Descuento con puntos: -' + e(r.descuento_cent) : null,
      r.ganados ? '¡Has conseguido ' + r.ganados + (r.ganados === 1 ? ' punto!' : ' puntos!') : null,
      'Puntos acumulados: ' + c.puntos,
      'Tu saldo equivale a ' + e(c.valor_cent),
      'para futuras compras.',
      '--------------------------------'
    ].filter(Boolean).join('\n');
  },
  /** Texto corto para el visor del cliente */
  textoVisor(r) {
    const c = r.cliente || r, p = (n) => n + (n === 1 ? ' punto' : ' puntos');
    return r.ganados ? `¡Has conseguido ${p(r.ganados)}! · Total ${c.puntos}` : r.ganados === 0 ? `¡Gracias por tu compra! · ${p(c.puntos)}` : `¡Hola, ${c.nombre}! · ${p(c.puntos)}`;
  }
};
window.ClubSuhail = ClubSuhail;

/* EJEMPLO de uso dentro de Caja Suhail:
   // cuando el lector lee un código:
   if (ClubSuhail.esCodigoClub(codigo)) {
     const r = await ClubSuhail.identificar(codigo);
     if (r.tipo === 'cliente') { clienteActual = r; mostrarEnPantalla(r.cliente); }
     else if (r.tipo === 'nueva') abrirFormularioAlta(codigo);
     else if (r.tipo === 'canje') r.estado === 'pendiente' ? await ClubSuhail.entregar(codigo) : aviso('Premio ya entregado');
     return; // no es un producto
   }
   // al cobrar:
   if (clienteActual) {
     const res = await ClubSuhail.compra(clienteActual.codigo, totalTicket, numeroTicket, puntosElegidos);
     imprimirAlFinalDelTicket(ClubSuhail.textoTicket(res));
   }
*/
