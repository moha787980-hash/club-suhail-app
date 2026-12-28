# Las dos apps en Google Play

La app del Supermercado, la roja, está hecha y firmada. Falta la cuenta de Google, que solo la puede abrir el encargado, y rellenar la ficha copiando lo que pone aquí. La del Kebab está preparada igual, pero **no se sube hasta que el encargado confirme lo del kiosco** ([punto 10](#10-el-kebab-cuando-esté-confirmado)). Mirado en las páginas de Google el 28-12-2026.

Se hace mejor en un ordenador. Play Console es la página de Google donde se suben las apps. Los botones van en español y, entre paréntesis, en inglés, por si te sale así. Donde pone «mándanoslo», es por el chat: lo de la web lo hacemos nosotros.

**Empieza hoy por el número D-U-N-S: es lo que más tarda.**

## 1. Lo que solo puedes hacer tú

### 1.1 El número D-U-N-S

Son 9 cifras que identifican a la empresa. Es gratis, lo piden Google y Apple, y el mismo vale para los dos.

1. Entra en [el buscador de Apple](https://developer.apple.com/enroll/duns-lookup/) con tu cuenta de Apple.
2. Escribe los datos como salen en los papeles de la empresa: `Carnicerías Suhail SL` y la dirección de la sede.
3. Si sale en la lista, ya tiene número: pídelo. Si no sale, solicítalo ahí mismo.

Apple dice que tarda hasta 5 días laborables. Google, que puede llegar a 30. Te pueden llamar para comprobar los datos: ten a mano los papeles de la empresa.

En España lo da también Informa, que es a quien manda Google: [numero-duns.informa.es](https://numero-duns.informa.es), gratis en 10 a 14 días, o eInforma.com, en el momento, por 9 € más IVA. No pagues más a nadie: Google avisa de que hay quien cobra caro por algo que es gratis.

Guarda el número, el nombre y la dirección **tal como los tengan allí**: en Google hay que escribirlos iguales.

### 1.2 Un correo que acabe en @clubsuhail.com

Google pide que el correo con el que habla con la empresa acabe como su web, y que no sea el mismo con el que entras. Apple pide lo mismo. Ese correo no sale en la ficha: los clientes ven el de siempre, el de Gmail.

Se crea en la página donde se compró el nombre clubsuhail.com. Dinos cuál es y te decimos los pasos.

### 1.3 Los papeles y la tarjeta

- El DNI, el pasaporte, el carné de conducir o la tarjeta de residencia de quien puede firmar por la empresa. En vigor, foto en color del original y sin tapar nada.
- Un papel de la empresa: el del NIF, el del IVA o un certificado del Registro Mercantil.
- Una tarjeta Visa, Mastercard o American Express que no sea de prepago. Son 25 dólares, una sola vez.

El nombre y la dirección tienen que ser los mismos en los papeles, en el D-U-N-S y en Google. Si no coinciden, arréglalo antes: si los datos no valen, los 25 dólares no se devuelven.

### 1.4 Abrir la cuenta

1. Entra en [play.google.com/apps/publish/signup](https://play.google.com/apps/publish/signup) con la cuenta de Google de la tienda, la de supermercadosuhail@gmail.com.
2. Elige cuenta de **organización** (organization), no personal. Con la personal saldría tu nombre y harían falta 12 personas probando la app 14 días seguidos.
3. Si pide un perfil de pagos, crea uno nuevo, de empresa, con el número D-U-N-S.
4. Rellena las casillas con esta tabla. Pueden salir en otro orden.
5. Acepta el **Acuerdo de Distribución para Desarrolladores** (Developer Distribution Agreement) y paga.

| Casilla | Qué pones | ¿Lo ve la gente? |
|---|---|---|
| Nombre del desarrollador (Developer name) | `Supermercado Suhail` | Sí |
| Nombre y dirección de la empresa | Los del D-U-N-S, iguales | Sí |
| Número D-U-N-S | El tuyo | Sí |
| Tipo y tamaño de la organización | Lo que más se parezca, y cuántos trabajáis | No |
| Teléfono de la organización | `+34952587292` | No |
| Web de la organización | `https://clubsuhail.com/` | No |
| Contacto: nombre, correo y teléfono | Tú, el correo de @clubsuhail.com y tu móvil | No, solo Google |
| Correo del desarrollador (Developer email) | `supermercadosuhail@gmail.com` | Sí |
| Teléfono del desarrollador (Developer phone) | `+34952587292` | Sí |

Pon ese nombre de desarrollador y no otro: es el que sale en la página de borrar la cuenta, y Google mira que coincida.

### 1.5 Demostrar que clubsuhail.com es vuestra

1. Entra en [Search Console](https://search.google.com/search-console/welcome) con la misma cuenta de Google.
2. En **Prefijo de URL** (URL prefix) escribe `https://clubsuhail.com/` y sigue.
3. Elige **Subida de archivos HTML** (HTML file upload) y descarga el archivo.
4. Mándanoslo sin cambiarle el nombre. Lo ponemos en la web y te avisamos.
5. Vuelve a esa página y toca **Verificar** (Verify).
6. En Play Console, **Gestionar cuenta** → **Información de la cuenta** (Manage account → Account details), pide que comprueben la web. Con la misma cuenta de Google se aprueba sola.

El archivo se queda en la web para siempre. Si se quita, la web deja de contar como vuestra.

### 1.6 El correo, el teléfono y decir que sois un negocio

Se hace cuando Google haya aprobado los papeles y la web, y en la tienda, al lado del teléfono fijo. En **Gestionar cuenta** → **Información de la cuenta**:

1. Pestaña **Datos de contacto** (Contact details). En cada correo, **Verificar dirección de correo** (Verify email address) → escribe el código que llega → **Verificar** (Verify).
2. En cada teléfono, **Verificar número de teléfono** (Verify phone number) → escribe el código → **Verificar**. En el 952 elige antes **llamada de voz** (voice call): un fijo no recibe mensajes.
3. Pestaña **Información sobre ti** (About you): di que la empresa es **operador** (trader). Así llama Google a quien vende como negocio. Es obligatorio.

## 2. Crear la app

En Play Console, **Crear aplicación** (Create app):

| Casilla | Qué pones |
|---|---|
| Nombre de la aplicación | `Club Suhail Supermercado` |
| Nombre de paquete | `es.suhail.club` |
| Idioma predeterminado | Español (España) |
| Aplicación o juego | Aplicación (App) |
| Sin coste o de pago | Sin coste (Free) |
| Correo | `supermercadosuhail@gmail.com` |
| Declaraciones | Marca todas: las normas de Google, las leyes de exportación de EE. UU. y la firma de aplicaciones de Play |

Acaba con **Crear aplicación**. El nombre de paquete no se puede cambiar nunca. El nombre de la app, sí.

## 3. Subirla, solo para vosotros

Primero va a la prueba interna: solo la ven las personas que tú pongas. Se hace antes de rellenar nada más. Hace falta un móvil Android con su cuenta de Google; vale el de un compañero.

1. **Probar y publicar** → **Pruebas** → **Prueba interna** (Test and release → Testing → Internal testing).
2. Pestaña **Testers** → **Crear una lista de correo electrónico** (Create email list). Nombre: `Tienda`. Escribe el correo de Google de ese móvil → **Guardar cambios** (Save changes) → **Crear** (Create).
3. Marca la lista. Para los comentarios, pon supermercadosuhail@gmail.com → **Guardar cambios**.
4. Arriba, **Crear nueva versión** (Create new release) → **Subir** (Upload) → el archivo `supermercado.aab`. Te lo mandamos nosotros. Las opciones de la firma se dejan como están.
5. En **Novedades de esta versión** (What's new in this release?), borra lo que haya y pega el texto de abajo → **Siguiente** (Next).
6. Si no sale ningún error, **Publicar** (Publish) o **Guardar** (Save), el que salga. Si sale uno, mándanos una foto.

```text
<es-ES>
Primera versión. Tu tarjeta de Supermercado Suhail en el móvil: puntos, ofertas, tickets y lista de la compra.
</es-ES>
```

Al subirla, un robot de Google abre la app y toca los botones unos minutos. Si ese día sale en Gestión un cliente raro, puede ser él.

## 4. Las huellas de Google, y probarla

Google firma la app con sus propias llaves. La web tiene que conocerlas: si no, la app sale con la barra de la dirección arriba, como una página de internet.

1. **Protegida con Play** → **Protección de Play Store** → **Gestiona la firma de aplicaciones de Play** (Protected with Play → Play Store protection → Manage Play app signing).
2. Baja hasta **Clave de firma de aplicación** (App signing key) y copia las huellas **SHA-256**. En las apps nuevas son tres: copia las tres.
3. Mándanoslas. No son secretas. Las ponemos en la web y te avisamos.

La de **Certificado de clave de subida** (Upload key certificate) no hace falta: es la nuestra y ya está puesta.

Cuando te avisemos, en **Prueba interna**, pestaña **Testers**, copia el enlace y ábrelo en el Android. La primera vez puede tardar unas horas en funcionar, y al principio sale con un nombre raro, que es provisional. Si ese móvil tenía una app de prueba de antes, quítala primero. Instálala y mira:

- Que no sale la barra de la dirección.
- Que te deja crear la cuenta y la caja lee el código.
- Que el código sale también sin internet.
- Que al pagar llegan los puntos y el ticket.

## 5. La ficha

**Aumentar usuarios** → **Presencia en Google Play Store** → **Ficha de Play Store principal** (Grow users → Store presence → Main store listing). Copia y pega.

**Nombre de la aplicación** (App name), 24 letras de 30

```text
Club Suhail Supermercado
```

Empieza por «Club Suhail», que es lo que se lee en la portada roja y en la tarjeta, y acaba en «Supermercado» para quien busque la tienda. Si Google pone pegas: `Supermercado Suhail`.

**Descripción breve** (Short description), 77 letras de 80

```text
La tarjeta de Supermercado Suhail, en Fuengirola: tu código, puntos y tickets
```

**Descripción completa** (Full description), 881 letras de 4000

```text
Club Suhail es la tarjeta de Supermercado Suhail, en el móvil. Enseña tu código al pagar en nuestra tienda de Fuengirola y suma puntos: por cada 50 € de compra, 1 € de descuento.

Con la app puedes:
- Llevar tu tarjeta siempre encima y enseñarla en la caja, también sin internet.
- Ver tus puntos y lo que valen.
- Mirar las ofertas de la tienda, con su foto y su precio.
- Ver tus tickets y lo que compraste en cada uno.
- Usar tus cupones y tus premios.
- Hacer tu lista de la compra.

Cómo van los puntos: cada 5 € de compra son 1 punto, y 10 puntos son 1 € de descuento. Las condiciones del club están dentro de la app.

Las ofertas se ven sin cuenta. Para sumar puntos, crea la tuya con tu nombre y tu teléfono, sin contraseñas. Hay que tener 18 años o más. La puedes borrar desde la app cuando quieras.

Supermercado Suhail
Av. Conde San Isidro, 47, 29640 Fuengirola (Málaga)
```

**Gráficos** (Graphics). Bájalos de GitHub: **Code** → **Download ZIP** ([ir directo](../../../archive/refs/heads/main.zip)). Están en `app-movil/play/ficha/supermercado`. Al lado de cada uno se puede escribir qué se ve, para quien no puede verlo:

| Casilla | Archivo | Texto alternativo |
|---|---|---|
| Icono | `icono.png` | Logo de Supermercado Suhail |
| Gráfico de funciones | `grafico.png` | Club Suhail, con el logo de Supermercado Suhail, sobre fondo rojo |
| Capturas de teléfono | `1.png` | Inicio: la tarjeta con 22 puntos, que valen 2,20 €, y las ofertas |
| | `2.png` | Ofertas de la tienda, con su foto y su precio |
| | `3.png` | Mi código: el que se enseña en la caja al pagar |
| | `4.png` | Tickets, con la fecha, el total y los puntos de cada compra |
| | `5.png` | Mi lista de la compra, con lo que falta y lo que ya llevas |
| | `6.png` | Premios: 10 puntos son 1 € menos en tu compra |

Acaba con **Guardar** (Save). Luego, **Configuración de la tienda** (Store settings), en el mismo menú:

- **Categoría de aplicación** (App category): aplicación, **Compras** (Shopping).
- **Gestionar etiquetas** (Manage tags): hasta 5 de las que te sugiera, solo si dicen lo que hace la app: supermercado, tarjeta de puntos, lista de la compra.
- **Datos de contacto de la ficha de Play Store** (Store listing contact details): `supermercadosuhail@gmail.com`, `+34952587292` y `https://clubsuhail.com/`.

## 6. Los formularios

**Monitorizar y mejorar** → **Política y programas** → **Contenido de la aplicación** (Monitor and improve → Policy and programs → App content), pestaña **Requiere atención** (Needs attention). Se abren con **Iniciar declaración** (Start declaration) o **Empezar** (Start) y se acaban con **Guardar** (Save). Ve en este orden:

| Apartado | Qué se contesta | Por qué |
|---|---|---|
| Política de privacidad (Privacy policy) | `https://clubsuhail.com/privacidad-supermercado.html` | Es la de la app, y también se abre desde ella |
| Anuncios (Ads) | **No** | Las ofertas son de la propia tienda. No hay anuncios de nadie más |
| Datos de inicio de sesión (Sign-in details) | [Más abajo](#la-cuenta-para-quien-revisa) | La tarjeta y los puntos piden cuenta |
| Contenido y audiencia objetivo (Target audience and content) | Solo **18 años o más** (18 and over). La casilla **Impedir el acceso a los menores de edad** (Restrict Minor Access), sin marcar | Las condiciones del club piden 18 años. Si marcas también menos edad, entran las normas de las apps para niños |
| Clasificación del contenido (Content ratings) | [Más abajo](#la-edad) | |
| Seguridad de los datos (Data safety) | [Más abajo](#la-seguridad-de-los-datos) | |
| Funciones financieras (Financial features) | En «Contratos de compra» (Purchase agreements), solo **Recompensas, puntos, programas de fidelidad…** (Rewards, points…) | Es un club de puntos. Ni banco, ni préstamos, ni pagos |
| Aplicaciones de salud (Health apps) | **Mi aplicación no proporciona funciones de salud** | |
| Aplicaciones gubernamentales (Government apps) | **No** | |
| ID de publicidad (Advertising ID) | **No** | La app no lo lleva |
| Noticias y revistas (News and magazines), si sale | **No** | |
| Estado de operador (Trader status), nuevo en 2026 | **Sí**. Acepta el compromiso de cumplir las leyes. Condiciones: `https://clubsuhail.com/condiciones-supermercado.html` | Es un negocio, y Google pide ese enlace |

Si sale un formulario de permisos, no lo rellenes y avísanos: la app solo pide permiso para los avisos, y ese no lleva formulario.

### La cuenta para quien revisa

Google quiere entrar y ver la tarjeta. Hazle una cuenta fija:

1. En un móvil sin tu cuenta, abre clubsuhail.com → **Crear mi cuenta**.
2. Nombre: `Google Play`. Teléfono: 999 y seis cifras que te inventes, para que no sea el de ningún cliente.
3. Marca solo la casilla de los 18 años → **Crear mi cuenta**.
4. Toca **Ver mi código** y apunta las 4 últimas cifras del número de la tarjeta.

En Play Console, **Datos de inicio de sesión** → **Todas o algunas de las funciones están restringidas** (All or some functionality is restricted) → **+ Añadir instrucciones nuevas** (+ Add new instructions). De nombre, `Demo account`. De usuario, el teléfono que has puesto. De contraseña, las 4 cifras. En **Otras instrucciones** (Any other instructions):

```text
No login needed to browse: on the red cover tap "Ver las ofertas". To sign in: tap "Ya soy socio", type the phone and the 4 digits above, tap "Entrar". No SMS. "Mi código" is the code that the cashier scans in our supermarket. Points come from purchases there, so this account has 0. To test creating and deleting an account, use a new one: "Crear mi cuenta", any name, phone 999 + any 6 digits, tick the first box (18 or older). To delete it: person icon, "Borrar mi cuenta". App in Spanish.
```

- El teléfono y las 4 cifras van solo en Play Console, no aquí: esta página la puede ver cualquiera.
- No borres esa cuenta, ni le des un código en la caja, porque entonces las 4 cifras dejan de valer.
- Cada vez que mandes algo a revisar, prueba antes a entrar con ella. Si la han borrado, haz otra y cambia los datos.
- En Gestión, los teléfonos que empiezan por 999 son de Google, no clientes.

### La edad

1. **Iniciar** (Start). Correo: `supermercadosuhail@gmail.com`.
2. Categoría: la de todas las demás apps (All other app types) → **Siguiente** (Next).
3. Si pregunta si enseña cosas que llegan por internet, **Sí**: las ofertas. A todo lo demás, **No**.
4. Mira el resumen → **Enviar** (Submit).

Tiene que salir para todas las edades (PEGI 3). Aquí solo se mira lo que enseña la app, no quién puede hacerse socio: por eso no choca con los 18 años de antes. Hoy no hay alcohol ni tabaco en las ofertas. Si algún día los hay, se repite el cuestionario.

### La seguridad de los datos

1. **Empezar** → **Siguiente**.
2. ¿Recoge o comparte datos? **Sí**. ¿Van cifrados? **Sí**.
3. ¿Cómo se crea la cuenta? **Otro** (Other), con el texto de abajo.
4. Enlace para borrar la cuenta: `https://clubsuhail.com/borrar-cuenta-supermercado.html`.
5. ¿Se puede pedir que se borren datos? **Sí**. Enlace: `https://clubsuhail.com/privacidad-supermercado.html`.
6. Marca los ocho datos de la tabla → **Siguiente**. En cada uno, **Empezar** y contesta lo de su fila. En todos: se **recoge** (Collected), no se **comparte** (Shared) y no es **temporal** (ephemerally).
7. Mira cómo queda → **Enviar** (Submit).

```text
The customer types a name and a mobile phone number. No password and no SMS code. To sign in again: the phone number and the last 4 digits of the loyalty card, or a one-time code given at the till.
```

| Dato | Qué es en la app | ¿Obligatorio? | Para qué se usa |
|---|---|---|---|
| Nombre (Name) | El de la cuenta | Sí | Funcionalidades, Gestión de cuentas |
| Número de teléfono (Phone number) | El de la cuenta, y WhatsApp si acepta ofertas | Sí | Funcionalidades, Gestión de cuentas, Prevención de fraudes, Publicidad o marketing |
| IDs de usuario (User IDs) | El número de la tarjeta | Sí | Funcionalidades, Gestión de cuentas |
| Otra información (Other info) | El día y el mes del cumpleaños, si los pone | No: el usuario puede elegir | Personalización, Gestión de cuentas |
| Historial de compras (Purchase history) | Las compras con la tarjeta | Sí | Funcionalidades, Personalización |
| Interacciones con la aplicación (App interactions) | Cuántas veces se ve una oferta, sin saber quién | Sí | Análisis |
| Otras acciones (Other actions) | Los cupones y los premios que usa | Sí | Funcionalidades |
| IDs de dispositivo o de otro tipo (Device or other IDs) | La dirección IP y el tipo de móvil al fallar la entrada, y la dirección de los avisos | Sí | Prevención de fraudes, Funcionalidades, Comunicaciones del desarrollador, Publicidad o marketing |

En inglés: Funcionalidades es App functionality; Gestión de cuentas, Account management; Prevención de fraudes, Fraud prevention; Publicidad o marketing, Advertising or marketing; Personalización, Personalization; Análisis, Analytics; Comunicaciones del desarrollador, Developer communications.

Es lo mismo que dice la página de privacidad. Lo demás, sin marcar: ni ubicación, ni correo, ni fotos, ni contactos, ni mensajes. La lista de la compra y la foto de la tarjeta se quedan en el móvil. No se marca que se comparte porque las empresas que guardan los datos por encargo de la tienda no cuentan.

## 7. Publicarla

Antes, comprueba que en el Android va todo bien y que la cuenta para quien revisa funciona.

1. **Probar y publicar** → **Producción** (Production) → pestaña **Países o territorios** (Countries / regions) → **Añadir países o territorios** (Add countries / regions) → **España** → guarda.
2. **Crear nueva versión** → **Añadir de la biblioteca** (Add from library) → la que has probado. Si el botón no se deja tocar, en **Panel de control** (Dashboard) pone qué falta.
3. Pega las novedades del punto 3 → **Siguiente** → **Guardar**.
4. En el menú, **Resumen de publicación** (Publishing overview) → **Enviar a revisión** (Send for review).

Google contesta en unas horas o hasta en 7 días, a veces más. Si la aprueba, sale sola. Mientras la mira, no cambies nada: puede volver al final de la cola.

La verá quien tenga su cuenta de Google Play en España. Si quieres que la bajen también vecinos y turistas con la cuenta de otro país, se añade ese país en el paso 1, cuando quieras.

Cuando salga, dínoslo: hay que cambiar la ayuda de Android en la web, que hoy explica cómo ponerla desde el navegador.

## 8. Si Google pone pegas

Llega un correo y sale el aviso en Play Console. Se arregla el apartado, y otra vez **Resumen de publicación** → **Enviar a revisión**. Si crees que Google se equivoca, el correo dice cómo reclamar (Appeal).

| Qué dice | Qué se hace |
|---|---|
| Que es solo una web (WebView, Spam) | Se reclama con el texto de abajo |
| Que no ha podido entrar | Entra tú con la cuenta para quien revisa. Si no va, haz otra y cambia los datos |
| Que los datos no cuadran con la privacidad | Compara con la tabla de los datos y dinos cuál es |
| Que la página de borrar la cuenta no nombra la app | El nombre del desarrollador tiene que ser `Supermercado Suhail`, el que sale en esa página |
| Que no se ven las reglas de los puntos | Están en la app, en **Premios**, «Cómo funciona», y en las condiciones |
| Que el nombre no vale | Pon `Supermercado Suhail` |
| Que las imágenes llevan promociones, o marcas de otros | Quita la captura que diga. Tienen que quedar dos como mínimo |
| Que el correo del desarrollador no vale | Cámbialo por el de @clubsuhail.com |

```text
clubsuhail.com is our own website. It belongs to Carnicerías Suhail SL, the company that publishes this app: it is verified in Search Console and it names this app in https://clubsuhail.com/.well-known/assetlinks.json.

The app does not send users to another site. It is the loyalty card of our supermarket in Fuengirola (Spain). It shows the QR and bar code that the cashier scans, also without a connection. It keeps the customer's points, receipts, coupons and rewards, shows the offers of the store and has a shopping list. The rules and the value of the points are inside the app: every 5 euros spent give 1 point, and 10 points are 1 euro off.
```

## 9. Cuando haya una versión nueva

Las ofertas, los precios y los cambios de la web salen solos, sin subir nada. Solo hace falta si cambia la app de Android por dentro.

1. Te mandamos un `supermercado.aab` nuevo.
2. **Producción** → **Crear nueva versión** → **Subir** → en las novedades, una frase con lo nuevo → **Siguiente** → **Guardar**.
3. **Resumen de publicación** → **Enviar a revisión**.

## 10. El Kebab, cuando esté confirmado

**No la subas todavía.** Faltan cuatro cosas:

- Confirmar el kiosco: quién da la tarjeta y quién lleva los puntos. Si cambia, cambian los textos, las capturas `3.png` y `4.png` y los datos.
- Los datos del dueño. Sin ellos no se publican su privacidad ni su página de borrar la cuenta, y Google las pide.
- Publicar su app en la web. Hoy clubsuhail.com/kebab.html solo dice que llega pronto, y la app de Android enseña esa página.
- Con qué cuenta se sube. En la ficha sale la empresa de la cuenta. Si el Kebab es de otra empresa, lo suyo es que tenga la suya.

Los pasos son los mismos. Cambia esto:

| Casilla | Kebab |
|---|---|
| Nombre de la aplicación | `Kebab Suhail` |
| Nombre de paquete | `es.suhail.kebab` |
| Archivo | `kebab.aab` |
| Imágenes | `app-movil/play/ficha/kebab`, de la `1.png` a la `5.png` |
| Categoría | **Comida y bebida** (Food and Drink) |
| Contacto | El correo de su página de privacidad, `+34952198304` y `https://clubsuhail.com/kebab.html` |
| Privacidad | `https://clubsuhail.com/privacidad-kebab.html` |
| Borrar la cuenta | `https://clubsuhail.com/borrar-cuenta-kebab.html` |
| Condiciones | `https://clubsuhail.com/condiciones-kebab.html` |
| Audiencia | Solo **18 años o más**, sin marcar **Impedir el acceso**: así también la pueden bajar los de 15 a 17, que ya pueden tener la tarjeta |
| Seguridad de los datos | Solo estas filas de la tabla: nombre, teléfono, IDs de usuario, interacciones e IDs de dispositivo. Las compras y los puntos los guarda el kiosco. Se repasa el día que se suba |
| Lo demás | Igual que en el Supermercado |

**Descripción breve**, 71 letras de 80

```text
La carta con fotos y precios, y tu tarjeta para el kiosco de Fuengirola
```

**Descripción completa**, 770 letras de 4000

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

**Novedades**

```text
<es-ES>
Primera versión. La carta de Kebab Suhail con fotos y precios, y tu tarjeta para el kiosco.
</es-ES>
```

**Otras instrucciones**, para quien revisa

```text
No login needed: the whole menu is in the tab "Carta". The app sends no orders and takes no payments: customers order and pay by themselves at the kiosk in our restaurant. To sign in: tab "Mi tarjeta", "Ya tengo cuenta", type the phone and the 4 digits above, tap "Entrar". No SMS. To test creating and deleting an account, use a new one: any name, phone 999 + any 6 digits, first box (15 or older), "Crear mi tarjeta". To delete it: tab "Mi cuenta", "Borrar mi cuenta". App in Spanish.
```

## Para quien toque el código

- La app está en `app-movil/play/`. `LLAVE=… CLAVE=… VERSION=2 sh hacer.sh supermercado` deja `salida/supermercado.aab`, que es lo que se sube, y el `.apk`, para probar. Cada subida lleva una `VERSION` más alta. La llave y su clave no van nunca en el repositorio, que es público.
- Las huellas de Google se **añaden** a `sha256_cert_fingerprints` de `es.suhail.club` en `web/.well-known/assetlinks.json`, sin quitar la que hay. Las del Kebab son otras, y van en la suya. Se comprueba [aquí](https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://clubsuhail.com&relation=delegate_permission/common.handle_all_urls).
- El archivo de Search Console va en la raíz de `web/`, sin cambiar nada, y no se quita.
- Si cambia el nombre de la app o el del desarrollador, la página de borrar la cuenta tiene que decir uno de los dos.
- Las imágenes se rehacen con `node app-movil/play/ficha/hacer.cjs supermercado` o `kebab`.
- El trabajo de GitHub **Apps Android (APK)** hace otra app, de prueba. No sirve para Google Play.
- Google pide apuntar a Android 16 (36) desde el 31-8-2026 y, desde febrero de 2027, el código reducido con R8 o parecido. La app ya cumple las dos cosas (`targetSdk` y `minifyEnabled`): no se tocan.
- Desde abril de 2027, una app con cuentas tiene que recuperar la sesión sola al cambiar de móvil (Zero-Tap Sign-In, con Restore Credentials). La nuestra no lo hace: hay que añadirlo antes, o Google pone límites al publicar.
- Si se pierde la llave: **Solicitar cambio de la clave de subida** (Request upload key reset), en la página de las huellas.

De dónde sale cada cosa:

| Qué | Página de Google |
|---|---|
| Qué pide la cuenta de empresa, qué se ve en la ficha y el D-U-N-S | [Datos](https://support.google.com/googleplay/android-developer/answer/13628312?hl=es), [tipos de cuenta](https://support.google.com/googleplay/android-developer/answer/13634885?hl=es), [Informa, en España](https://support.google.com/googleplay/android-developer/answer/13634888?hl=es), [Apple y el D-U-N-S](https://developer.apple.com/help/account/membership/D-U-N-S/) |
| 25 dólares, tarjetas y abrir la cuenta | [Empezar](https://support.google.com/googleplay/android-developer/answer/6112435?hl=es) |
| El correo, del dominio de la web | [Información de la cuenta](https://support.google.com/googleplay/android-developer/answer/13634081?hl=es) |
| Los papeles en España | [Documentos](https://support.google.com/googleplay/android-developer/answer/15633622?hl=es&co=GENIE.CountryCode%3DES) |
| Comprobar el correo y el teléfono, después de los papeles y la web | [Verificar](https://support.google.com/googleplay/android-developer/answer/10841920?hl=es) |
| La web | [Google Play](https://support.google.com/googleplay/android-developer/answer/13205715?hl=es), [añadirla](https://support.google.com/webmasters/answer/34592?hl=es), [el archivo](https://support.google.com/webmasters/answer/9008080?hl=es) |
| Las 12 personas son solo para cuentas personales | [Pruebas](https://support.google.com/googleplay/android-developer/answer/14151465?hl=es) |
| Operador | [Declaración](https://support.google.com/googleplay/android-developer/answer/17594752?hl=es) |
| Crear la app y la ficha | [Crear](https://support.google.com/googleplay/android-developer/answer/9859152?hl=es), [categoría y etiquetas](https://support.google.com/googleplay/android-developer/answer/9859673?hl=es), [imágenes](https://support.google.com/googleplay/android-developer/answer/9866151?hl=es) |
| Nombre de 30 letras, sin precios ni promociones | [Metadatos](https://support.google.com/googleplay/android-developer/answer/9898842?hl=es) |
| Prueba interna, versiones, países y el robot | [Prueba](https://support.google.com/googleplay/android-developer/answer/9845334?hl=es), [versiones](https://support.google.com/googleplay/android-developer/answer/9859348?hl=es), [países](https://support.google.com/googleplay/android-developer/answer/7550024?hl=es), [robot](https://support.google.com/googleplay/android-developer/answer/9842757?hl=es) |
| Las huellas | [Firma de aplicaciones](https://support.google.com/googleplay/android-developer/answer/9842756?hl=es), [para qué sirven](https://developer.android.com/training/app-links/configure-assetlinks) |
| Contenido de la aplicación | [Todos los apartados](https://support.google.com/googleplay/android-developer/answer/9859455?hl=es) |
| La cuenta para quien revisa | [Requisitos](https://support.google.com/googleplay/android-developer/answer/15748846?hl=es), [qué opción se marca](https://support.google.com/googleplay/android-developer/answer/9214102?hl=es) |
| Audiencia y edad | [Audiencia](https://support.google.com/googleplay/android-developer/answer/9867159?hl=es), [familias](https://support.google.com/googleplay/android-developer/answer/9893335?hl=es), [clasificación](https://support.google.com/googleplay/android-developer/answer/9859655?hl=es) |
| Seguridad de los datos, privacidad y borrar la cuenta | [Datos](https://support.google.com/googleplay/android-developer/answer/10787469?hl=es), [privacidad](https://support.google.com/googleplay/android-developer/answer/10144311?hl=es), [borrar la cuenta](https://support.google.com/googleplay/android-developer/answer/13327111?hl=es) |
| Finanzas, salud, gobierno, noticias e ID de publicidad | [Finanzas](https://support.google.com/googleplay/android-developer/answer/13849271?hl=es), [salud](https://support.google.com/googleplay/android-developer/answer/14738291?hl=es), [gobierno](https://support.google.com/googleplay/android-developer/answer/9514050?hl=es), [noticias](https://support.google.com/googleplay/android-developer/answer/10523915?hl=es), [ID](https://support.google.com/googleplay/android-developer/answer/6048248?hl=es) |
| Las reglas y el valor de los puntos, a la vista en la app | [Programas de fidelización](https://support.google.com/googleplay/android-developer/answer/9877032?hl=es) |
| Una app que solo enseña una web sin permiso de su dueño no vale | [Spam](https://support.google.com/googleplay/android-developer/answer/9899034?hl=es) |
| Enviar, plazos, rechazos y reclamar | [Resumen de publicación](https://support.google.com/googleplay/android-developer/answer/9859654?hl=es), [estados](https://support.google.com/googleplay/android-developer/answer/9859751?hl=es), [políticas](https://support.google.com/googleplay/android-developer/answer/17105854?hl=es) |
| Android 16, R8 y Zero-Tap Sign-In | [Android 16](https://support.google.com/googleplay/android-developer/answer/11926878?hl=es), [R8 y Zero-Tap](https://developer.android.com/blog/posts/elevating-app-quality-reducing-memory-usage-and-improving-device-migration) |

**Sin leer en la página de Google**, porque solo se ve por dentro, con la cuenta abierta:

- El orden de las pantallas al abrir la cuenta.
- Las preguntas de la edad. Están sacadas de [una app que las rellenó en diciembre de 2026](https://github.com/rookdex/rookdex/blob/main/docs/android/content-rating.md).
- Las preguntas sobre cómo se crea y se borra la cuenta. Están sacadas de [una copia del formulario de 2024](https://rubygems.org/gems/fastlane-plugin-google_data_safety).
- Las casillas de la cuenta para quien revisa y cuánto cabe en ellas.
- Los botones exactos de gobierno, noticias e ID de publicidad.

Tampoco se han podido abrir las páginas de Informa y eInforma: sus plazos y su precio pueden cambiar.
