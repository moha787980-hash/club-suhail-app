# Club Suhail · qué falta y cómo se publica

## Qué falta

| Qué | Quién | Cómo |
|---|---|---|
| Decir «publícala» | Tú | Hasta entonces no cambia nada en clubsuhail.com |
| Los datos del titular del **Kebab**: nombre, NIF, domicilio y correo | Tú | Hacen falta en sus páginas legales. Mientras falten, solo se puede publicar el Supermercado |
| Los alérgenos de la carta del Kebab | Tú | Gestión → Productos. Mientras, la app dice que se pregunte en el mostrador |
| El horario del Kebab | Tú | Gestión → Pedidos. Ponlo antes de encender los pedidos: sin él, la app deja pedir a cualquier hora |
| Poner la **Caja Suhail 14.6** en el ordenador de la tienda | Tú (5 min) | Extraer el zip y doble clic en `INSTALAR.bat`. El zip te llega por el chat: no está aquí porque lleva la clave de la caja |
| El **Asad Black a 19,99 €** en la caja, como en la app (ahora está a 23,99 €) | Tú (1 min) | En la caja: botón Perfumes, escribir «asad», poner 19,99 en Asad Black y Guardar |
| El producto gratis de cada semana o cada mes, con su foto | Tú | Gestión → Premios |
| Las fotos de las ofertas de la caja que no tienen: sin foto no salen | Tú | Gestión → Ofertas y cupones |
| El cartel de privacidad en la caja | Tú y tu gestor | LEEME.md, «Seguridad y datos» |
| Los avisos al móvil | Se hace al publicar | Paso 5. En la app de Android falta además Firebase, que es gratis. Un aviso para todos aguanta unos 800 móviles de una vez (Supabase corta la función a los 2 segundos de cálculo). Antes de llegar a esos socios con avisos hay que mandarlo por partes |

## Publicar, en orden

Lo nuevo está en la rama `claude/super-familias-con-fotos`. Hay dos caminos, y los pasos son los mismos:

- **Solo el Supermercado** (si aún no está el titular del Kebab): crear en la raíz un archivo vacío `SOLO_SUPER`. La web sale sin preguntar qué app se quiere y sin las páginas del Kebab, y `kebab.html` dice «La app del Kebab llega pronto» con el botón de Glovo. No repartir todavía los carteles del Kebab.
- **Las dos:** sin ese archivo y con los datos del titular puestos. Si antes salió solo el súper, basta con borrar `SOLO_SUPER` y pasar el cambio a `main`: la base ya está lista.

0. **¿Está listo?** `sh supabase/publicar/0_listo.sh`. Si dice NO, dice también qué falta, y no se publica.
1. **Copia:** `supabase/publicar/1_copia.sql`, y apuntar los totales. Si ya hay una copia, se para sola.
2. **Base:** aplicar, en este orden, `005_carta_kebab.sql`, `006_club_puntos.sql`, `008_caja_y_app.sql`, `009_copias.sql`, `011_productos_y_pedidos.sql` y `012_catalogo.sql`. Cada una entra entera o no entra. Si una falla, se arregla y se sigue por ella; pasarlas dos veces no estropea nada.
3. **Comprobar:** `supabase/publicar/2_comprobar.sql`. Todas las líneas menos la última tienen que decir `true`. Hace también la primera copia de las que se guardan solas.
4. **Ajustes:** `supabase/publicar/3_ajustes.sql` (súper: 1 punto cada 5 €, y cada punto caduca a los 24 meses; se ocultan los premios de ejemplo) y `supabase/publicar/4_ofertas.sql` (las cinco ofertas que elegiste).
5. **Funciones:** guardar antes las que hay puestas y desplegar las tres de `supabase/functions`: `tpv` **sin «Verify JWT»**, y `personal` y `enviar-push` con él. Los avisos al móvil necesitan además sus tres claves en *Edge Functions → Secrets* (LEEME.md, paso 5). Después, pasar una tarjeta en la caja y ver que responde.
6. **Cada noche y cada hora:** `007_tarea_diaria.sql` (caducidad y cumpleaños) y `010_cada_hora.sql` (copias, y borrar lo viejo).
7. **Web:** pasar la rama a `main`. GitHub la publica solo en un par de minutos. Mirar en la pestaña Actions que acaba bien. El APK se hace aparte, a mano, y con firma de prueba no se reparte.
8. **Mirar en clubsuhail.com:** la entrada, el Supermercado, el Kebab, `/caja.html` y `/admin.html` (sobre todo Hoy, Clientes, Ofertas, Copias y, en el Kebab, Productos). En el iPhone del encargado: abrir `clubsuhail.com/admin.html` en Safari, Compartir → Añadir a pantalla de inicio, y entrar una vez. Queda como una app más y no va a las tiendas de apps.
9. **A los 30 días:** borrar la copia del paso 1 con `supabase/publicar/8_borrar_copia.sql`, con tu permiso.

