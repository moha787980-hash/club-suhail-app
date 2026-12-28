# Las dos apps en la App Store

Las apps, las capturas, los textos y la subida están listos. Falta la cuenta de Apple, que la abre el dueño, o el encargado con su permiso. Con la cuenta abierta queda: pegar tres datos en GitHub, crear las dos fichas y tocar un botón. Mirado en las páginas de Apple y de GitHub el 28-12-2026.

Los pasos 2 a 9 se hacen mejor en el ordenador. Los botones van con su nombre en inglés, el que usa la ayuda de Apple. App Store Connect sale en el idioma del navegador: si te sale en español, cada botón está en el mismo sitio con el nombre traducido.

## 1. Abrir la cuenta de Apple

Cuesta 99 dólares al año y se renueva sola. Vale para las dos apps y para la tarjeta en la cartera del iPhone (Wallet). Hay dos formas. **Mejor la de la empresa, aunque tarde más:** Apple quiere que la app de un negocio la mande el negocio. Si la manda una persona, la puede rechazar (norma 5.2.1), y a veces no le basta con un papel firmado.

| | A nombre de la empresa | A nombre de una persona |
|---|---|---|
| Qué sale en la App Store como vendedor | Carnicerías Suhail SL | Su nombre y apellidos |
| Quién la abre | El dueño, o un empleado con su permiso para firmar. Si no es el dueño, Apple pide a quién preguntárselo | Esa persona |
| Qué pide Apple | DNI o pasaporte, el iPhone, el número D-U-N-S de la empresa, su web (`clubsuhail.com`) y un correo que acabe en el dominio de la empresa (por ejemplo, `@clubsuhail.com`; uno de Gmail no vale) | DNI o pasaporte y el iPhone |
| Cuánto tarda | Hasta 7 días laborables si hay que pedir el D-U-N-S, y lo que tarde Apple en comprobar la empresa | Lo más corto |

