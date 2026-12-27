# La tarjeta en la cartera del móvil (Apple Wallet y Google Wallet)

**Está hecha y apagada.** Hoy el botón de la app guarda una foto de la tarjeta, que vale igual. Esto es para el día que haya cuenta en Apple o en Google. No hace falta tener las dos: cada una se enciende sola.

La función recibe el número y el nombre y contesta la tarjeta. No mira la base y no guarda nada. No sabe los puntos, así que la tarjeta no los enseña.

## Las claves no se mandan por el chat

- **Se puede mandar:** los números de cuenta (Team ID, Issuer ID), `suhail.certSigningRequest` y `pass.cer`.
- **No se manda nunca, ni se sube aquí:** `suhail.key` y el archivo `.json` de Google. Van directos a Supabase, en *Edge Functions → Secrets*.

## Apple (99 dólares al año)

**Tú:**

1. En el iPhone, en la app **Apple Developer**, date de alta en el programa. Pide tu nombre legal y tener puesta la verificación en dos pasos. Puede tardar unos días.
2. Entra en [developer.apple.com/account](https://developer.apple.com/account). En *Membership details* está el **Team ID**: mándalo.
3. En *Certificates, Identifiers & Profiles → Identifiers*, toca **+** y elige **Pass Type IDs**. Descripción: `Tarjeta Suhail`. Identificador: `pass.com.clubsuhail.tarjeta`. **Register**.
4. En *Certificates*, toca **+** y elige **Pass Type ID Certificate**. Escoge ese identificador, sube el archivo `suhail.certSigningRequest` que te habrán mandado y toca **Download**. Manda el `pass.cer` que se baja.

**Quien programe**, sin necesidad de un Mac. Antes del paso 4, esto hace la clave (`suhail.key`) y la solicitud:

```
openssl req -new -newkey rsa:2048 -nodes -keyout suhail.key -out suhail.certSigningRequest -subj "/CN=Suhail/C=ES"
```

Después, con `pass.cer` y con el intermedio **Worldwide Developer Relations - G4** (`AppleWWDRCAG4.cer`), que se baja de [apple.com/certificateauthority](https://www.apple.com/certificateauthority/):

```
openssl x509 -inform DER -in pass.cer
openssl x509 -inform DER -in AppleWWDRCAG4.cer
```

| Secreto en Supabase | Qué se pega |
|---|---|
| `APPLE_PASS_TIPO` | `pass.com.clubsuhail.tarjeta` |
| `APPLE_EQUIPO` | El Team ID |
| `APPLE_CERTIFICADO` | Lo que escribe la primera orden |
| `APPLE_WWDR` | Lo que escribe la segunda |
| `APPLE_CLAVE` | `suhail.key` entero |

**Cada año** caduca el certificado (la fecha sale en la web de Apple). Las tarjetas guardadas siguen valiendo, pero no se pueden hacer nuevas. Unos días antes se repiten la solicitud y el paso 4, con el mismo identificador, y se cambian `APPLE_CERTIFICADO` y `APPLE_CLAVE`.

## Google (gratis, pero la revisa)

**Tú:**

1. En [pay.google.com/business/console](https://pay.google.com/business/console) abre la cuenta de la tienda, entra en **Google Wallet API** y manda el **Issuer ID**.
2. En [console.cloud.google.com](https://console.cloud.google.com) crea un proyecto y activa **Google Wallet API**. En *IAM → Service accounts* crea una cuenta, `tarjetas`, y en *Keys → Add key → JSON* se baja un archivo. **Ese archivo es la clave:** ábrelo, copia todo y pégalo tú en Supabase.
3. Vuelve a la primera web. En *Users*, invita el correo de esa cuenta (acaba en `gserviceaccount.com`) como *Developer*.
4. Al principio solo pueden guardarla las cuentas que apuntes como *Test accounts*, y sale «[TEST ONLY]». Cuando esté probada, rellena los datos del negocio y toca **Request publishing access**. Piden fotos de la tarjeta en un móvil.

| Secreto en Supabase | Qué se pega |
|---|---|
| `GOOGLE_EMISOR` | El Issuer ID |
| `GOOGLE_CLAVE` | El archivo `.json` entero |
| `GOOGLE_CORREO` | Solo si en `GOOGLE_CLAVE` se pega la clave suelta: el correo de esa cuenta |

La primera tarjeta que se guarda en cada tienda crea su modelo en Google. Desde ese día, su logo, su color y sus textos se cambian en la consola de Google, no aquí. El logo que va es el de la web, de 512 px, y Google lo prefiere de 660 o más: se puede subir allí el de `app-movil/iconos` (`icon-only.png`, 1024 px).

## Encenderla

1. **Desplegar** la función con sus cinco archivos `.ts` y **sin «Verify JWT»**: se abre con un enlace, y un enlace no lleva claves. Con la CLI: `supabase functions deploy cartera --no-verify-jwt`.
2. **Poner los secretos** de esa cartera.
3. **Probarla** antes de que la vea nadie, abriendo en el móvil `https://TU-PROYECTO.supabase.co/functions/v1/cartera?en=apple&n=NUMERO&de=Ana` (o `en=google`), con el número de una tarjeta de verdad.
   - Tiene que salir «Añadir», con el logo, el nombre y el QR. Guárdala.
   - Pásala por el lector del kiosco (Kebab) o de la caja (súper). Es lo que importa.
   - Guárdala otra vez: no sale repetida.
4. **Bajar los botones oficiales** en español. No se dibujan, ni se pintan, ni se estiran:
   - Apple: en [su guía](https://developer.apple.com/wallet/add-to-apple-wallet-guidelines/), *Download badge files*. Guardarlo como `web/img/wallet-apple.svg`. Solo se puede usar con la cuenta en regla.
   - Google: en [la suya](https://developers.google.com/wallet/generic/resources/brand-guidelines). Guardarlo como `web/img/wallet-google.svg`.
5. **Encender** en `web/js/config.js`: `wallet: { apple: true, google: false }`, con `true` en la que esté lista, y publicar la web. El botón oficial sale en el iPhone o en Android, y el de la foto se queda debajo.

Para apagarla, `false` otra vez. Las tarjetas guardadas siguen en los móviles.

**Si algo falla,** el cliente lee «Ahora no se puede» y sigue con la tarjeta de la app. La causa sale escrita en Supabase, en *Edge Functions → cartera → Logs*: qué secreto falta, si la clave no es la suya o si el certificado ha caducado.

## Qué está probado y qué no

`python3 tests/test_cartera.py` la pone en marcha con certificados hechos al momento, iguales por dentro que los de verdad: el archivo está bien, openssl da por buena la firma, la de Google también, y los datos malos no pasan.

**No se ha podido probar aquí:** en un iPhone ni en un Android de verdad, con las cuentas de verdad, ni con el lector del kiosco. Por eso el paso 3 va antes que el 5.

## Cambiar algo

- Los textos y los colores están en `comun.ts`. Los logos, en `imagenes.ts`, que se hace con `imagenes.py`.
- Lo que pide cada una: [Apple](https://developer.apple.com/documentation/walletpasses) y [Google](https://developers.google.com/wallet/retail/loyalty-cards).
