# Club Suhail · cómo está hecho

Dos apps para clientes (Supermercado y Kebab), que se abren en el navegador del móvil sin instalar nada; la pantalla de la tienda y la app del encargado. Todo guarda sus datos en Supabase.

Qué falta y cómo se publica: `PENDIENTE-Y-PASOS.md`. Si se borra o se rompe algo: `RECUPERAR.md`.

## Qué hay en esta carpeta

| Carpeta o archivo | Qué es |
|---|---|
| `web/index.html` | App del **Supermercado**: su código, sus puntos, sus tickets con todo lo que se llevó, premios, ofertas y la lista de la compra |
| `web/kebab.html` | App del **Kebab**: la carta, el pedido preparado con calma para tocarlo en el kiosco, y la tarjeta. No manda el pedido ni cobra. No comparte clientes, puntos ni tarjetas con la del súper |
| `web/caja.html` | La pantalla de las dos tiendas: tarjetas, puntos, premios, altas y devoluciones. En el Kebab, además, lo que se acaba, y los pedidos si un día los manda la app |
| `web/admin.html` | **Gestión**, la app del encargado: ventas, clientes, ofertas, premios, avisos, tarjetas, personal, copias e historial, con cada tienda por separado. En el Kebab, además, la carta con sus precios y quién da la tarjeta del móvil |
| `web/js/`, `web/css/` | Lo que hacen y cómo se ven. Los precios y los puntos los calcula siempre el servidor |
| `web/*-supermercado.html`, `web/*-kebab.html` | Ayuda, condiciones, privacidad y cómo borrar la cuenta de cada tienda |
| `app-movil/` | Las dos apps de Android. Se crean a mano en GitHub (Actions → Apps Android). Son de prueba y no se reparten: falta la firma fija |
| `supabase/migrations/` | La base de datos, en orden: tablas, permisos y funciones. `INSTALAR_TODO.sql` las lleva juntas, con las tarjetas impresas (`seed.sql`), para un servidor nuevo |
| `supabase/publicar/` | Los pasos para publicar, comprobar y volver atrás |
| `supabase/functions/` | `tpv` (la caja del súper), `personal` (alta de trabajadores), `enviar-push` (avisos al móvil) y `cartera` (la tarjeta en Apple Wallet y Google Wallet: hecha y apagada) |
| `integracion-caja/` | Lo que une Caja Suhail con la app: socios, tickets, ofertas y copias |
| `herramientas/catalogo.py` | Hace la carta del Kebab, con sus precios y sus fotos, con la que empieza la base. Después se cambia en Gestión. El súper no tiene productos: se quitaron el 27-12-2026, y están en el commit `b9e97c7` |
| `herramientas/numeros.py` | Hace números de tarjeta del Kebab para dar en el móvil. Lo que saca no se sube nunca aquí |
| `herramientas/carteles/` | Los carteles con el QR de cada tienda. `node herramientas/carteles/hacer.cjs <carpeta>` los saca en PDF |
| `herramientas/muestra/` | Las apps metidas en una sola página, con datos inventados, para tocarlas antes de publicar |
| `tests/` | Pruebas automáticas |

## Cómo funciona

- **Puntos:** en el súper, 1 punto cada 5 €; en el Kebab, 1 punto por euro. En los dos, 10 puntos son 1 €. Lo que sobra se guarda para la siguiente compra. Un ticket nunca suma dos veces, y el saldo nunca baja de cero.
- **Entrar en la app:** con el teléfono y un código de 6 cifras que da la caja, o con las 4 últimas cifras de la tarjeta si se la hizo en la app. Con 5 fallos, ese teléfono espera una hora.
- **Premios y cupones:** el cliente lo pide, sale un código que caduca y se entrega una sola vez.
- **El kiosco del Kebab:** el cliente pide y paga él solo en un kiosco de HioPOS, que también lleva los puntos. La app no le manda nada y no sabe lo que compra (`negocios.pedidos` = `kiosco`). Con `no` se ve solo la carta. Con `llegar` y `antes` la app manda el pedido y lo cobra una persona: está hecho y apagado. A domicilio, solo por Glovo.
- **La tarjeta en el móvil:** el cliente apunta al QR del cartel, pone su nombre y su teléfono y guarda una foto de su tarjeta. No instala nada. En el súper la da la app. En el Kebab se elige en Gestión → Tarjetas: solo la de plástico, la da el kiosco (un enlace suyo) o la da la app, que reparte números cargados también en el kiosco y nunca se inventa uno.
- **Avisos:** un aviso para todos aguanta unos 800 móviles de una vez, porque Supabase corta la función a los 2 segundos de cálculo. Antes de llegar ahí hay que mandarlo por partes. En las apps de Android falta además Firebase.
- **Quién ve qué:** cada cliente, solo lo suyo. Cada trabajador, solo su tienda y lo que le dejes en Gestión → Personal. Precios, ofertas, reglas y ventas, solo el encargado.
- **Las reglas de los puntos** se cambian en Gestión → Puntos y valen desde la siguiente compra.

