/* Guardar la tarjeta en el móvil sin instalar nada. La usan las dos apps. */
const Cartera = {
  // Los botones para guardar la tarjeta con ese número en este móvil. Vacío si no hay número
  boton(numero, nombre) { return numero ? `<button class="cta sec" data-cartera="foto" data-n="${esc(numero)}" data-de="${esc(nombre || '')}">Guardar en mi móvil</button>` : ''; }
};
