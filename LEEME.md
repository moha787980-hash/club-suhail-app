# Club Suhail · sistema de fidelización

App para clientes (se instala en el móvil desde el navegador), caja web y panel de gestión, conectados a una base de datos en Supabase.

## Qué hay en esta carpeta

| Carpeta / archivo | Qué es |
|---|---|
| `web/index.html` | App del **Supermercado**: puntos y premios, sus tickets con todo lo que se llevó y las ofertas de la tienda. Inicio, tickets, premios, mi código, ofertas y mi cuenta. El cliente se da de alta con nombre y teléfono; en otro móvil entra con su **teléfono y un código de 6 cifras que da la caja** (o las 4 últimas de su tarjeta, si se la hizo en la app) |
| `app-movil/` | Las **dos apps de Android**. `node preparar.mjs kebab android` o `supermercado android`. Los APK de prueba se crean a mano en GitHub (Actions → Apps Android) y no se reparten a clientes: falta la firma fija |
| `.github/workflows/` | Automático: publica la web y crea el APK de Android |
| `web/kebab.html` | App del **Kebab**, igual pero con sus clientes, sus puntos y su carta. No comparte nada con la del súper. Colores y letras: arriba del todo de cada archivo |
| `web/js/club.js` | Lo que hacen las dos apps. Los puntos los calcula siempre el servidor |
| `web/img/ofertas/` | Las fotos de las ofertas que estaban puestas en la caja el 26-12-2026. Las siguientes las manda la caja y se guardan en Supabase |
| `web/caja.html` | Caja web para las dos tiendas: pasar tarjeta, móvil o premio (lector o cámara), alta, cobrar, cupones y devoluciones |
| `web/admin.html` | Gestión, la app del encargado (`gestion.webmanifest`), con Supermercado y Kebab por separado: lo de hoy, clientes con su ficha, sus compras y cada ticket, corregir puntos, tarjetas, reglas, premios, ofertas y cupones, avisos, personal, copias e historial |
| `supabase/migrations/` | Base de datos: tablas, seguridad y funciones de puntos |
| `supabase/seed.sql` | Datos iniciales: 3 negocios, reglas, las 601 tarjetas impresas, premios y ofertas de ejemplo |
| `supabase/functions/tpv` | API para que tu TPV (Caja Suhail) sume puntos |
| `supabase/functions/personal` | Alta de trabajadores desde la gestión |
| `integracion-caja/` | Lo que une Caja Suhail con la app: `enlace-app.js` (socios, tickets, ofertas y copias) y `actualizar-caja.mjs`, que lo mete en el archivo de la caja |
| `RECUPERAR.md` | Qué hacer si se borra algo o se rompe algo |
| `tests/` | Pruebas automáticas (base de datos y navegador) |

## Qué está terminado y probado

Probado con pruebas automáticas en una base PostgreSQL con las mismas reglas de seguridad que Supabase y en un navegador de verdad (ver el final):

- Puntos: súper, 1 punto cada 5 €; Kebab, 1 punto por euro; en los dos, 10 puntos son 1 €. Lo que sobra se guarda para la siguiente compra.
- Un mismo ticket nunca suma dos veces.
- Dos cajas a la vez no pueden gastar los mismos puntos y el saldo nunca queda en negativo.
- Descuento en caja: 10 puntos = 1 €, de 10 en 10.
- Premios: al pedirlo sale un código que caduca a los minutos. Los puntos y el stock se quitan al entregarlo, una sola vez.
- Tarjetas: alta (solo con el permiso del cliente), bloquear, sustituir (los puntos pasan a la nueva), importar códigos y detectar los que no valen.
- Permisos: el cajero solo usa la caja. Solo el encargado entra en la gestión y cambia puntos, reglas y ofertas. Cada cliente solo ve sus datos.
- La app del cliente: entrar con teléfono y código de caja, o las 4 últimas cifras si la tarjeta es del móvil o del Kebab (con +34 o espacios también vale; 5 fallos bloquean ese teléfono una hora), canjear y ver la oferta destacada, las novedades y las fotos de premios y negocios.
- La gestión: ajustar puntos, crear ofertas con foto, cambiar reglas (viernes x2), mensajes, crear un cajero y buscar tarjetas.

## Qué depende de ti (no se puede probar sin tus cuentas)