## Montarlo desde cero

Solo si hay que montar otro servidor. El de ahora ya está montado.

1. **Supabase:** entra en supabase.com → *New project*, región *Frankfurt (EU)*. Guarda la contraseña de la base de datos.
2. **Base de datos:** en *SQL Editor*, pega todo `supabase/INSTALAR_TODO.sql` y pulsa *Run*. Después, lo mismo con `007_tarea_diaria.sql` y `010_cada_hora.sql`, de `supabase/migrations`. Si es para la tienda de verdad y no traes una copia, también `supabase/publicar/3_ajustes.sql` y `4_ofertas.sql`.
3. **Tu usuario:** en *Authentication → Users → Add user*, pon tu correo y una contraseña. Copia su *UID* y ejecuta:
   `insert into staff(user_id,nombre,rol) values ('PEGA-EL-UID','Encargado','admin');`
4. **Clientes con teléfono:** en *Authentication → Sign In / Providers*, activa **Allow anonymous sign-ins**. En *Authentication → Rate Limits*, sube **Rate limit for anonymous users** de 30 a 300: todos los de la wifi de la tienda cuentan como uno.
5. **Funciones:** en *Edge Functions → Deploy a new function → Via Editor*, crea `tpv`, `personal` y `enviar-push` con su `index.ts`. En `tpv`, y solo en esa, quita *Verify JWT*: la caja usa su propia clave. En *Edge Functions → Secrets* pon las tres claves de los avisos, que están en el archivo aparte `CLAVES-AVISOS-NO-PUBLICAR.txt`: `VAPID_PUBLIC`, `VAPID_PRIVATE` y `VAPID_EMAIL`. La pública es la misma que hay en `web/js/config.js`.
6. **La web:** en *Project Settings → API*, copia la *Project URL* y la *anon key* en `web/js/config.js`. **Nunca pongas ahí la service_role.**
7. **Publicarla:** al pasar los cambios a `main`, GitHub la publica sola (*Settings → Pages → Source*: **GitHub Actions**).
8. **Trabajadores:** en Gestión → Personal, uno por persona.

## La caja y el servidor

`POST https://TU-PROYECTO.supabase.co/functions/v1/tpv`, con las cabeceras `x-caja-id` y `x-caja-clave`.

Para dar de alta una caja, en el SQL Editor (con una clave tuya y larga):
`insert into cajas(id,negocio,clave_hash) values ('super-caja-1','supermercado', encode(sha256('MI-CLAVE-LARGA'),'hex'));`

