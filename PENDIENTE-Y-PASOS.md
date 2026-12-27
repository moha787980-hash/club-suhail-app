# Club Suhail · qué falta y cómo se publica

## Qué falta

| Qué | Quién | Cómo |
|---|---|---|
| Decir «publícala» | Tú | Hasta entonces no cambia nada en clubsuhail.com |
| **El titular del Kebab**: nombre, NIF, domicilio y correo | Tú | Lo pide la ley. Sin eso solo sale la app del Supermercado, y no se reparten los carteles del Kebab |
| Los alérgenos de la carta del Kebab | Tú | Gestión → Productos. Mientras, la app dice que se pregunte al personal |
| La **Caja Suhail 14.6** en el ordenador del súper | Tú (5 min) | Extraer el zip y doble clic en `INSTALAR.bat`. Te llega por el chat, porque lleva la clave de la caja |
| El **Asad Black a 19,99 €** en la caja, como en la app (está a 23,99 €) | Tú (1 min) | Botón Perfumes, escribir «asad», poner 19,99 y Guardar |
| El producto gratis de cada semana o cada mes, con su foto | Tú | Gestión → Premios |
| Las fotos de las ofertas de la caja: sin foto no salen | Tú | Gestión → Ofertas y cupones |
| El cartel de privacidad en la caja | Tú y tu gestor | LEEME.md, «Seguridad y datos» |

## El lunes, con Mosaico (Kebab)

El cliente pide y paga él solo en el kiosco, y los puntos los lleva el kiosco. La app enseña la carta, le deja elegir con calma y le da el QR de su tarjeta. No manda el pedido ni cobra.

1. **Mándales el mensaje** que te llega por el chat.
2. **Pide que los puntos sean los de las condiciones:** 1 € es 1 punto, 10 puntos son 1 €, cada punto caduca a los 6 meses y empieza el 1 de enero. Si va a ser distinto, dilo: se cambia el texto antes de repartir nada.
3. **Según lo que contesten**, en Gestión → Tarjetas, con el Kebab elegido: «La tarjeta en el móvil» → **Cambiar**. Ese apartado sale al publicar; a Mosaico le puedes dar los números antes:

| Mosaico dice | Tú haces |
|---|---|
| «El cliente se la hace en este enlace» | Elige **La da el kiosco** y pega el enlace |
| «Cargamos vuestros números» | Dales las dos listas, la de plástico y la del móvil. Cuando estén en el kiosco, carga los **mismos** en Gestión, cada lista en su sitio (**De plástico** y **Para el móvil**), y elige **La da la app** |
| Ninguna de las dos cosas | No toques nada: el cliente escanea en la app su tarjeta de plástico y la lleva en el móvil. El cartel del Kebab no se pone, porque pide el nombre y el teléfono |

En los tres casos, las de plástico tienen que estar cargadas en el kiosco. Si otro día cambias de opción, quien ya tiene su tarjeta la sigue viendo.

4. **Prueba una en el kiosco**, de plástico y del móvil: paga 10 €, mira que salgan 10 puntos, devuélvelo y mira que se quiten. Para la del móvil no hace falta que la app esté publicada: por el chat te llega una tarjeta de prueba, con el primer número de la lista.
5. **Que te enseñen a hacer dos cosas** que la app promete al cliente: pasar los puntos de una tarjeta perdida a otra, y borrar una tarjeta con sus compras.
6. **Solo entonces**, reparte los carteles y las tarjetas.

Los puntos del Kebab en Gestión → Puntos se quedan apagados: si no, se contarían dos veces.

## Antes de poner los carteles