| Pendiente | Por qué |
|---|---|
| Crear el proyecto en Supabase y publicar la web | Necesita tu cuenta (gratis). Pasos abajo. |
| Correo con el código de acceso | Supabase lo envía. En el plan gratis hay pocos correos por hora. Para muchos clientes, conecta un servicio de correo (por ejemplo Resend) en *Authentication → SMTP*. |
| Alta de trabajadores y avisos (`functions/`) | Están escritas, pero no probadas en vivo: se prueban al subirlas a Supabase. |
| Conexión con Caja Suhail | Hecha en la caja 14.6. Falta instalarla en el ordenador de la tienda y publicar la base nueva (`PENDIENTE-Y-PASOS.md`). |
| Glovo / Uber Eats | El botón solo sale cuando pegas el enlace real en Gestión → Negocios. No hay pedidos dentro de la app. |
| App de Android | El proyecto y la creación automática del APK están hechos, pero **no he podido crear el APK aquí** (no tengo las herramientas de Android). Se crea en GitHub al subirlo (paso 7). |
| Avisos en el móvil | Hechos (en la web y en el iPhone con la app añadida a inicio; en la app de Android necesitan Firebase, pendiente): el cliente los activa en Mi perfil y tú los mandas desde Gestión → Mensajes, solo a quien ha dado permiso. Se prueban en vivo cuando las funciones estén subidas. En iPhone solo funcionan con la app añadida a la pantalla de inicio (iOS 16.4 o más nuevo). |
| Fotos de los premios | Se suben desde Gestión → Premios. Mientras no tengan foto, salen con su color y su categoría. |
| Apple Wallet | Necesita la cuenta de desarrollador de Apple (99 €/año). |

## Cómo ponerlo en marcha (una vez, unos 30 minutos)

1. **Supabase**: entra en supabase.com con tu Gmail → *New project* → nombre `club-suhail`, región *Frankfurt (EU)*. Guarda la contraseña de la base de datos.
2. **Base de datos**: abre *SQL Editor*, pega todo el archivo `supabase/INSTALAR_TODO.sql` y pulsa *Run*. Crea las tablas, la seguridad, los avisos, los 3 negocios, las 601 tarjetas, los premios y las ofertas.
3. **Tu usuario de encargado**: en *Authentication → Users → Add user*, crea tu correo con una contraseña. Copia su *UID* y ejecuta en el SQL Editor:
   `insert into staff(user_id,nombre,rol) values ('PEGA-EL-UID','Encargado','admin');`
4. **Acceso de clientes con teléfono**: en *Authentication → Sign In / Providers*, activa **Allow anonymous sign-ins**. El cliente no necesita correo ni contraseña: entra con su teléfono y el código que le da la caja, o las 4 últimas cifras si se hizo la tarjeta en la app (máximo 5 intentos por hora por teléfono).
5. **Funciones** (3: `tpv`, `personal` y `enviar-push`). Hay dos formas de subirlas:
   - **Sin instalar nada:** en *Edge Functions → Deploy a new function → Via Editor*, crea cada una con su nombre y pega el contenido de su `index.ts`. En `tpv`, desactiva *Verify JWT*.
   - **Con el ordenador:** instala Supabase CLI (`npm i -g supabase`) y en esta carpeta ejecuta:
   `supabase login`, después `supabase link --project-ref TU-REF` y por último `supabase functions deploy tpv --no-verify-jwt` `supabase functions deploy personal` y `supabase functions deploy enviar-push`. La de la caja va sin sesión de usuario porque usa su propia clave de caja.
   Después, en *Edge Functions → Secrets*, añade las 3 claves de avisos que van en el archivo aparte `CLAVES-AVISOS-NO-PUBLICAR.txt` (`VAPID_PUBLIC`, `VAPID_PRIVATE` y `VAPID_EMAIL`). La clave pública ya está puesta en `web/js/config.js`.
6. **Conectar la web**: en *Project Settings → API* copia la *Project URL* y la *anon key* en `web/js/config.js`. **Nunca pongas ahí la service_role.**
7. **Subir a GitHub** (gratis): crea en tu GitHub (`moha787980-hash`) un repositorio nuevo `club-suhail` y sube **todo el contenido de esta carpeta** (incluida `.github`). En *Settings → Pages → Source* elige **GitHub Actions**. A partir de ahí, cada vez que subas algo:
   - la web se publica sola en `https://moha787980-hash.github.io/club-suhail/` (la caja está en `/caja.html` y la gestión en `/admin.html`);
   - la **app de Android** se crea sola. Descárgala en la pestaña *Releases*: archivo `ClubSuhail.apk`.
8. **Instalar en el móvil**:
   - **Android**: abre `ClubSuhail.apk` en el móvil y acepta «instalar apps de origen desconocido». Para que salga en Google Play hace falta una cuenta de desarrollador de Google (25 €, un solo pago).
   - **iPhone**: abre la dirección web en Safari → Compartir → *Añadir a pantalla de inicio*. Queda con su icono, como una app. Para tenerla en la App Store hace falta la cuenta de desarrollador de Apple (99 €/año), lo mismo que para Wallet.