| accion | envías | recibes |
|---|---|---|
| `identificar` | `codigo` | `tipo` (cliente / nueva / bloqueada / canje / desconocido) y los datos del cliente con sus puntos |
| `compra` | `codigo`, `importe_cent`, `ticket`, `usar_puntos` | `ganados`, `descuento_cent`, `total_cent` y el cliente con sus puntos actualizados |
| `alta` | `codigo`, `nombre`, `apellidos`, `telefono`, `acepta_datos`, `acepta_ofertas` | el cliente nuevo |
| `entregar` | `codigo` del premio o cupón | `ok` |
| `devolucion` | `ticket` de la compra, `referencia` de la devolución, `importe_cent` (sin él, todo) | `puntos` restados y el cliente |
| `socios` | `desde` (lo que devolvió la vez anterior; vacío, todos) | los `socios` que han cambiado, `hasta` y si hay `mas`. Quien se dio de baja llega solo con sus códigos, para borrarlo |
| `ticket` | `ticket` de la compra y `detalle` (también se puede mandar dentro de `compra`) | `ok`, o `falta` si esa compra aún no ha llegado |
| `ofertas` | la lista entera de `ofertas` de la caja | cuántas salen, `manda_foto` (a cuáles les falta) y `sin_foto` |
| `oferta_foto` | `ref`, `hash`, `foto` (data:image/…;base64) y `llena` | la dirección de la foto |
| `codigo_app` | `codigo` de la tarjeta | 6 cifras para entrar en la app: una vez, 15 minutos |
| `premios`, `reglas` | nada | los premios de ahora; las reglas de los puntos |
| `reglas_guardar` | `reglas`. Solo la caja con `puede_reglas` | las reglas guardadas |
| `copia` | nada. Solo la caja con `puede_reglas` | todo lo del Club, para guardarlo fuera |

Con `alta` sin `codigo` se crea un socio sin tarjeta de plástico: hace falta el teléfono, y entra en la app con él y las 4 últimas cifras del código.

`detalle` va en céntimos: `{ n, codigo, l: [{ n, q, kg, p, i, o }], cupon, con_puntos, total, ahorro, pago, entrega, cambio, iva: [{ t, b, c }] }`. Si no cuadra con lo que pagó, no se guarda; la compra y los puntos ya están.

Si la caja repite un `ticket` (por ejemplo, tras un corte de internet), contesta `repetido: true` y no suma otra vez.

Un 400 es un no: esa compra no se repite. Con un 5xx, un 401 o un 429, la caja la guarda y la manda otra vez con el mismo `ticket`: no se apunta dos veces.

## Tarjetas

| Tipo | Códigos | Diseño |
|---|---|---|
| Personal (tuyas) | 0000000000000 y 9999999999999 | Negra |
| Restaurantes | 0000000000001 → 0000000000049 | Blanca |
| Supermercado | 0000000000050 → 0000000000549 | Roja |
| Premium | 1000000000001 → 1000000000050 | Dorada |
| Kebab | 963 + 9 cifras al azar + la de control, en un QR | Roja o azul, con el logo del Kebab |
| Kebab, en el móvil | Como las de plástico, pero de otra lista: 963 + 9 cifras al azar + la de control | En la app y en la foto que guarda el cliente |

Las del Kebab no se mezclan con las del supermercado. Sus números no están aquí, porque este repositorio lo puede ver cualquiera: se añaden en Gestión → Tarjetas, y los mismos en el kiosco.

Antes de encargar las de plástico: pide 5 o 10 a la imprenta y pásalas por el lector. Las del súper, en `/caja.html`: haz el alta de una, cobra 40 € y mira que da 8 puntos. Las del Kebab, en el kiosco.

## La cartera del móvil, el día que haya cuenta

La función `cartera` mete la tarjeta en Apple Wallet o en Google Wallet. No mira la base ni guarda nada. Cada una se enciende por su lado, y sin sus secretos contesta que todavía no se puede.

