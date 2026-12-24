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

## Publicar las dos apps de puntos, en orden

Nada de esto está hecho. La rama es `claude/project-thread-1m4xjt`.

1. **Copia de seguridad** de la base de datos.
2. **Base:** aplicar `005_carta_kebab.sql` (con los precios de la carta confirmados) y `006_club_puntos.sql`. No cambian clientes, puntos ni tarjetas: `tests/test_migracion.sh` lo comprueba. Los puntos del Kebab se quedan apagados.
3. **Función `tpv`:** desplegar la de `supabase/functions/tpv` (es la que está funcionando, más `devolucion`). Después, pasar una tarjeta y cobrar en Caja Suhail.
4. **Cada noche:** `007_tarea_diaria.sql` (caducidad, avisos y cumpleaños).
5. **Web y Android:** pasar la rama a `main`. Salen la web y dos APK de prueba.
6. **Kebab:** elegir dónde se llevan los puntos. Si es aquí, encenderlos en Gestión → Reglas, crear sus premios y añadir sus tarjetas. Si es en HioPOS, dejarlos apagados.
7. **Tarjetas del Kebab:** probar una en el kiosco antes de imprimir el resto.

**Falta aparte:** poner `integracion-caja/devoluciones.js` en Caja Suhail, y los avisos al móvil (función `enviar-push` con sus claves; en Android, además, Firebase).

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
