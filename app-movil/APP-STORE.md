# Las dos apps en la App Store

Hoy el cliente entra con el QR del cartel y no instala nada. En Android la app se pone con un toque. En iPhone, Apple solo deja instalar desde la App Store: para eso es esto. Mirado en las páginas de Apple el 28-12-2026.

## Lo que solo puede hacer el encargado: la cuenta de Apple

Cuesta 99 dólares al año y vale para las dos apps y para la tarjeta en la cartera del iPhone (Wallet). Hay dos formas:

| | A nombre de una persona | A nombre de la empresa |
|---|---|---|
| Qué sale en la App Store como vendedor | Su nombre y apellidos | Carnicerías Suhail SL |
| Qué pide Apple | Su DNI o pasaporte y el iPhone | Lo mismo, y además un número D-U-N-S de la empresa (gratis), un correo que acabe en el dominio de la empresa (por ejemplo, `@clubsuhail.com`; uno de Gmail no vale) y ser dueño o tener poder para firmar |
| Cuánto tarda | Lo más corto | Más: Apple comprueba la empresa antes de dejar pagar |

Pasos en el iPhone, siempre con el mismo aparato: bajar la app **Apple Developer**, pestaña **Account**, entrar con su Apple Account (con la verificación en dos pasos puesta), **Enroll Now**, **Continue**, foto del documento, **Individual** o la empresa, **Agree** y **Subscribe**. Se puede empezar como persona y pedir después el cambio a empresa.

Para vender en la Unión Europea, Apple obliga además a enseñar en la ficha una dirección, un teléfono y un correo del negocio, y pide un papel que lo demuestre.

## Lo que ya está hecho

- Los dos proyectos: `node preparar.mjs supermercado ios` y `node preparar.mjs kebab ios`. Solo iPhone, desde iOS 15, en español, con su número de versión.
- Se compilan en un Mac gratuito de GitHub y se recorren en iPhones simulados: Actions → **Probar en iPhone**.
- Lo que Apple mira en una app con cuenta: se puede usar sin cuenta (las ofertas y la carta) y la cuenta se borra desde dentro («Mi cuenta», «Borrar mi cuenta»).

Lo que puede objetar: que sea «solo una web» (norma 4.2). La app lleva todo dentro, funciona sin internet, sube el brillo al enseñar el código y, en el Kebab, lee la tarjeta con la cámara. Si aun así lo dicen, se les contesta con eso.

## Lo que falta, con la cuenta ya abierta

1. En App Store Connect: crear las dos apps con estos identificadores: `es.suhail.club` y `es.suhail.kebab`.
2. Una llave de App Store Connect, guardada por el encargado en GitHub → Settings → Secrets. **Nunca por el chat ni en este repositorio, que es público.**
3. Firmar y subir desde GitHub, rellenar la ficha con lo de abajo y mandarla a revisar.

## Ficha del Supermercado

- **Nombre:** Supermercado Suhail
- **Subtítulo:** Tu tarjeta, puntos y ofertas
- **Categoría:** Compras
- **Texto corto:** Por cada 50 € de compra, 1 € de descuento. Crea tu cuenta gratis y enseña tu código en caja.
- **Palabras clave:** fuengirola,tarjeta,puntos,ofertas,descuentos,cupones,compra,lista,tickets,club,malaga
- **Descripción:**

> Tu tarjeta de Supermercado Suhail, en el móvil. Crea tu cuenta gratis con tu nombre y tu teléfono, enseña tu código al pagar en nuestra tienda de Fuengirola y suma puntos: por cada 50 € de compra, 1 € de descuento.
>
> Con la app puedes:
> - Llevar tu tarjeta siempre encima y enseñarla en caja, también sin internet.
> - Ver tus puntos y lo que valen.
> - Mirar las ofertas de la tienda, con su foto y su precio.
> - Ver tus tickets y lo que compraste en cada uno.
> - Usar tus cupones y tus premios.
> - Hacer tu lista de la compra.
>
> Para abrir una cuenta hay que tener 18 años o más. Las ofertas se pueden ver sin cuenta.
>
> Supermercado Suhail. Av. Conde San Isidro 47, Fuengirola (Málaga).

- **Ayuda:** https://clubsuhail.com/ayuda-supermercado.html
- **Privacidad:** https://clubsuhail.com/privacidad-supermercado.html

## Ficha del Kebab

Se publica cuando estén puestos los datos del titular y los puntos funcionen en el kiosco.

- **Nombre:** Kebab Suhail
- **Subtítulo:** La carta y tu tarjeta
- **Categoría:** Comida y bebida
- **Texto corto:** Mira la carta con fotos, prepara tu pedido con calma y pásalo tú mismo en el kiosco del local.
- **Palabras clave:** fuengirola,carta,durum,rollo,pita,hamburguesa,tarjeta,puntos,ofertas,kiosco,comida,malaga
- **Descripción:**

> La carta de Kebab Suhail, en Fuengirola, con sus fotos y sus precios.
>
> Con la app puedes:
> - Mirar la carta y elegir con calma, solo o con tus amigos.
> - Llevar tu pedido preparado y pasarlo tú mismo en el kiosco del local.
> - Llevar tu tarjeta en el móvil y pasarla por el lector del kiosco.
> - Ver las ofertas del momento.
>
> La carta se puede ver sin cuenta. Para tener la tarjeta hay que tener 15 años o más.

- **Ayuda:** https://clubsuhail.com/ayuda-kebab.html
- **Privacidad:** https://clubsuhail.com/privacidad-kebab.html

## Datos que hay que declarar a Apple (iguales a los de la página de privacidad)

- **Supermercado:** nombre, teléfono, historial de compras e identificador de usuario. Unidos a la persona, para que funcione la app; el nombre y el teléfono también para mandar ofertas, solo a quien lo acepta. Las veces que se ve una oferta se cuentan sin saber quién la ve.
- **Kebab:** nombre, teléfono e identificador de usuario. Las compras y los puntos los lleva el kiosco, no la app.
- **Seguimiento entre apps o webs de otras empresas:** ninguno.
- **Edad:** nada que declarar en el cuestionario: ni violencia, ni juego, ni contenido de otros usuarios.

## Capturas

De 1 a 10 por app, en JPG o PNG sin transparencias, de un iPhone grande (1320 × 2868). Las saca la misma prueba de GitHub.

Páginas de Apple: [abrir la cuenta](https://developer.apple.com/help/account/membership/program-enrollment/), [desde el iPhone](https://developer.apple.com/support/app-account/), [medidas de las capturas](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications), [datos del negocio en la Unión Europea](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements/), [normas de la revisión](https://developer.apple.com/app-store/review/guidelines/).