1. **La función:** despliega `cartera` con todos sus archivos `.ts` y sin *Verify JWT*, porque la abre un enlace.
2. **Apple:** con la cuenta de desarrollador, crea un *Pass Type ID* y su certificado ([los pasos](https://developer.apple.com/help/account/capabilities/create-wallet-identifiers-and-certificates)), y baja el certificado intermedio [WWDR **G4**](https://www.apple.com/certificateauthority/).
3. **Google:** crea la cuenta de emisor en la *Google Pay & Wallet Console*. En Google Cloud activa la *Google Wallet API*, crea una cuenta de servicio con una clave JSON y dale acceso en la consola, en *Users*. Empieza en modo de prueba: solo la pueden guardar los correos que pongas. Con la ficha del negocio completa y una tarjeta ya hecha, pide [el acceso para publicar](https://developers.google.com/wallet/retail/loyalty-cards/test-and-go-live/request-publishing-access) y espera su respuesta.
4. **Los secretos**, en *Edge Functions → Secrets*:

| Secreto | Qué se pega |
|---|---|
| `APPLE_PASS_TIPO` | El *Pass Type ID*: empieza por `pass.` |
| `APPLE_EQUIPO` | El *Team ID* de la cuenta |
| `APPLE_CERTIFICADO` y `APPLE_WWDR` | El certificado del pase y el intermedio, los dos en PEM: `openssl x509 -inform der -in archivo.cer` |
| `APPLE_CLAVE` | La clave con la que se pidió el certificado, sin contraseña: `openssl pkcs8 -topk8 -nocrypt -in clave.pem` |
| `GOOGLE_EMISOR` | El *Issuer ID* |
| `GOOGLE_CLAVE` | El archivo `.json` de la cuenta de servicio, entero |

5. **Pruébala** en un iPhone y en un Android de verdad, abriendo `…/functions/v1/cartera?en=apple&n=NÚMERO&de=Ana` (o `en=google`).
6. **En la app:** baja el botón oficial de cada una, en español, y ponlo en `web/img` como `wallet-apple.svg` y `wallet-google.svg`. Después, en `web/js/config.js`, `wallet`, pon `true` en la que funcione.

El certificado de Apple caduca: apunta la fecha. Al pedir otro se cambian `APPLE_CERTIFICADO` y `APPLE_CLAVE`. Las tarjetas ya guardadas siguen valiendo.

## Seguridad y datos (RGPD)

- Se guardan el nombre, el teléfono, el cumpleaños si lo da, las compras con tarjeta con sus productos y, si un día la app los manda, los pedidos del Kebab. Nunca DNI, dirección ni datos del banco.
- El permiso para guardar datos y el de recibir ofertas son dos casillas distintas, y queda apuntada la fecha.
- **Borrar la cuenta:** la borra el cliente en la app o el encargado en Gestión → Clientes. Se quitan al momento sus datos, sus puntos y sus tickets. Sus compras y sus pedidos quedan sin nombre. Un pedido sin empezar se cancela; si ya está en la cocina, sale sin nombre.
- **El kiosco del Kebab guarda por su cuenta** las tarjetas, las compras y los puntos. La app no le da nombres ni teléfonos. Si un cliente pide que se borre también eso, se borra en el programa del kiosco con el número de su tarjeta, en un mes como máximo.
- **Lo viejo se borra solo cada noche:** a los 24 meses, los productos de los tickets y el nombre y la nota de los pedidos; a los 6 años, las compras de quien borró la cuenta y los pedidos.
- Lo que se cambia en Gestión queda en el Historial 24 meses.
- **Copias:** una cada hora en la base (30 días), y la caja se lleva otra cada día.
- Pon un cartel en la caja que diga que los datos son solo para el Club Suhail y cómo pedir que se borren. Enséñaselo a tu gestor.

## Para quien programe

Hace falta PostgreSQL 16 en el puerto 5499, Python con psycopg2, y Playwright.

- Los colores y las letras de cada app están arriba del todo de `web/index.html` y `web/kebab.html`; los de la caja y la gestión, en `web/css/tema.css`. Los logos y las imágenes fijas, en `web/img`.
- La caja: `node integracion-caja/actualizar-caja.mjs <caja 14.5> <caja nueva>` mete `enlace-app.js` y se para sin escribir nada si el archivo no es el que espera. La siguiente versión sale de la 14.6. Está probada con la caja y su servidor en un navegador, no en la tienda. Ese archivo lleva la clave de la caja: nunca se sube aquí.
- `sh tests/todo.sh` pasa todas las pruebas, cada una con su base; `sh tests/todo.sh db pedidos seguridad`, solo esas.
- Si cambias o añades una migración: `sh supabase/instalar_todo.sh`, y se prueba con `sh tests/todo.sh db club pedidos seguridad caja migracion`.
- Antes de publicar: `sh tests/todo.sh publicar publicar_solo vuelta_atras servidor_nuevo`.
- `BD=club sh tests/reset_db.sh` hace una base de prueba vacía. Con `tests/demo.sql` y `python3 tests/mock_supabase.py` se ve todo en el navegador, con datos inventados.
