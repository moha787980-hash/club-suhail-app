# Club Suhail · qué falta y cómo empezar

## Qué falta (y quién lo hace)

| # | Qué falta | Quién | Cómo |
|---|---|---|---|
| 1 | Crear la cuenta de Supabase y meter la base de datos | Tú (10 min) | LEEME.md, pasos 1 a 6 |
| 2 | Subir la carpeta a tu GitHub, que publica la web y crea el APK de Android | Tú (10 min) | LEEME.md, paso 7 |
| 3 | Probar en vivo la API de la caja, el alta de trabajadores y los avisos | Tú, cuando estén subidos | Pasa una tarjeta y crea un cajero |
| 4 | Meter el módulo `integracion-caja/club-suhail-tpv.js` en Caja Suhail | Tú | Las instrucciones están dentro del archivo |
| 5 | Fotos de los premios que no tienen: suavizante, lavavajillas, detergente, gel, pasta de dientes y bombones | Tú | Gestión → Premios → Editar → foto |
| 6 | Enlace real de Glovo del kebab | Tú | Gestión → Negocios → Kebab → glovo |
| 7 | Avisos en la app de Android | Pendiente | Necesita Firebase, que es gratis. En la web y en el iPhone ya funcionan |
| 8 | Tarjeta en el Wallet | Tú decides | Ver el apartado de Wallet, más abajo |
| 9 | Cartel de privacidad (RGPD) en la caja | Tú y tu gestor | LEEME.md, apartado de seguridad |

## Publicar desde clubsuhail.com, en orden

Solo cuando la persona diga «publícala». La rama es `claude/project-thread-1m4xjt`.

**Dos caminos. Lo demás es igual en los dos:**

- **Solo el Supermercado** (si aún no está el titular del Kebab): crear en la raíz un archivo vacío `SOLO_SUPER`. La web sale sin elegir app y sin las páginas del Kebab, y `kebab.html` dice «La app del Kebab llega pronto» con el botón de Glovo. No repartir todavía los carteles del Kebab.
- **Las dos:** sin ese archivo y con los datos del titular puestos en las páginas del Kebab. Si antes salió solo el súper, basta con borrar `SOLO_SUPER` y pasar el cambio a `main`: la base ya está lista y no se repite.

0. **¿Está listo?** `sh supabase/publicar/0_listo.sh`. Si dice NO, falta un dato: no se publica.
1. **Copia:** ejecutar `supabase/publicar/1_copia.sql` y apuntar los totales. Si ya hay una copia, se para sola.
2. **Base:** aplicar `005_carta_kebab.sql` (la carta impresa) y `006_club_puntos.sql`. La 006 va entera o no va: si falla algo, no cambia nada. Deja el regalo de bienvenida en 0; quien ya lo tiene, lo conserva.
3. **Comprobar:** `supabase/publicar/2_comprobar.sql`. Las cinco primeras líneas tienen que decir `true`. Aquí se ven las reglas de las dos tiendas.
4. **Ajustes:** `supabase/publicar/3_ajustes.sql`. Súper: 1 punto cada 5 €, y cada punto caduca a los 24 meses. Se ocultan los premios de ejemplo; los buenos se ponen en Gestión → Premios → Poner un premio.
5. **Función `tpv`:** desplegar `supabase/functions/tpv` **sin «Verify JWT»**, como está ahora. Guardar antes la que hay. Después, identificar una tarjeta desde Caja Suhail y ver que responde.
6. **Cada noche:** `007_tarea_diaria.sql`.
7. **Web:** pasar la rama a `main`. GitHub publica solo en un par de minutos. Mirar que las tareas de la pestaña Actions acaban bien. El APK solo se hace a mano, y con firma de prueba no se reparte.
   Los pasos 2 a 7 van seguidos, sin dejar uno para otro día: entre la base y la web, quien no esté dentro no puede entrar.
8. **Mirar en clubsuhail.com:** entrada, Kebab, Supermercado, `/caja.html` y `/admin.html`.
9. **A los 30 días:** borrar la copia con `8_borrar_copia.sql`, con permiso de la persona.

**Si algo falla**

- **La web:** deshacer el cambio en `main` (`git revert`). La web de antes funciona con la base nueva; quien tenga la app sigue dentro.
- **La caja del súper:** volver a desplegar la función `tpv` guardada en el paso 5.
- **La base:** `supabase/publicar/9_vuelta_atras.sql`. Vuelven las funciones de antes y no se borra nada.

Está ensayado: `tests/test_publicar.sh` (web de antes, nueva y otra vez la de antes) y `tests/test_vuelta_atras.sh`.

