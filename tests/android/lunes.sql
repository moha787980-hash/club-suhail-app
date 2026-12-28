-- Como estará el Kebab cuando se publique: con su kiosco y con números cargados para el móvil. El súper, con su regla de verdad (50 € = 1 €) y sus cinco ofertas (supabase/publicar/4_ofertas.sql)
update negocios set pedidos='kiosco', suma_puntos=false, tarjeta_movil=true where id='kebab';
update reglas set puntos_bienvenida=0, centimos_por_tramo=500, puntos_por_tramo=1, valor_punto_centimos=10, minimo_compra_cent=0, fechas_dobles='{}' where negocio='supermercado';
update ofertas set activa=false where cupon; -- los cupones de ejemplo no son de verdad
insert into tarjetas(codigo,serie,movil) select c || cifra_control(c), 'kebab', true from (select '963' || lpad(n::text, 9, '0') c from generate_series(700000000, 700000059) n) x;
