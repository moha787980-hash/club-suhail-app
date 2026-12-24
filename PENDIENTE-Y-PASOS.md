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

## Lanzar la app con el Kebab (empieza el 1 de enero de 2027)

Es una sola app, con el supermercado y el Kebab separados: se elige al abrir y dentro de uno no sale nada del otro.

1. **Probar una tarjeta en el kiosco**, con la fidelización ya activada, antes de imprimir el resto. Si el kiosco necesita otro número, se cambia aquí: `comprueba` en `web/js/tarjeta-kebab.js`.
2. **Supabase:** hecho el 24-12-2026 (`supabase/migrations/004_carta_sin_cuenta.sql`: la carta se ve sin entrar en una cuenta).
3. **Carta:** confirmar los precios y aplicar `supabase/migrations/005_carta_kebab.sql` (está copiada de la carta impresa).
4. **Publicar:** pasar la rama `claude/app-tarjeta-kebab` a `main`. La web y la app de Android salen solas.

## Cambiar el aspecto tú mismo

- **Colores y letras:** en `web/css/tema.css` cambias el valor de cada color o el nombre de la letra, y ya está.
- **Fotos, ofertas, premios, negocios, horarios y textos:** todo se cambia desde Gestión (`/admin.html`), sin tocar el código.
- **Logos e imágenes fijas:** están en `web/img`. Sustituye el archivo por otro con el mismo nombre.

## Pasos para empezar a trabajar con la tarjeta (el primer día)

1. **Instálalo todo:** sigue los pasos 1 a 9 de LEEME.md.
2. **Entra en Gestión:** abre `/admin.html` con tu usuario de encargado y revisa Reglas de puntos (1 punto cada 5 € y 10 puntos = 1 €, o lo que prefieras).
3. **Crea a los cajeros:** en Gestión → Personal, crea a Hakim, Bilal y Said.
4. **Prepara la caja:** en el PC de la caja, abre `/caja.html`, entra con el usuario del cajero y conecta el lector de códigos de barras.
5. **Prueba con tu tarjeta:** pasa una de las tuyas, la negra 0000000000000. Sale «Tarjeta nueva»: haz el alta, cobra 40 € y comprueba que da 8 puntos.
6. **Prueba la app:** en tu móvil, abre la app y entra con tu teléfono y 0000. Tienen que salir los 8 puntos.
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
