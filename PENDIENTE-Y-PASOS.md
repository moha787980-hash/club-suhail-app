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

1. **Copia:** ejecutar `supabase/publicar/1_copia.sql` y apuntar los totales. Si ya hay una copia, se para sola.
2. **Base:** aplicar `005_carta_kebab.sql` (la carta impresa) y `006_club_puntos.sql`. La 006 va entera o no va: si falla algo, no cambia nada.
3. **Comprobar:** `supabase/publicar/2_comprobar.sql`. Las cinco primeras líneas tienen que decir `true`. Aquí se ven las reglas de las dos tiendas.
4. **Función `tpv`:** desplegar `supabase/functions/tpv` **sin «Verify JWT»**, como está ahora. Guardar antes la que hay. Después, identificar una tarjeta desde Caja Suhail y ver que responde.
5. **Cada noche:** `007_tarea_diaria.sql`.
6. **Web:** pasar la rama a `main`. GitHub publica solo en un par de minutos. Mirar que las dos tareas de la pestaña Actions acaban bien.
7. **Mirar en clubsuhail.com:** entrada, Kebab, Supermercado, `/caja.html` y `/admin.html`.

**Si algo falla**

- **La web:** deshacer el cambio en `main` (`git revert`). La web de antes funciona con la base nueva; quien tenga la app sigue dentro.
- **La caja del súper:** volver a desplegar la función `tpv` guardada en el paso 4.
- **La base:** `supabase/publicar/9_vuelta_atras.sql`. Vuelven las funciones de antes y no se borra nada.

Está ensayado: `tests/test_publicar.sh` (web de antes, nueva y otra vez la de antes) y `tests/test_vuelta_atras.sh`.

**Puntos del Kebab:** salen apagados. Se encienden en Gestión → Reglas cuando esté claro que se apuntan solo aquí. Mientras, la app guarda la tarjeta, enseña su QR y la carta.

**Falta aparte:** `integracion-caja/devoluciones.js` en Caja Suhail (mientras, las devoluciones se apuntan en `/caja.html`) y los avisos al móvil (función `enviar-push` con sus claves).

## Cambiar el aspecto tú mismo

- **Colores y letras:** los de cada app, arriba del todo de `web/kebab.html` y `web/index.html`; los de la caja y la gestión, en `web/css/tema.css`.
- **Fotos, ofertas, premios, negocios, horarios y textos:** todo se cambia desde Gestión (`/admin.html`), sin tocar el código.
- **Logos e imágenes fijas:** están en `web/img`. Sustituye el archivo por otro con el mismo nombre.

## Pasos para empezar a trabajar con la tarjeta (el primer día)

1. **Instálalo todo:** sigue los pasos 1 a 9 de LEEME.md.
2. **Entra en Gestión:** abre `/admin.html` con tu usuario de encargado y revisa Reglas de puntos (súper: 1 punto cada 10 € y 10 puntos = 1 €).
3. **Crea a los cajeros:** en Gestión → Personal, crea a Hakim, Bilal y Said.
4. **Prepara la caja:** en el PC de la caja, abre `/caja.html`, entra con el usuario del cajero y conecta el lector de códigos de barras.
5. **Prueba con tu tarjeta:** pasa una de las tuyas, la negra 0000000000000. Sale «Tarjeta nueva»: haz el alta, cobra 40 € y comprueba que da 4 puntos, más los de bienvenida.
6. **Prueba la app:** en tu móvil, abre la app y entra con tu teléfono y 0000. Tienen que salir esos puntos.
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