9. **Trabajadores**: en Gestión → Personal, crea uno por trabajador como *Cajero*.
10. **Caducidad automática** (opcional): en *Database → Extensions* activa `pg_cron` y ejecuta:
    `select cron.schedule('club-diario', '0 4 * * *', 'select tarea_diaria()');` (o ejecuta `supabase/migrations/007_tarea_diaria.sql`)

## API para el TPV

`POST https://TU-PROYECTO.supabase.co/functions/v1/tpv`, con las cabeceras `x-caja-id` y `x-caja-clave`.

Para dar de alta una caja, ejecuta en el SQL Editor (cambia la clave por una tuya y larga):
`insert into cajas(id,negocio,clave_hash) values ('super-caja-1','supermercado', encode(digest('MI-CLAVE-LARGA','sha256'),'hex'));`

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
| `copia` | nada. Solo la caja con `puede_reglas` | todo lo del Club, para guardarlo fuera |

Con `alta` sin `codigo` se crea un socio sin tarjeta de plástico: hace falta el teléfono, y entra en la app con él y las 4 últimas cifras del código.

`detalle` va en céntimos: `{ n, codigo, l: [{ n, q, kg, p, i, o }], cupon, con_puntos, total, ahorro, pago, entrega, cambio, iva: [{ t, b, c }] }`. Si no cuadra con lo que pagó, no se guarda; la compra y los puntos ya están.

Si el TPV repite un `ticket` (por ejemplo, al reintentar tras un corte de internet), la API devuelve `repetido: true` y no suma otra vez.

## Tarjetas

| Tipo | Códigos | Diseño |
|---|---|---|
| Personal (tuyas) | 0000000000000 y 9999999999999 | Negra |
| Restaurantes | 0000000000001 → 0000000000049 | Blanca |
| Supermercado | 0000000000050 → 0000000000549 | Roja |
| Premium | 1000000000001 → 1000000000050 | Dorada |
| Kebab | 963 + 9 cifras al azar + la de control, en un QR | Roja o azul, con el logo del Kebab |

Las del Kebab son otras tarjetas y no se mezclan con las del supermercado. En **Gestión → Reglas** se encienden y se apagan los puntos del Kebab: apagados, la app solo enseña el código y la carta (los puntos los lleva HioPOS); encendidos, se suman aquí. Nunca en los dos sitios a la vez. La lista de sus números no está en GitHub porque este repositorio lo puede ver cualquiera: se añade desde Gestión.

Para tarjetas nuevas, usa Gestión → Tarjetas → Añadir tarjetas.

## Seguridad y datos (RGPD)

- Solo se guardan el nombre, el teléfono, el correo (si usa la app) y las compras con tarjeta, con sus productos (el detalle, 24 meses). No se guardan DNI, dirección ni datos bancarios.
- El permiso para guardar datos y el permiso para recibir ofertas son dos casillas distintas, y queda guardada la fecha.
- Baja de un cliente: se borran sus datos personales y su historial queda sin nombre (Gestión → Clientes → Baja).
- Todo cambio en la gestión queda en el Historial y no se puede borrar desde la app.
- Copias de seguridad: una cada hora dentro de la base (30 días), y la caja se lleva otra al día a su servidor y a Descargas. Se recupera en Gestión → Copias. Ver `RECUPERAR.md`.
- Pon un cartel en la caja que diga que los datos son solo para el Club Suhail y cómo pedir que se borren. Enséñaselo a tu gestor.

## Cambiar las reglas de puntos

En Gestión → Reglas: cada cuántos € se gana, cuántos puntos, el valor de cada punto, la compra mínima, de cuánto en cuánto se canjea, los puntos de bienvenida, la caducidad y los días con puntos dobles. Los cambios valen desde la siguiente compra.

## Volver a pasar las pruebas (para quien programe)

Hace falta PostgreSQL 16, Python, psycopg2 y Playwright:

```
sh tests/reset_db.sh && python3 tests/test_db.py
sh tests/reset_db.sh && python3 tests/test_club.py
sh tests/reset_db.sh && python3 tests/test_caja.py     # socios, tickets y ofertas de la caja, y las copias
sh tests/test_servidor_nuevo.sh                        # desaparece el servidor: uno nuevo con la copia, y cuánto tarda
sh tests/test_migracion.sh
sh tests/test_vuelta_atras.sh
sh tests/test_publicar.sh
sh tests/reset_db.sh && psql -h /tmp -p 5499 -U postgres -d club -q -f tests/demo.sql
python3 tests/mock_supabase.py &
node tests/test_apps.js
```
