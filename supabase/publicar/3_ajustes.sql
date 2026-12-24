-- Lo que la persona decidió el 24-12-2026. Se ejecuta una vez, después de la 006. No toca clientes, tarjetas ni puntos ya dados.
begin;
-- Supermercado, como Lidl Plus: cada punto caduca a los 24 meses de ganarlo (antes, todos tras 12 meses sin comprar).
-- Tiene que ir a la vez que web/condiciones-supermercado.html, que lo dice así.
update reglas set caducidad_meses = 24, caducidad_por_punto = true where negocio = 'supermercado';
-- Los productos gratis los elige la persona cada semana o cada mes: los de ejemplo se ocultan (siguen guardados en Gestión, Premios).
update recompensas set activa = false where activa;
commit;
select negocio, centimos_por_tramo / 100 || ' € = ' || puntos_por_tramo || ' punto' suma, puntos_bienvenida bienvenida, caducidad_meses meses, caducidad_por_punto por_punto from reglas order by 1;