**Puntos del Kebab:** salen apagados. Se encienden en Gestión → Reglas cuando esté claro que se apuntan solo aquí. Mientras, la app guarda la tarjeta, enseña su QR y la carta.

**Entrar en la app con una tarjeta de plástico del súper:** se entra con un código que da la caja. En `/caja.html` se pasa la tarjeta y se toca «Código para entrar en la app»: 6 cifras, una sola vez, 15 minutos. Quien ya está dentro sigue dentro.

**Caja Suhail 13.9 el primer día, sin tocarla:** suma, usa puntos y entrega premios. Si un código no vale, el motivo sale dentro del aviso. Lo que no hace es restar los puntos de las devoluciones: mientras, se apuntan en `/caja.html`.

**El primer día no imprimir el papel con el código de socio** que saca Caja Suhail (el de plástico sí vale): dice «1 punto por cada euro». No se arregla a mano en sus ajustes: con 0,05 puntos por euro el papel pone «0 puntos». Queda bien al actualizar la caja.

**Actualizar Caja Suhail** (después, en el ordenador de la tienda): `node integracion-caja/actualizar-caja.mjs caja-suhail.html caja-suhail-nueva.html`. Las devoluciones van en la misma cola que las compras y esperan si no hay internet. Probado con la 13.9 en un navegador, no en la tienda. Ese archivo lleva la clave de la caja: nunca se sube aquí.

**Falta aparte:** los avisos al móvil (función `enviar-push` con sus claves).

## Cambiar el aspecto tú mismo

- **Colores y letras:** los de cada app, arriba del todo de `web/kebab.html` y `web/index.html`; los de la caja y la gestión, en `web/css/tema.css`.
- **Fotos, ofertas, premios, negocios, horarios y textos:** todo se cambia desde Gestión (`/admin.html`), sin tocar el código.
- **Familias y productos del Supermercado:** salen de la lista de la web. Se vuelven a hacer con `python3 herramientas/productos.py <carpeta de suhail-web>`. No llevan precio porque no se ha dado.
  Faltan la hierbabuena, el cilantro, el perejil y las aceitunas verdes: no están en las listas de la tienda. Si se venden, se quitan de `FUERA` en ese archivo.
- **Logos e imágenes fijas:** están en `web/img`. Sustituye el archivo por otro con el mismo nombre.

## Pasos para empezar a trabajar con la tarjeta (el primer día)

1. **Instálalo todo:** sigue los pasos 1 a 9 de LEEME.md.
2. **Entra en Gestión:** abre `/admin.html` con tu usuario de encargado y revisa Reglas de puntos (súper: 1 punto cada 5 € y 10 puntos = 1 €).
3. **Crea a los cajeros:** en Gestión → Personal, crea a Hakim, Bilal y Said.
4. **Prepara la caja:** en el PC de la caja, abre `/caja.html`, entra con el usuario del cajero y conecta el lector de códigos de barras.
5. **Prueba con tu tarjeta:** pasa una de las tuyas, la negra 0000000000000. Sale «Tarjeta nueva»: haz el alta, cobra 40 € y comprueba que da 2 puntos.
6. **Prueba la app:** en tu móvil, abre la app y entra con tu teléfono y el código de 6 cifras que da `/caja.html` al pasar la tarjeta. Tienen que salir esos puntos.
7. **Pide las tarjetas de PVC:** manda los PDF del zip de las tarjetas a la imprenta. Pide primero 5 o 10 de prueba y pásalas por el lector antes de encargar el resto.
8. **Clientes:** cuando alguien la pida, le das una tarjeta, la pasas, la das de alta con su nombre y teléfono y marcas su permiso.
9. **Pon el cartel en la caja:** «Pide tu tarjeta Club Suhail. Es gratis».

## Wallet: precios y móviles

| Wallet | Móviles | Precio |
|---|---|---|
| **Apple Wallet** | iPhone | Cuenta de desarrollador de Apple: 99 €/año. Con ella se firman las tarjetas |
| **Google Wallet** | **Android, incluidos los Samsung** | Gratis. Hay que registrarse en Google Pay & Wallet Console |
| **Samsung Wallet** | Samsung | Gratis. Hay que registrarse como empresa en Samsung Wallet Partners |

- **Samsung:** sí. La app de Android (el APK) funciona en los Samsung y, para el Wallet, en un Samsung sirve Google Wallet. No hace falta pagar nada para Samsung.
- **iPhone:** solo hay que pagar si quieres la tarjeta en el Wallet del iPhone o la app en la App Store.
