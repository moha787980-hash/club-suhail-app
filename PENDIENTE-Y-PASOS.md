# Club Suhail · qué falta y cómo empezar

## Qué falta (y quién lo hace)

| # | Qué falta | Quién | Cómo |
|---|---|---|---|
| 1 | Crear la cuenta de Supabase y meter la base de datos | Tú (10 min) | LEEME.md, pasos 1 a 6 |
| 2 | Subir la carpeta a tu GitHub, que publica la web y crea el APK de Android | Tú (10 min) | LEEME.md, paso 7 |
| 3 | Probar en vivo la API de la caja, el alta de trabajadores y los avisos | Tú, cuando estén subidos | Pasa una tarjeta y crea un cajero |
| 4 | Poner la **Caja Suhail 14.6** en el ordenador de la tienda | Tú (5 min) | Extraer el zip y doble clic en `INSTALAR.bat`. El zip lo manda Claude por el chat: no está aquí porque lleva la clave de la caja |
| 5 | Fotos de los premios que no tienen: suavizante, lavavajillas, detergente, gel, pasta de dientes y bombones | Tú | Gestión → Premios → Editar → foto |
| 5b | Fotos de las ofertas de la caja que no tienen: sin foto no salen en la app | Tú | Gestión → Ofertas → Poner la foto |
| 5c | Poner el **Asad Black a 19,99 €** en la caja, como en la app: ahora está a 23,99 € | Tú (1 min) | En la caja: botón Perfumes, escribir «asad», poner 19,99 en Asad Black y Guardar |
| 6 | Enlace real de Glovo del kebab | Tú | Gestión → Negocios → Kebab → glovo |
| 7 | Avisos en la app de Android | Pendiente | Necesita Firebase, que es gratis. En la web y en el iPhone ya funcionan |
| 8 | Tarjeta en el Wallet | Tú decides | Ver el apartado de Wallet, más abajo |
| 9 | Cartel de privacidad (RGPD) en la caja | Tú y tu gestor | LEEME.md, apartado de seguridad |

## Publicar desde clubsuhail.com, en orden

Solo cuando la persona diga «publícala». La rama es `claude/super-familias-con-fotos`: lleva todo lo de `claude/project-thread-1m4xjt` y además los tickets, las ofertas de la caja, los socios en la caja y las copias.

**Dos caminos. Lo demás es igual en los dos:**

- **Solo el Supermercado** (si aún no está el titular del Kebab): crear en la raíz un archivo vacío `SOLO_SUPER`. La web sale sin elegir app y sin las páginas del Kebab, y `kebab.html` dice «La app del Kebab llega pronto» con el botón de Glovo. No repartir todavía los carteles del Kebab.
- **Las dos:** sin ese archivo y con los datos del titular puestos en las páginas del Kebab. Si antes salió solo el súper, basta con borrar `SOLO_SUPER` y pasar el cambio a `main`: la base ya está lista y no se repite.

0. **¿Está listo?** `sh supabase/publicar/0_listo.sh`. Si dice NO, falta un dato: no se publica.
1. **Copia:** ejecutar `supabase/publicar/1_copia.sql` y apuntar los totales. Si ya hay una copia, se para sola.
2. **Base:** aplicar, en este orden, `005_carta_kebab.sql` (la carta impresa), `006_club_puntos.sql`, `008_caja_y_app.sql` (socios, tickets y ofertas de la caja) y `009_copias.sql`. Cada una va entera o no va: si falla algo, no cambia nada. La 006 deja el regalo de bienvenida en 0; quien ya lo tiene, lo conserva.
3. **Comprobar:** `supabase/publicar/2_comprobar.sql`. Todas las líneas menos la última tienen que decir `true`. También hace la primera copia.
4. **Ajustes:** `supabase/publicar/3_ajustes.sql`. Súper: 1 punto cada 5 €, y cada punto caduca a los 24 meses. Se ocultan los premios de ejemplo; los buenos se ponen en Gestión → Premios → Poner un premio. Después, `4_ofertas.sql`: las cinco ofertas que eligió el encargado, para que estén desde el primer día. Las demás de la caja quedan guardadas sin salir.
5. **Función `tpv`:** desplegar `supabase/functions/tpv` **sin «Verify JWT»**, como está ahora. Guardar antes la que hay. Después, identificar una tarjeta desde Caja Suhail y ver que responde.
6. **Cada noche y cada hora:** `007_tarea_diaria.sql` (caducidad) y `010_cada_hora.sql` (copias).
7. **Web:** pasar la rama a `main`. GitHub publica solo en un par de minutos. Mirar que las tareas de la pestaña Actions acaban bien. El APK solo se hace a mano, y con firma de prueba no se reparte.
   Los pasos 2 a 7 van seguidos, sin dejar uno para otro día: entre la base y la web, quien no esté dentro no puede entrar.
8. **Mirar en clubsuhail.com:** entrada, Kebab, Supermercado, `/caja.html` y `/admin.html` (sobre todo Hoy, Clientes, Ofertas y Copias).
   En el iPhone del encargado: abrir `clubsuhail.com/admin.html` en Safari, Compartir → Añadir a pantalla de inicio, y entrar una vez con su correo y su contraseña. Queda como una app más, «Gestión Suhail». No va a las tiendas de apps: es solo suya.