1. **Sube el tope de altas.** Supabase deja abrir 30 cuentas por hora desde la misma conexión, y todos los que usan la wifi de la tienda cuentan como uno. En Supabase, **Authentication → Rate Limits → Rate limit for anonymous users**: pon 300. Lo dice su documentación: [el tope](https://supabase.com/docs/guides/auth/auth-anonymous#abuse-prevention-and-rate-limits) y [cómo se cambia](https://supabase.com/docs/guides/auth/rate-limits/change).
2. **Prueba el cartel** con la app ya publicada: apunta con un iPhone y con un Android, y hazte una tarjeta con cada uno.
3. **La app da como mucho 120 tarjetas del Kebab en una hora y 500 en un día**, para que nadie gaste la lista con teléfonos inventados. Si se llega, el cliente lee «Ahora mismo se está apuntando mucha gente. Prueba más tarde.»

## Publicar, en orden

Lo nuevo está en la rama `claude/super-familias-con-fotos`. Hay dos caminos, con los mismos pasos:

- **Solo el Supermercado** (mientras falte el titular del Kebab): crear en la raíz un archivo vacío `SOLO_SUPER`. En `kebab.html` sale «La app del Kebab llega pronto».
- **Las dos:** sin ese archivo y con los datos puestos. Si antes salió solo el súper, basta con borrar `SOLO_SUPER` y pasar el cambio a `main`: la base ya está lista.

0. **¿Está listo?** `sh supabase/publicar/0_listo.sh`. Si dice NO, dice también qué falta, y no se publica.
1. **Copia:** `supabase/publicar/1_copia.sql`, y apuntar los totales. Si ya hay una copia, se para sola.
2. **Base:** en este orden, `005_carta_kebab.sql`, `006_club_puntos.sql`, `008_caja_y_app.sql`, `009_copias.sql`, `011_productos_y_pedidos.sql` y `012_catalogo.sql`. Cada una entra entera o no entra. Si una falla, se arregla y se sigue por ella; pasarlas dos veces no estropea nada.
3. **Comprobar:** `supabase/publicar/2_comprobar.sql`. Todas las líneas menos la última tienen que decir `true`.
4. **Ajustes:** `supabase/publicar/3_ajustes.sql` (los puntos del súper) y `supabase/publicar/4_ofertas.sql` (las cinco ofertas que elegiste).
5. **Funciones:** guardar antes las que hay puestas. Desplegar `tpv` **sin «Verify JWT»**, y `personal` y `enviar-push` con él. Los avisos al móvil necesitan además sus tres claves (LEEME.md, paso 5). Después, pasar una tarjeta en la caja y ver que responde. La función `cartera` no se despliega todavía.
6. **Cada noche y cada hora:** `007_tarea_diaria.sql` (caducidad y cumpleaños) y `010_cada_hora.sql` (copias, y borrar lo viejo).
7. **Web:** pasar la rama a `main`. GitHub la publica sola en un par de minutos. Mirar en la pestaña Actions que acaba bien.
8. **Mirar en clubsuhail.com:** la entrada, el Supermercado, el Kebab, `/caja.html` y `/admin.html`. En el iPhone del encargado: abrir `clubsuhail.com/admin.html` en Safari, Compartir → Añadir a pantalla de inicio, y entrar una vez.
9. **A los 30 días:** borrar la copia del paso 1 con `supabase/publicar/8_borrar_copia.sql`, con tu permiso.

Los pasos 2 a 7 van seguidos, sin dejar uno para otro día: entre la base y la web, quien no esté dentro no puede entrar.

**Si algo falla**

- **La web:** deshacer el cambio en `main` (`git revert`). La web de antes funciona con la base nueva.
- **La caja del súper, los trabajadores o los avisos:** volver a desplegar la función guardada en el paso 5.
- **La base:** primero la web, porque la nueva no funciona con la base de antes. Después, `supabase/publicar/9_vuelta_atras.sql`: no se borra ningún cliente, compra, punto, ticket ni pedido. Para publicar otro día, `8_borrar_copia.sql`, otra vez desde el paso 1, y en Gestión → Tarjetas se elige de nuevo quién da la del Kebab.
- **Se ha borrado algo:** `RECUPERAR.md`.

Está ensayado en una base de prueba, también la vuelta atrás. En el servidor de verdad, no.

## El primer día

- **La caja del súper** sigue sumando igual. Con la 14.6, además, los socios de la app salen solos en la caja, y los tickets y las ofertas llegan a la app. Con una anterior no imprimas el papel con el código de socio: dice «1 punto por cada euro».
- **Quien tiene la tarjeta de plástico del súper** entra en la app con un código que da la caja: en la 14.6 se pasa la tarjeta y se toca «App»; en `/caja.html`, «Código para entrar en la app». Vale una vez y dura 15 minutos.
- **El personal del Kebab** entra en `/caja.html` para marcar lo que se acaba; en el kiosco se marca aparte. Si la app da la tarjeta, ahí busca a un cliente y le da un código para volver a entrar. Quién puede hacerlo, en Gestión → Personal.
- **La carta del Kebab, los precios, las fotos, las ofertas, los premios y los horarios** los cambias tú en Gestión. Las ofertas del súper se cambian en la caja.

## Para más adelante: nada de esto hace falta para empezar

- **La cartera del iPhone y de Android (Wallet).** Hoy el botón guarda una foto de la tarjeta, que vale igual. Lo otro está preparado y apagado, con sus pasos en `supabase/functions/cartera/LEEME.md`. Google es gratis, pero la revisa antes de abrirla a todos. Apple cuesta 99 al año: el alta se hace a nombre de una persona desde la app Apple Developer del iPhone, y no asegura una fecha.
- **App Store y Google Play.** El cliente entra con el QR del cartel, sin instalar nada.
- **Mandar el pedido desde la app del Kebab.** Hecho y apagado: solo sirve si un día hay una persona que cobre. Gestión → Pedidos, con el horario puesto, y quién los lleva en Gestión → Personal.
