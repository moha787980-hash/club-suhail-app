# Si se borra algo o se rompe algo

Una página. Busca tu caso y sigue los pasos.

| Qué ha pasado | Cuánto se tarda |
|---|---|
| 1. Se han borrado clientes, puntos, tickets, productos, pedidos, ofertas o premios | Segundos, desde el móvil |
| 2. Se ha roto el ordenador de la caja | Instalar la caja y 1 minuto más |
| 3. Se ha perdido el servidor de la caja (OVH) | La caja sigue cobrando. No hay prisa |
| 4. Se ha perdido el servidor de la app (Supabase) | Hay que montar otro. La caja sigue cobrando |

## 1. Se ha borrado algo de la app

1. Entra en `clubsuhail.com/admin.html` → **Copias**.
2. Elige la copia de antes del fallo y toca **Recuperar**.
3. Deja marcado «Volver a poner lo que falte». Lo que hay ahora no se toca.

«Dejarlo todo como estaba» es para cuando se ha estropeado todo: quita también lo que se hizo después de esa hora, en las dos tiendas. Los trabajadores se quedan como están ahora: quien ya no trabaja no vuelve a entrar. En el Kebab, quien se hizo la tarjeta en la app después de esa hora tiene que hacerse otra; con la foto de la de antes sigue sumando en el kiosco.

En los dos casos se guarda antes otra copia, que en la lista pone «antes de recuperar». Para deshacerlo, recupera esa con «Dejarlo todo como estaba». Quien borró su cuenta no vuelve.

Si solo has puesto mal un precio o has quitado un plato de la carta del Kebab, no hace falta recuperar nada: se cambia en **Productos**.

## 2. Se ha roto el ordenador de la caja

1. En el ordenador nuevo pon Chrome, copia el zip de la caja y extráelo.
2. Doble clic en `INSTALAR.bat`. Pide la contraseña del servidor de OVH.
3. Abre la caja. Ella sola baja las ventas, los productos, los precios, los socios y los carteles.

La pantalla del Kebab (`caja.html`) no guarda nada en el ordenador ni en la tableta: se abre en otro y ya está.

Guarda el zip en un pendrive. Lleva dentro la clave de la caja: que no lo tenga nadie más.

## 3. Se ha perdido el servidor de la caja (OVH)

La caja lo tiene todo en su ordenador y sigue cobrando.

1. Contrata otro servidor y haz que `pedidoscarniceriasuhail.com` apunte a él.
2. En la carpeta del zip, doble clic en `Solo si se pierde el servidor.bat`. Al final enseña un código de 8 letras.
3. En la caja: Gestión → Móviles y servidor → escribe el código. Lo vuelve a subir todo.
4. Los móviles se unen otra vez desde esa misma pantalla.

## 4. Se ha perdido el servidor de la app (Supabase)

La caja sigue cobrando y guarda las compras hasta que vuelva la app. En el Kebab se pide y se paga en el kiosco, como siempre: no depende de la app.

1. Monta otro con LEEME.md, «Montarlo desde cero». Pon su dirección en `web/js/config.js`.
2. En `admin.html` → **Copias** → **Traer la copia de la caja**. El archivo está en Descargas del ordenador de la caja: `copia-caja-suhail-…json`, el más nuevo.
3. Elige «Dejarlo todo como estaba» y toca **Recuperar**.
4. En la caja: Gestión → Club Suhail online → pon la dirección nueva. La clave es la misma.
5. En `admin.html` → **Personal**, crea otra vez a los trabajadores.
6. Si la app daba las tarjetas del Kebab: en el SQL Editor de Supabase, `update tarjetas set estado = 'bloqueada', motivo = 'lista de antes' where movil and estado = 'disponible';`. Después carga en Gestión → Tarjetas una lista nueva, la misma que Mosaico cargue en el kiosco. En la de antes puede haber números dados después de la última copia, y dos personas tendrían la misma tarjeta.

Los clientes entran otra vez con su teléfono y las 4 últimas cifras de su tarjeta de la app, que están en la foto que guardaron; con la de plástico del súper, con un código de la caja. Vuelven sus puntos, sus compras y los últimos 6.000 tickets y 6.000 pedidos. Las fotos de las ofertas las vuelve a mandar la caja; las que se subieron a mano se ponen otra vez.

**La web de la carnicería usa el mismo servidor.** Sus pedidos no van en estas copias, porque no son del Club: tiene que tener la suya. En el servidor nuevo se monta primero el Club y después lo de la carnicería.

## Dónde está guardado todo

| Qué | Dónde | Cada cuánto |
|---|---|---|
| Las apps: clientes, puntos, tickets, productos, pedidos, ofertas, premios y reglas | Supabase | Al momento |
| Copias de las apps | Supabase: todas las de un día y una por día de los últimos 30 | Cada hora, si algo ha cambiado |
| Copia de las apps y de la caja | Servidor de la caja (OVH) y Descargas del ordenador | Cada día |
| Fotos subidas a mano | Solo en Supabase: guarda tú las originales | |
| Ventas y productos de la caja | Ordenador de la caja y OVH | Al momento |

Son dos empresas distintas. Si falla una, la otra lo tiene.

## Lo que está ensayado

- Caso 1: en Gestión, en un navegador. Con 5.000 clientes, 100.000 compras y 20.000 pedidos inventados, volver a poner lo que falta tarda unos 5 segundos, y dejarlo todo como estaba, unos 10.
- Caso 2: con 20.000 tickets, un ordenador vacío lo bajó todo en 38 segundos, y en 1 minuto con los carteles. En pruebas, sin contar instalar la caja ni la velocidad de tu internet.
- Caso 3: con una copia del servidor de la caja en pruebas.
- Caso 4: en una base vacía, 5.000 clientes y 100.000 compras, con la carta y los pedidos, quedaron igual que antes en 5 segundos. Montar un Supabase nuevo de verdad no se ha ensayado.

La copia que se lleva la caja necesita la caja 14.6 o más nueva.
