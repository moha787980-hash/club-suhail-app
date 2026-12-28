-- Como el lunes 28-12-2026: el Kebab con su kiosco y con números cargados para el móvil, y el súper con su regla de verdad (50 € = 1 €)
update negocios set pedidos='kiosco', suma_puntos=false, tarjeta_movil=true where id='kebab';
update reglas set puntos_bienvenida=0, centimos_por_tramo=500, puntos_por_tramo=1, valor_punto_centimos=10, minimo_compra_cent=0, fechas_dobles='{}' where negocio='supermercado';
insert into tarjetas(codigo,serie,movil) select c || cifra_control(c), 'kebab', true from (select '963' || lpad(n::text, 9, '0') c from generate_series(700000000, 700000059) n) x;
insert into auth.users values (gen_random_uuid(),'encargado@x.es'); insert into staff(user_id,nombre,rol,negocio) select id,'Encargado','admin',null from auth.users where email='encargado@x.es';
update ofertas set activa=false where titulo like 'Ejemplo:%';   -- los cupones de muestra de las pruebas no están en lo publicado, y tapaban las ofertas en un iPhone pequeño
