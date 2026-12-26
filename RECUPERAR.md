# Si se borra algo o se rompe algo

Una página. Busca tu caso y sigue los pasos.

| Qué ha pasado | Cuánto se tarda |
|---|---|
| 1. Se han borrado socios, puntos, tickets u ofertas | Segundos, desde el móvil |
| 2. Se ha roto el ordenador de la caja | Instalar la caja y 1 minuto más |
| 3. Se ha perdido el servidor de la caja (OVH) | La caja sigue cobrando. No hay prisa |
| 4. Se ha perdido el servidor de la app (Supabase) | Hay que montar otro. La caja sigue cobrando |

## 1. Se ha borrado algo de la app

1. Entra en `clubsuhail.com/admin.html` → **Copias**.
2. Elige la copia de antes del fallo y toca **Recuperar**.
3. Deja marcado «Volver a poner lo que falte». Lo que hay ahora no se toca.

«Dejarlo todo como estaba» es para cuando se ha estropeado todo: quita también lo que se hizo después de esa hora. En los dos casos se guarda antes otra copia, así que se puede deshacer.

## 2. Se ha roto el ordenador de la caja

1. En el ordenador nuevo pon Chrome, copia el zip de la caja y extráelo.
2. Doble clic en `INSTALAR.bat`. Pide la contraseña del servidor de OVH.
3. Abre la caja. Ella sola baja las ventas, los productos, los precios, los socios y los carteles.

Guarda el zip en un pendrive. Lleva dentro la clave de la caja: que no lo tenga nadie más.

## 3. Se ha perdido el servidor de la caja (OVH)

La caja lo tiene todo en su ordenador y sigue cobrando.

1. Contrata otro servidor y haz que `pedidoscarniceriasuhail.com` apunte a él.
2. En la carpeta del zip, doble clic en `Solo si se pierde el servidor.bat`. Al final enseña un código de 8 letras.
3. En la caja: Gestión → Móviles y servidor → escribe el código. Lo vuelve a subir todo.
4. Los móviles se unen otra vez desde esa misma pantalla.

## 4. Se ha perdido el servidor de la app (Supabase)

La caja sigue cobrando y guarda las compras hasta que vuelva la app.

1. Monta otro con LEEME.md, pasos 1 a 7, y pon su dirección en `web/js/config.js`.
2. En `admin.html` → **Copias** → **Traer la copia de la caja**. El archivo está en Descargas del ordenador de la caja: `copia-caja-suhail-…json`, el más nuevo.
3. Elige «Dejarlo todo como estaba» y toca **Recuperar**.
4. En la caja: Gestión → Club Suhail online → pon la dirección nueva. La clave es la misma.
5. En Gestión → Personal, crea otra vez a los cajeros.

Los clientes entran otra vez con su teléfono y su código. Sus puntos y sus tickets siguen ahí. Las fotos de las ofertas las vuelve a mandar la caja; las que se subieron a mano se ponen otra vez en Gestión.

## Dónde está guardado todo

| Qué | Dónde | Cada cuánto |
|---|---|---|
| La app: socios, puntos, tickets, ofertas, premios y reglas | Supabase | Al momento |
| Copias de la app | Supabase, 30 días | Cada hora, si algo ha cambiado |
| Copia de la app y de la caja | Servidor de la caja (OVH) y Descargas del ordenador | Cada día |
| Ventas y productos de la caja | Ordenador de la caja y OVH | Al momento |

Son dos empresas distintas. Si falla una, la otra lo tiene.

## Lo que está ensayado

- Caso 1: en Gestión, en un navegador, con la base de pruebas.
- Caso 2: con 20.000 tickets, un ordenador vacío lo bajó todo en 38 segundos, y en 1 minuto con los carteles. En pruebas, sin contar instalar la caja ni la velocidad de tu internet.
- Caso 3: con una copia del servidor de la caja en pruebas.
- Caso 4: una base vacía con 4.000 socios y 100.000 compras se recuperó igual en 5 segundos. Montar un Supabase nuevo de verdad no se ha ensayado.

La copia que se lleva la caja necesita la caja 14.6 o más nueva.
