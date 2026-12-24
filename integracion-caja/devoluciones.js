/* Caja Suhail · avisar al Club cuando se devuelve una compra, para que reste los puntos.
   Va dentro de la caja, junto a las demás funciones del Club (usa su misma función cloPost). Sin probar todavía dentro de la caja.
   Se llama al terminar una devolución:  clubOnRefund(venta, devolucion, total)
     venta.id        el número de venta que ya se mandó al Club al cobrar
     devolucion.id   número propio de esta devolución: si se manda dos veces, no resta dos veces
     total           euros que se devuelven
   La venta sin tarjeta del Club da error «esa compra no está apuntada con tarjeta»: no pasa nada, se ignora. */
async function clubOnRefund(venta, devolucion, total) {
  try {
    const r = await cloPost({ accion: 'devolucion', ticket: venta.id, referencia: devolucion.id, importe_cent: Math.round(total * 100) });
    return r && !r.error ? r : null; // r.puntos: los que se han restado · r.cliente.puntos: los que le quedan
  } catch (e) { return null; } // sin internet: la devolución de la caja sigue adelante
}