Los pasos 2 a 7 van seguidos, sin dejar uno para otro día: entre la base y la web, quien no esté dentro no puede entrar.

**Si algo falla**

- **La web:** deshacer el cambio en `main` (`git revert`). La web de antes funciona con la base nueva. Quien tenga la app sigue dentro, y vuelve a la de antes la segunda vez que la abre.
- **La caja del súper, los trabajadores o los avisos:** volver a desplegar la función guardada en el paso 5.
- **La base:** primero la web, porque la nueva no funciona con la base de antes. Después, `supabase/publicar/9_vuelta_atras.sql`. Vuelven las funciones de antes. No se borra ningún cliente, compra, punto, ticket ni pedido; los pedidos del Kebab se apagan. Para publicar otro día: `8_borrar_copia.sql` y otra vez desde el paso 1.

Está todo ensayado en una base de prueba, también la vuelta atrás y publicar otra vez después. En el servidor de verdad, no.

## El primer día

**La caja del súper:** la que haya puesta sigue sumando igual. Con la 14.6, además: los socios de la app salen solos en la caja, cada ticket llega a la app con sus productos, las ofertas de la caja salen en la app y las devoluciones restan los puntos. Se puede instalar antes o después de publicar. Con una caja anterior no imprimas el papel con el código de socio: dice «1 punto por cada euro». El de plástico sí vale.

**Entrar en la app con una tarjeta de plástico del súper:** con un código que da la caja. En la 14.6 se pasa la tarjeta y se toca «App»; en `/caja.html`, «Código para entrar en la app». Son 6 cifras, una sola vez, 15 minutos. Quien ya está dentro sigue dentro.

**Los pedidos del Kebab salen apagados.** Cuando quieras empezar:

1. Gestión → Pedidos: pon el horario.
2. Gestión → Personal: di quién lleva los pedidos. En el mostrador deja abierta `clubsuhail.com/caja.html`.
3. Gestión → Pedidos → «Pedir desde la app» → Cambiar. Empieza por «Se prepara cuando paga»: no se cocina nada hasta que el cliente llega y paga.
4. Haz uno de prueba con tu móvil, cóbralo y entrégalo. Se apaga en el mismo sitio. Si no dais abasto, la tienda los pausa desde su pantalla.

**Los puntos del Kebab salen apagados.** Se encienden en Gestión → Puntos cuando esté claro que se apuntan solo aquí y no también en HioPOS. Mientras, la app enseña la carta y el QR de la tarjeta.

**Si se borra o se rompe algo:** `RECUPERAR.md`.

## Cambiar cosas tú mismo

- **La carta del Kebab, con sus precios y fotos, las ofertas, los premios, los horarios y los textos:** en Gestión (`/admin.html`), sin tocar el código.
- **Las ofertas del Supermercado** llegan solas de la caja: el nombre, el precio y los días se cambian allí. En Gestión → Ofertas y cupones se elige cuáles salen y se les pone la foto.
- **Los productos del Supermercado** se quitaron el 27-12-2026, porque pediste que la app no enseñara lo que hay en la tienda: 190 productos sin precio, en 19 familias, y 5 ideas para cocinar, con sus fotos. Si un día los quieres otra vez, están en el commit `b9e97c7`.
- **Colores y letras:** los de cada app, arriba del todo de `web/index.html` y `web/kebab.html`; los de la caja y la gestión, en `web/css/tema.css`.
- **Logos e imágenes fijas:** en `web/img`. Cambia el archivo por otro con el mismo nombre.

## Las tarjetas de plástico

1. **Prueba con una tuya** en `/caja.html`: sale «Tarjeta nueva», haz el alta, cobra 40 € y mira que da 8 puntos. Entra con ella en la app de tu móvil: tienen que salir esos puntos.
2. **Pide las de PVC:** manda los PDF del zip de las tarjetas a la imprenta. Pide primero 5 o 10 y pásalas por el lector antes de encargar el resto.
3. **Con cada cliente:** le das una, la pasas, pones su nombre y su teléfono y marcas su permiso. Con la app es gratis; la de plástico tiene el precio que ponga la caja.

## La tarjeta en el Wallet (opcional)

| Wallet | Móviles | Precio |
|---|---|---|
| Google Wallet | Android, también Samsung | Gratis, con registro en Google Pay & Wallet Console |
| Apple Wallet | iPhone | Cuenta de desarrollador de Apple: 99 € al año. Es la misma que para la App Store |

## Para quien programe la caja

`node integracion-caja/actualizar-caja.mjs <caja 14.5> <caja nueva>` mete `enlace-app.js` y se para sin escribir nada si el archivo no es el que espera. La siguiente versión sale de la 14.6. Está probada con la caja y su servidor en un navegador, no en la tienda. Ese archivo lleva la clave de la caja: nunca se sube aquí.