9. **A los 30 días:** borrar la copia con `8_borrar_copia.sql`, con permiso de la persona.

**Si algo falla**

- **La web:** deshacer el cambio en `main` (`git revert`). La web de antes funciona con la base nueva; quien tenga la app sigue dentro.
- **La caja del súper:** volver a desplegar la función `tpv` guardada en el paso 5.
- **La base:** `supabase/publicar/9_vuelta_atras.sql`. Vuelven las funciones de antes y no se borra nada.

Está ensayado: `tests/test_publicar.sh` (web de antes, nueva y otra vez la de antes) y `tests/test_vuelta_atras.sh`.

**Puntos del Kebab:** salen apagados. Se encienden en Gestión → Reglas cuando esté claro que se apuntan solo aquí. Mientras, la app guarda la tarjeta, enseña su QR y la carta.

**Entrar en la app con una tarjeta de plástico del súper:** se entra con un código que da la caja. En la caja 14.6 se pasa la tarjeta y se toca «App»; en `/caja.html`, «Código para entrar en la app». Son 6 cifras, una sola vez, 15 minutos. Quien ya está dentro sigue dentro.

**La caja del súper el primer día:** la que haya puesta sigue sumando igual. Con la **14.6**, además: los socios de la app salen solos en la caja (se buscan por nombre o teléfono), cada ticket llega a la app con sus productos, las ofertas de la caja salen en la app y las devoluciones restan los puntos. Si se instala antes de publicar esto, funciona como la 14.5 y se une ella sola cuando el servidor esté listo.

**Con una caja anterior a la 14.6 no imprimir el papel con el código de socio:** dice «1 punto por cada euro». El de plástico sí vale.

**Hacer la caja 14.6:** `node integracion-caja/actualizar-caja.mjs <caja 14.5> <caja nueva>`. Mete `enlace-app.js` y se para sin escribir nada si el archivo no es el que espera. La siguiente versión de la caja tiene que salir de la 14.6. Probada con la caja y su servidor en un navegador, no en la tienda. Ese archivo lleva la clave de la caja: nunca se sube aquí.

**Si algún día se borra o se rompe algo:** `RECUPERAR.md`.

**Falta aparte:** los avisos al móvil (función `enviar-push` con sus claves).

## Cambiar el aspecto tú mismo

- **Colores y letras:** los de cada app, arriba del todo de `web/kebab.html` y `web/index.html`; los de la caja y la gestión, en `web/css/tema.css`.
- **Fotos, ofertas, premios, negocios, horarios y textos:** todo se cambia desde Gestión (`/admin.html`), sin tocar el código.
- **Ofertas del Supermercado:** llegan solas de la caja. El nombre, el precio y los días se cambian allí. En Gestión → Ofertas se elige cuáles salen en la app (Quitar / Poner en la app) y se les pone la foto. También se quitan en la caja; si se quitan allí y se vuelven a poner, salen.
- **Logos e imágenes fijas:** están en `web/img`. Sustituye el archivo por otro con el mismo nombre.

## Pasos para empezar a trabajar con la tarjeta (el primer día)

1. **Instálalo todo:** sigue los pasos 1 a 9 de LEEME.md.
2. **Entra en Gestión:** abre `/admin.html` con tu usuario de encargado y revisa Reglas de puntos (súper: 1 punto cada 5 € y 10 puntos = 1 €).
3. **Crea a los cajeros:** en Gestión → Personal, uno por trabajador.
4. **Prepara la caja:** en el PC de la caja, abre `/caja.html`, entra con el usuario del cajero y conecta el lector de códigos de barras.
5. **Prueba con tu tarjeta:** pasa una de las tuyas, la negra 0000000000000. Sale «Tarjeta nueva»: haz el alta, cobra 40 € y comprueba que da 8 puntos.
6. **Prueba la app:** en tu móvil, abre la app y entra con tu teléfono y el código de 6 cifras que da `/caja.html` al pasar la tarjeta. Tienen que salir esos puntos.
7. **Pide las tarjetas de PVC:** manda los PDF del zip de las tarjetas a la imprenta. Pide primero 5 o 10 de prueba y pásalas por el lector antes de encargar el resto.
8. **Clientes:** cuando alguien la pida, le das una tarjeta, la pasas, la das de alta con su nombre y teléfono y marcas su permiso.
9. **Pon el cartel en la caja** para que se hagan socios con la app: es gratis. La tarjeta de plástico tiene el precio que ponga la caja.

## Wallet: precios y móviles

| Wallet | Móviles | Precio |
|---|---|---|
| **Apple Wallet** | iPhone | Cuenta de desarrollador de Apple: 99 €/año. Con ella se firman las tarjetas |
| **Google Wallet** | **Android, incluidos los Samsung** | Gratis. Hay que registrarse en Google Pay & Wallet Console |
| **Samsung Wallet** | Samsung | Gratis. Hay que registrarse como empresa en Samsung Wallet Partners |

- **Samsung:** sí. La app de Android (el APK) funciona en los Samsung y, para el Wallet, en un Samsung sirve Google Wallet. No hace falta pagar nada para Samsung.
- **iPhone:** solo hay que pagar si quieres la tarjeta en el Wallet del iPhone o la app en la App Store.
