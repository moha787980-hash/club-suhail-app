# La tarjeta en la cartera del móvil (Apple Wallet y Google Wallet)

**Está hecha y apagada.** Hoy el botón de la app guarda una foto de la tarjeta, que vale igual. Esto es para el día que haya cuenta en Apple o en Google. No hacen falta las dos: cada una se enciende sola.

La función recibe el número y el nombre, y contesta la tarjeta. No mira la base ni guarda nada. No sabe los puntos, así que la tarjeta no los enseña.

## Las claves no van por el chat

- **Se puede mandar:** el Team ID, el Issuer ID, `suhail.certSigningRequest` y `pass.cer`.
- **No se manda nunca, ni se sube aquí:** `suhail.key` y el archivo `.json` de Google. Van directos a Supabase, en *Edge Functions → Secrets*.

## Apple (99 dólares al año)

**Tú:**

1. En el iPhone, app **Apple Developer** → *Account* → *Enroll Now*, como **Individual**. Pide tu nombre legal, una foto de tu documento y la verificación en dos pasos. Se renueva sola cada año. No asegura una fecha.
2. En un ordenador, entra en [developer.apple.com/account](https://developer.apple.com/account). En *Membership details* está el **Team ID**: mándalo.
3. *Certificates, Identifiers & Profiles* → *Identifiers* → **+** → **Pass Type IDs**. Descripción: `Tarjeta Suhail`. Identificador: `pass.com.clubsuhail.tarjeta`. **Register**.
4. *Certificates* → **+** → **Pass Type ID Certificate**. Elige ese identificador, sube el `suhail.certSigningRequest` que te habrán mandado y toca **Download**. Manda el `pass.cer` que se baja.

**Quien programe**, con openssl y sin un Mac. Antes del paso 4, la clave y la solicitud:

```
openssl req -new -newkey rsa:2048 -nodes -keyout suhail.key -out suhail.certSigningRequest -subj "/CN=Suhail/C=ES"
```

`suhail.key` se pega en Supabase en ese momento. Si se pierde, hay que empezar por otra solicitud.

Después, con `pass.cer` y con el intermedio **Worldwide Developer Relations - G4** (`AppleWWDRCAG4.cer`, en [apple.com/certificateauthority](https://www.apple.com/certificateauthority/)):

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

**El certificado caduca:** la fecha sale en la web de Apple, y suele ser al año. Apúntala en el calendario. Las tarjetas guardadas siguen valiendo, pero no se pueden hacer nuevas. Unos días antes se repiten la solicitud y el paso 4, con el mismo identificador, y se cambian a la vez `APPLE_CERTIFICADO` y `APPLE_CLAVE`.

## Google (gratis, pero la revisa)

**Tú:**

1. En [pay.google.com/business/console](https://pay.google.com/business/console) abre la cuenta de la tienda, entra en **Google Wallet API** y manda el **Issuer ID**.
2. En [console.cloud.google.com](https://console.cloud.google.com) crea un proyecto y activa **Google Wallet API**. En *IAM & Admin → Service Accounts* crea una cuenta, `tarjetas`; en *Keys → Add key → JSON* se baja un archivo. **Ese archivo es la clave:** ábrelo, copia todo y pégalo tú en Supabase.
3. En la primera web, *Users*: invita el correo de esa cuenta (acaba en `gserviceaccount.com`) como *Developer*.
4. Al principio solo la guardan las cuentas que apuntes en *Set up test accounts*, y sale «[TEST ONLY]». Cuando esté probada, rellena los datos del negocio y pide la publicación (*Request publishing access*). Piden fotos de la tarjeta en un móvil.

| Secreto en Supabase | Qué se pega |
|---|---|
| `GOOGLE_EMISOR` | El Issuer ID |
| `GOOGLE_CLAVE` | El archivo `.json` entero |
| `GOOGLE_CORREO` | Nada, si has pegado el archivo entero: ya lo lleva. Si has pegado solo la clave, el correo de esa cuenta |

La primera tarjeta que se guarda de cada tienda crea su modelo en Google. Desde entonces su logo, su color y sus textos se cambian en la consola de Google, no aquí. El logo que va es el de la web, de 512 px. Google lo quiere de 660 o más: se cambia allí por el `icon-only.png` de `app-movil/iconos` (1024 px).

## Encenderla

1. **Despliega** la función, con sus cinco archivos `.ts` y **sin «Verify JWT»**: se abre con un enlace, y un enlace no lleva claves. Con la CLI, `supabase functions deploy cartera --no-verify-jwt`.
2. **Pon los secretos** de esa cartera.
3. **Pruébala antes de que la vea nadie.** Abre en el móvil `https://TU-PROYECTO.supabase.co/functions/v1/cartera?en=apple&n=NUMERO&de=Ana` (o `en=google`), con el número de una tarjeta de verdad.
   - Sale «Añadir», con el logo, el nombre y el QR. Guárdala.
   - Pásala por el lector del kiosco (Kebab) y de la caja (súper). Es lo que importa. Si el de la caja no lee el QR, en `comun.ts`, en la línea del súper, cambia `codigo: "qr"` por `codigo: "barras"`: son las de sus tarjetas de plástico.
   - Guárdala otra vez: no sale repetida.
4. **Baja los botones oficiales**, en español. Sin ellos el botón no se ve. No se dibujan, ni se pintan, ni se estiran:
   - Apple: [su guía](https://developer.apple.com/wallet/add-to-apple-wallet-guidelines/), *Download badge files*. Se guarda como `web/img/wallet-apple.svg`. Solo se puede usar con la cuenta en regla.
   - Google: [la suya](https://developers.google.com/wallet/generic/resources/brand-guidelines). Se guarda como `web/img/wallet-google.svg`.
5. **Enciéndela** en `web/js/config.js`, con `true` solo en la que esté lista: `wallet: { apple: true, google: false }`. Y publica la web. El botón oficial sale en el iPhone o en Android, y el de la foto se queda debajo.

Para apagarla, `false` otra vez. Las tarjetas guardadas siguen en los móviles.

**Si algo falla,** el cliente lee «Ahora no se puede» y a los 8 segundos vuelve a su tarjeta, en la app. La causa sale en Supabase, en *Edge Functions → cartera → Logs*: qué secreto falta, si la clave no es la de ese certificado o si ha caducado.

## Qué está probado y qué no

`python3 tests/test_cartera.py` la pone en marcha con certificados hechos en el momento: el archivo está bien, openssl da por buena la firma de Apple y la de Google, y los datos malos no pasan.

**No se ha podido probar:** un iPhone ni un Android de verdad, las cuentas de verdad, ni el lector del kiosco. Por eso el paso 3 va antes que el 5.

## Cambiar algo

- Los textos y los colores, en `comun.ts` y `apple.ts`. Los logos, en `imagenes.ts`, que se hace con `imagenes.py`.
- Lo que pide cada una: [Apple](https://developer.apple.com/documentation/walletpasses) y [Google](https://developers.google.com/wallet/retail/loyalty-cards).
