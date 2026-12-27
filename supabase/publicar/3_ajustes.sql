-- PASO 4. Lo que decidió el encargado el 24 y 25-12-2026. Se ejecuta una vez, después de comprobar. No toca clientes, tarjetas ni puntos ya dados.
begin;
-- Supermercado: 1 punto cada 5 € (antes, cada 10 €), o sea 1 € cada 50 €. Las compras de antes guardan su regla, para que al devolverlas se reste lo que dieron.
update movimientos m set tramo_cent = r.centimos_por_tramo, tramo_puntos = r.puntos_por_tramo from reglas r
  where r.negocio = m.negocio and m.negocio = 'supermercado' and m.tipo = 'compra' and m.tramo_cent is null;
update reglas set centimos_por_tramo = 500 where negocio = 'supermercado';
-- Supermercado, como Lidl Plus: cada punto caduca a los 24 meses de ganarlo (antes, todos tras 12 meses sin comprar).
-- Tiene que ir a la vez que web/condiciones-supermercado.html, que lo dice así.
update reglas set caducidad_meses = 24, caducidad_por_punto = true where negocio = 'supermercado';
-- Los productos gratis los elige el encargado cada semana o cada mes: los de ejemplo se ocultan (siguen guardados en Gestión, Premios).
update recompensas set activa = false where activa;
update clientes set cambio = clock_timestamp();   -- la caja vuelve a recibir a todos: hace falta si es la segunda vez que se publica
commit;
select negocio, centimos_por_tramo / 100 || ' € = ' || puntos_por_tramo || ' punto' suma, puntos_bienvenida bienvenida, caducidad_meses meses, caducidad_por_punto por_punto from reglas order by 1;