El **D-U-N-S** es un número gratis que identifica a la empresa. En [esta página de Apple](https://developer.apple.com/enroll/duns-lookup/) se mira si ya lo tiene y, si no, se pide. Pon el nombre de la empresa, no el de la tienda.

En el iPhone, siempre con el mismo aparato:

1. Baja la app **Apple Developer** y toca la pestaña **Account**.
2. Entra con tu Apple Account. Tiene que tener puesta la verificación en dos pasos.
3. **Enroll Now** → **Continue** → foto del documento.
4. Elige la empresa y pon sus datos. Apple la comprueba y te manda un correo.
5. En la misma app: **Account** → **Continue Your Enrollment** → **Agree** → **Subscribe**.

A nombre de una persona, en el punto 4 es **Individual** → **Agree** → **Subscribe**, y ya está. Esa cuenta solo se puede pasar después a la empresa si la abrió quien la fundó.

Las dos apps salen con el mismo vendedor. Si el dueño del Kebab es otro, ten a mano un papel suyo que te deje usar el nombre y el logo. Si a Apple no le vale, tendrá que abrir él su propia cuenta.

## 2. El contrato y los datos del negocio

En [appstoreconnect.apple.com](https://appstoreconnect.apple.com), arriba, **Business** → pestaña **Agreements**.

1. Si sale un contrato por aceptar, acéptalo: sin eso no deja crear las fichas. El de **Paid Apps** no hace falta, porque las dos apps son gratis.
2. Más abajo, en **Compliance**, al lado de **Digital Services Act**: **Complete Compliance Requirements**.
3. Elige **This is a trader account**. Pon el teléfono y el correo de la tienda, y la dirección si te la pide (con cuenta de empresa sale sola) → **Next**.
4. Escribe los códigos que te llegan al correo y al teléfono. Si el teléfono es fijo y no recibe códigos, pide ahí mismo la comprobación a mano (**manual verification**).
5. Sube un papel con el nombre y la dirección del negocio → **Next** → **Confirm**.

Es obligatorio en la Unión Europea. **Esa dirección, ese teléfono y ese correo los ve todo el mundo** en la ficha de las dos apps: pon los de la tienda, no los tuyos. También te pide la cuenta del banco del negocio.

## 3. La llave, y pegarla en GitHub

En App Store Connect:

1. Arriba, **Users and Access** → pestaña **Integrations**.
2. Solo la primera vez: **Request Access** → marca la casilla → **Submit**. Si Apple tarda en darlo, sigue otro día.
3. **Team Keys** → **Generate API Key**.
4. En el nombre pon `GitHub`. En **Access**, elige **Admin** → **Generate**. Con menos que Admin, Apple no deja firmar.
5. **Download API Key**. Baja un archivo que acaba en `.p8`. Solo se puede bajar una vez.

Deja esa página abierta. En otra pestaña, en GitHub: **Settings** → **Secrets and variables** → **Actions** ([ir directo](../../../settings/secrets/actions)). Toca **New repository secret** tres veces, una por fila:

| Name | Secret |
|---|---|
| `APPLE_KEY_P8` | El archivo `.p8` entero. Ábrelo con el Bloc de notas, `Ctrl` + `A`, `Ctrl` + `C`, y pégalo aquí |
| `APPLE_KEY_ID` | Son 10 letras y números. En la lista de llaves, pon el ratón encima de la tuya y toca **Copy Key ID** |
| `APPLE_ISSUER_ID` | Es largo y con guiones. Está encima de la lista de llaves, con el botón **Copy** |

Cada vez, acaba con **Add secret**. Después borra el `.p8` del ordenador: ya no hace falta.

**Esa llave manda en tu cuenta de Apple. No la mandes nunca por el chat ni la subas a este proyecto, que es público.** Si la ve alguien: **Edit** → marca la llave → **Revoke Key**, haz otra y cambia los tres secretos.

## 4. El botón, por primera vez

1. En GitHub, pestaña **Actions**. A la izquierda, **Subir a la App Store** ([ir directo](../../../actions/workflows/app-store.yml)).
2. **Run workflow** → **supermercado** → **Run workflow**, el verde.

Esta primera vez sale en rojo y dice que falta la ficha. Está bien: ya ha apuntado las dos apps en Apple, y eso hacía falta para el paso 5.

## 5. Crear las dos fichas

En App Store Connect, **Apps** → **(+)** → **New App**. Una vez para cada una:

| | Supermercado | Kebab |
|---|---|---|
| Platforms | iOS | iOS |
| Name | Club Suhail Supermercado | Kebab Suhail |
| Primary Language | Spanish (Spain) | Spanish (Spain) |
| Bundle ID | `es.suhail.club` | `es.suhail.kebab` |
| SKU | `suhail-club` | `suhail-kebab` |
| User Access | Full Access | Full Access |

Acaba con **Create**.

- Si dice que el nombre está cogido: `Club Suhail Fuengirola` o `Kebab Suhail Fuengirola`.
- Si sale **Company Name**, es el nombre que se verá debajo de las apps y no se puede cambiar después. Pon el de la empresa, igual que en la cuenta.

## 6. Subir las dos apps

El mismo botón del paso 4, una vez para cada app. Cuando sale en verde, la app está en Apple. Apple la repasa y te avisa por correo cuando está lista (**Complete**).

Si sale en rojo, toca el trabajo: en su primera página pone en español qué falta. Si lo único que pone está en inglés y dice **not acquired by Runner**, GitHub no tenía un Mac libre: prueba otra vez más tarde.

La del Kebab se para hasta que estén publicados los datos de su dueño en la privacidad, las condiciones y la ayuda.

## 7. Probarla en tu iPhone

No es obligatorio, pero es la app de verdad antes de que la vea nadie.

1. En el iPhone, baja la app **TestFlight**.
2. En App Store Connect, **Apps** → la app → pestaña **TestFlight** → **(+)** al lado de **Internal Testing**.
3. En el nombre pon `Tienda`, marca **Enable automatic distribution** → **Create**.
4. **Invite Testers** → márcate a ti → **Add**.
5. Abre en el iPhone el correo que te llega e instálala.

Si no te sale ninguna: **Add Builds** → elige la subida → **Next** → **Add**.

## 8. Rellenar cada ficha

En **Apps**, entra en la app. Todo está en la columna de la izquierda. Los textos están más abajo, para copiar y pegar: los del [Supermercado](#textos-del-supermercado) y los del [Kebab](#textos-del-kebab).

### 1.0 Prepare for Submission

1. Baja las capturas: en GitHub, **Code** → **Download ZIP** ([ir directo](../../../archive/refs/heads/main.zip)). Están dentro, en `app-movil/capturas/supermercado` y `app-movil/capturas/kebab`.
2. En **Product Page Information** → **App Previews and Screenshots**, pestaña del iPhone grande (**Dynamic Island, large display**): arrastra de la `1.png` a la `5.png`, en ese orden. La carpeta `sin-euros` no se sube: es el repuesto del paso 10.
3. Pestaña del mediano (**Dynamic Island, medium display**): las cinco de la carpeta `mediano`. Es la medida que Apple pide siempre. Si no ves la pestaña: **View All Sizes in Media Manager**.
4. Pega **Promotional Text**, **Description**, **Keywords**, **Support URL** y **Copyright**. **Marketing URL** se queda vacío.
5. En **App Review Information**, quita la marca de **Sign-in required**. Pon tu nombre, tu correo y tu teléfono, que empiece por `+34`: solo los ve Apple. Pega las **Notes**.
6. En **App Store Version Release**: **Automatically release this version** la publica en cuanto Apple la acepte. Si quieres elegir tú el día, **Manually release this version**.
7. **Save**.

### App Information

1. **Subtitle**: el de los textos.
2. **Category**: **Shopping** en el Supermercado y **Food & Drink** en el Kebab.
3. **Content Rights**: di que **sí** hay contenido de otros y que tienes permiso para usarlo. Es por las fotos de los productos, que llevan sus marcas. Si no puedes usar la foto de alguna oferta, cámbiala antes.
4. **Age Ratings** → **Set Up Age Ratings**. A todo, **No** o **None**. Al final, **Not Applicable** → **Save**. Sale 4+.
5. Si sale **Digital Goods and Services**: **Get Started** → **No** → **Next** → **Save**.
6. **Save**.

La edad es 4+ porque las ofertas y la carta las puede mirar cualquiera. Los 18 años del Supermercado y los 15 del Kebab son para abrir la cuenta. Si Apple pide subirla: **Edit** → **Override to Higher Age Rating**, 18+ en el Supermercado y 16+ en el Kebab.

### App Privacy

1. **Privacy Policy** → **Edit** → pega la dirección → **Save**.
2. **Get Started** → **Yes, we collect data from this app** → **Next**.
3. Marca los datos de esta tabla → **Save**.
4. Toca cada dato y contesta lo que pone su fila → **Save**. En todos, a si se usa para seguir a la gente (**tracking**): **No**.
5. **Publish** → **Publish**.

| Apartado | Dato | Para qué se usa | Unido a la persona | Apps |
|---|---|---|---|---|
| Contact Info | Name | App Functionality | Sí | Las dos |
| Contact Info | Phone Number | App Functionality, Developer’s Advertising or Marketing | Sí | Las dos |
| Identifiers | User ID | App Functionality | Sí | Las dos |
| Identifiers | Device ID | App Functionality | Sí | Las dos |
| Purchases | Purchase History | App Functionality, Product Personalization | Sí | Solo el Supermercado |
| Usage Data | Product Interaction | Analytics | No | Las dos |
| Other Data | Other Data Types | App Functionality, Product Personalization | Sí | Las dos |

Es lo mismo que dicen las páginas de privacidad: el número de la tarjeta es **User ID**; la dirección IP y el tipo de móvil, que se guardan para proteger las cuentas, **Device ID**; el día y el mes del cumpleaños, **Other Data Types**; y las veces que se ve una oferta, sin saber quién la ve, **Product Interaction**. En el Kebab las compras las guarda el kiosco, no la app.

### Pricing and Availability

1. **Add Pricing** → **Spain** → precio 0 → **Next** → **Next** → **Confirm**.
2. **Set Up Availability** → **Specific Countries or Regions** → **Spain** → **Next** → **Confirm**.

Quien tiene el iPhone con la cuenta de otro país solo ve las apps de ese país. Si quieres que la bajen también los vecinos y turistas de fuera, marca sus países (Reino Unido, Marruecos, Francia…). Se puede cambiar cuando quieras.

## 9. Mandarla a revisar

1. En la ficha, **1.0 Prepare for Submission** → **Build** → **(+)** → elige la subida → **Done** → **Save**.
2. Arriba, **Add for Review** → **Submit for Review**.

Apple contesta por correo.

Antes de mandar la del Kebab, mira las tres cosas:

- Los datos de su dueño están puestos y su web, publicada.
- En Gestión, **Tarjetas**, «La tarjeta en el móvil» dice **La da la app** y quedan números por dar. Quien revisa se hace una tarjeta: sin números, no podría y la rechazarían. Si al final la da el kiosco, no la mandes todavía: hay que cambiar antes las capturas 3 y 4, los textos y las notas.
- Los puntos ya funcionan en el kiosco.

## 10. Si Apple pone pegas

La ficha avisa arriba: toca el aviso → **Resolve** → **Reply to App Review** → escribe → **Reply**.

| Qué dice | Qué se hace |
|---|---|
| Que es solo una web (4.2) o que las dos apps son la misma (4.3) | Contesta con los dos últimos apartados de las notas |
| Que no puede probar el código en la caja o en el kiosco (2.1) | Graba un vídeo corto pasando el móvil por el lector y mándalo con **Attach File** |
| Que las capturas llevan precios en la frase (2.3.7) | Ya está hecha la de repuesto, en la carpeta `sin-euros`: la `1` del Supermercado y la `3` del Kebab. Cambia solo esa. La del iPhone mediano está en `sin-euros/mediano` |
| Que el vendedor no es el dueño del nombre o del logo (5.2.1) | Manda con **Attach File** el papel del dueño. Si no le vale, la app tiene que salir con la cuenta de ese negocio, como en el paso 1 |
| Que pide datos de más (5.1.1) | Contesta con el apartado **WHY THE APP ASKS** de las notas |
| Que la edad tiene que ser mayor (2.3.6) | **Override to Higher Age Rating**, como en el paso 8 |

## 11. Cuando haya una versión nueva

Las ofertas, los precios y la carta cambian solos, sin subir nada. Solo hace falta cuando cambia la app por dentro.

1. En la ficha, **(+)** al lado de **iOS App** → un número más alto, por ejemplo `1.1` → **Create**.
2. En **What’s New in This Version**, una frase con lo nuevo.
3. El botón de GitHub, como en el paso 6.
4. **Build** → **(+)**, y a revisar, como en el paso 9.

## Textos del Supermercado

**Name**

```text
Club Suhail Supermercado
```

**Subtitle**

```text
Tu tarjeta, puntos y ofertas
```

**Promotional Text**

```text
Por cada 50 € de compra, 1 € de descuento. Crea tu cuenta con tu nombre y tu teléfono y enseña tu código al pagar en nuestra tienda de Fuengirola.
```

**Description**

```text
Tu tarjeta de Supermercado Suhail, en el móvil. Enseña tu código al pagar en nuestra tienda de Fuengirola y suma puntos: por cada 50 € de compra, 1 € de descuento.

Con la app puedes:
- Llevar tu tarjeta siempre encima y enseñarla en la caja, también sin internet.
- Ver tus puntos y lo que valen.
- Mirar las ofertas de la tienda, con su foto y su precio.
- Ver tus tickets y lo que compraste en cada uno.
- Usar tus cupones y tus premios.
- Hacer tu lista de la compra.

Para ver las ofertas y sumar puntos, crea tu cuenta con tu nombre y tu teléfono, sin contraseñas. Hay que tener 18 años o más. La puedes borrar desde la app cuando quieras.

Supermercado Suhail
Av. Conde San Isidro, 47, 29640 Fuengirola (Málaga)
```

**Keywords**

```text
fuengirola,malaga,descuentos,cupones,compra,lista,tickets,fidelidad,socio,ahorro,alimentacion,tienda
```

**Support URL**

```text
https://clubsuhail.com/ayuda-supermercado.html
```

**Privacy Policy URL**

```text
https://clubsuhail.com/privacidad-supermercado.html
```

**Copyright**

```text
2026 Carnicerías Suhail SL
```

**Notes**

```text
Club Suhail Supermercado is the loyalty card app of our supermarket in Fuengirola (Málaga, Spain). The app is in Spanish. It sells nothing and takes no payments: customers shop and pay in the store.

NO LOGIN NEEDED
The rewards, the points rules and the store information can be seen without an account: on the first screen, tap "Ahora no". The offers need an account, because they are a benefit of the loyalty club.

HOW TO CREATE A TEST ACCOUNT (no password, no SMS, no e-mail)
1. On the first screen, tap "Crear mi cuenta".
2. Nombre: App Review. Teléfono móvil: 999 and any six digits, for example 999 123 456. If the app says that the number already has an account, use six other digits.
3. Tick the first box, "Tengo 18 años o más y acepto las condiciones del club" (I am 18 or older and I accept the terms), and tap "Crear mi cuenta".
4. Tap "Ver mi código" (Show my code).

WHY THE APP ASKS FOR A NAME AND A PHONE NUMBER
Only for the card, and only from customers who want one. The name is on the card. The phone number, with the last four digits of the card, opens the account again on another phone. Offers by WhatsApp are optional: that box is not ticked.

HOW THE CODE IS USED IN THE STORE
The tab "Mi código" shows a QR code and a bar code. The customer shows it before paying and the cashier scans it. Every 50 euros spent give 1 euro off a later purchase. Points, receipts ("Tickets") and rewards ("Premios") come from purchases in the store, so a new account starts at 0.

HOW TO DELETE THE ACCOUNT
Tap the person icon at the top right, then "Borrar mi cuenta", and confirm with "Borrar mi cuenta".

WHAT THE APP DOES ON THE IPHONE
All the screens are inside the app. The card and the shopping list work without a connection, and the screen goes to full brightness while the code is shown, so that the scanner can read it. The app asks for no permissions. It has no third-party ads and no tracking.

OUR OTHER APP
Kebab Suhail (es.suhail.kebab) is not a version of this app. It is for our kebab restaurant, with its own menu, its own card and its own customers.
```

## Textos del Kebab

**Name**

```text
Kebab Suhail
```

**Subtitle**

```text
Carta con fotos y tu tarjeta
```

**Promotional Text**

```text
Mira la carta con fotos, prepara tu pedido con calma y pásalo tú en el kiosco del local. Con tu tarjeta, cada 10 €, 1 € para ti.
```

**Description**

```text
La carta de Kebab Suhail, en Fuengirola, con sus fotos y sus precios. Elige con calma en el móvil y pide tú en el kiosco del local.

Con la app puedes:
- Mirar toda la carta: packs, menús, kebabs, box, tacos y hamburguesas.
- Dejar tu pedido preparado, a tu gusto, y tenerlo delante cuando estés en el kiosco.
- Llevar tu tarjeta en el móvil y pasarla por el lector del kiosco: cada 10 €, 1 € para ti.
- Ver las ofertas del momento.
- Repetir lo que pediste otro día.

La app no manda pedidos ni cobra: pides y pagas tú en el kiosco. El precio final es el del kiosco.

La carta se ve sin cuenta. Para hacerte la tarjeta hay que tener 15 años o más. La cuenta la puedes borrar desde la app cuando quieras.

Kebab Suhail
C/ Jacinto Benavente, 10, 29640 Fuengirola (Málaga)
```

**Keywords**

```text
fuengirola,malaga,durum,rollo,pita,hamburguesa,menu,packs,tacos,alitas,patatas,puntos,comida,kiosco
```

**Support URL**

```text
https://clubsuhail.com/ayuda-kebab.html
```

**Privacy Policy URL**

```text
https://clubsuhail.com/privacidad-kebab.html
```

**Copyright**: el año y el nombre del dueño del Kebab, por ejemplo `2027 Nombre SL`.

**Notes**

```text
Kebab Suhail is the app of our kebab restaurant in Fuengirola (Málaga, Spain). The app is in Spanish. It does not send orders and takes no payments: customers order and pay by themselves at the self-service kiosk in the restaurant.

NO LOGIN NEEDED
The whole menu can be seen without an account, in the tab "Carta".

HOW TO CREATE A TEST ACCOUNT (no password, no SMS, no e-mail)
1. Open the tab "Mi tarjeta".
2. Nombre: App Review. Teléfono móvil: 999 and any six digits, for example 999 123 456. If the app says that the number already has an account, use six other digits.
3. Tick the first box, "Tengo 15 años o más y acepto las condiciones" (I am 15 or older and I accept the terms), and tap "Crear mi tarjeta".
4. Tap "Ver mi código" (Show my code).

WHY THE APP ASKS FOR A NAME AND A PHONE NUMBER
Only for the card, and only from customers who want one. The name is on the card. The phone number, with the last four digits of the card, opens the account again on another phone. Offers by WhatsApp are optional: that box is not ticked.

HOW IT IS USED IN THE RESTAURANT
1. In "Carta", open a dish, choose its options and tap "Añadir" (Add). While a choice is missing, the button says "Falta elegir".
2. Tap the red bar "Mi pedido". It is only a list, kept on the phone.
3. Tap "Ya estoy en el kiosco" (I am at the kiosk). The screen shows the QR code of the card and the list of dishes.
4. The customer holds the QR code to the reader of the kiosk, taps the same dishes on the kiosk and pays there. Every 10 euros give 1 euro. The kiosk keeps the points, so the app does not show them.
5. "Ya he pedido" (I have ordered) clears the list.

CAMERA
It is only used to read the QR code of a plastic card that the customer already has: "Mi tarjeta", "Ya tengo una de plástico", "Escanear el QR de la tarjeta". The number can also be typed.

HOW TO DELETE THE ACCOUNT
In the tab "Mi cuenta", tap "Borrar mi cuenta" and confirm with "Borrar mi cuenta".

WHAT THE APP DOES ON THE IPHONE
All the screens are inside the app. The menu, the list and the card work without a connection, and the screen goes to full brightness while the code is shown, so that the kiosk can read it. It has no third-party ads and no tracking. Home delivery is not part of the app: that button opens Glovo.

OUR OTHER APP
Club Suhail Supermercado (es.suhail.club) is not a version of this app. It is the loyalty card of our supermarket, with its own offers, its own card and its own customers.
```

## Para quien toque el código

- El trabajo es `.github/workflows/app-store.yml`. El botón solo sale en GitHub cuando ese archivo está en la rama `main`. Con **Ensayo** marcado lo hace todo menos firmar y subir, y no necesita la llave: pasa uno de cada app en cuanto esté en `main`, sin esperar a la cuenta de Apple.
- `apple.mjs` pregunta a Apple y apunta los identificadores. `preparar.mjs` hace el proyecto y le mete `iphone.js`, que se encarga de la zona de la hora. `subir.sh` compila, firma y sube. `revisa.py` repasa la app compilada. Si algo no está bien, se paran con un aviso en español.
- La versión sale de la ficha y el número de subida, del propio trabajo: no hay que tocar nada.
- Si el trabajo pide `APPLE_TEAM_ID`, es un cuarto secreto: el **Team ID** de [developer.apple.com/account](https://developer.apple.com/account).
- Capturas: `node app-movil/capturas/hacer.cjs supermercado` (o `kebab`), con la base de pruebas encendida. Salen de la app de verdad con una clienta inventada. Enseñan las ofertas y los precios de ese día: si cambian mucho, se repiten y se suben con la versión siguiente. En `sin-euros/` queda la de repuesto del paso 10.
- Desde abril de 2027 Apple pide también capturas del iPhone Duo (1398 × 2034 y 2007 × 2853), pero solo a las apps hechas con el SDK de iOS 27.1 o más nuevo. Con Xcode 26 no hacen falta.
- `tests/test_appstore.py` cuenta los textos de esta guía y comprueba las capturas, los iconos y que los datos declarados sean los del manifiesto de privacidad.
- La app se recorre en iPhones simulados con **Actions** → **Probar en iPhone**.

De dónde sale cada cosa:

| Qué | Página de Apple |
|---|---|
| Xcode 26 y SDK de iOS 26 desde el 28-4-2026, y la app para iOS 13 o más nuevo desde el 9-9-2026. Aquí, Xcode 26 y desde iOS 15 | [Requisitos](https://developer.apple.com/news/upcoming-requirements/) |
| La ficha tiene que existir antes de subir la app, y el identificador, antes de la ficha | [Crear la ficha](https://developer.apple.com/help/app-store-connect/create-an-app-record/add-a-new-app), [subir](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds/) |
| El método de exportar se llama `app-store-connect` (antes, `app-store`) y Xcode firma en la nube de Apple con la llave | [Xcode 15](https://developer.apple.com/documentation/xcode-release-notes/xcode-15-release-notes), [Xcode 13](https://developer.apple.com/documentation/xcode-release-notes/xcode-13-release-notes) |
| La llave tiene que ser de equipo y Admin | [Llaves](https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-api/), [papeles](https://developer.apple.com/documentation/appstoreconnectapi/userrole) |
| Manifiesto de privacidad y API que piden motivo. Nuestra app no usa ninguna | [Manifiesto](https://developer.apple.com/documentation/bundleresources/privacy-manifest-files), [TN3181](https://developer.apple.com/documentation/technotes/tn3181-debugging-invalid-privacy-manifest) |
| Qué es cada dato de App Privacy | [Datos](https://developer.apple.com/app-store/app-privacy-details/), [cómo se contesta](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy/) |
| No lleva cifrado propio, y ya va dicho en la app | [Cifrado](https://developer.apple.com/documentation/security/complying-with-encryption-export-regulations) |
| Medidas de las capturas y cómo se suben | [Medidas](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications), [subirlas](https://developer.apple.com/help/app-store-connect/manage-app-information/upload-app-previews-and-screenshots/) |
| Límites de los textos y las notas | [Versión](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information), [app](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information) |
| Edad | [Cómo se pone](https://developer.apple.com/help/app-store-connect/manage-app-information/set-an-app-age-rating), [valores](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions) |
| Precio y países | [Precio](https://developer.apple.com/help/app-store-connect/manage-app-pricing/set-a-price/), [países](https://developer.apple.com/help/app-store-connect/manage-your-apps-availability/manage-availability-for-your-app-on-the-app-store/) |
| Datos del negocio en la Unión Europea | [Comerciantes](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements/) |
| Abrir la cuenta, y que solo quien fundó la empresa puede pasar a ella la suya | [Qué pide](https://developer.apple.com/help/account/membership/program-enrollment/), [desde el iPhone](https://developer.apple.com/support/app-account/), [D-U-N-S](https://developer.apple.com/help/account/membership/D-U-N-S/), [de persona a empresa](https://developer.apple.com/help/account/membership/updating-your-account-information/) |
| Probar, mandar a revisar y publicar | [TestFlight](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers/), [elegir la subida](https://developer.apple.com/help/app-store-connect/manage-builds/choose-a-build-to-submit/), [revisar](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-an-app/), [contestar](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/reply-to-app-review-messages/), [versión nueva](https://developer.apple.com/help/app-store-connect/update-your-app/create-a-new-version/) |
| Normas de la revisión | [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) |

Los secretos y el botón de GitHub: [secretos](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets), [ponerlo en marcha a mano](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow).
