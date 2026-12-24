-- Datos de mentira para probar y enseñar la app. Solo en la base de pruebas.
update negocios set suma_puntos = true where id = 'kebab';
update reglas set centimos_por_tramo = 1000 where negocio = 'supermercado';
update recompensas set activa = false where negocio = 'supermercado';
update reglas set caducidad_meses = 24, caducidad_por_punto = true where negocio = 'supermercado';
insert into recompensas(negocio,nombre,categoria,puntos,stock,foto_url,hasta) values
 ('kebab','Lata 330 ml','Bebidas',10,50,'img/k-lata.webp',null),('kebab','Patatas fritas','Extras',20,50,'img/patatas.webp',null),('kebab','Alitas, 5 unidades','Alitas',30,50,'img/alitas.webp',null),
 ('kebab','Kebab de pollo con bebida','Kebabs',50,50,'img/kebab.webp',null),('kebab','Menú kebab de pollo','Menús',60,50,'img/k-menu.webp',null),('kebab','Hamburguesa doble','Hamburguesas',70,50,'img/hamburguesa.webp',null),
 ('supermercado','Zumo Disfruta 1 L','Bebidas',10,20,'img/zumo-disfruta.webp',hoy()+6),('supermercado','Dátiles Goul-Ïh 1 kg','Alimentación',40,20,'img/datil-goulih-1kg.jpg',hoy()+6),
 ('supermercado','Yerba Kurupí 500 g','Alimentación',45,20,'img/kurupi.webp',hoy()+6);
update ofertas set cupon = true, condiciones = 'Cupón de ejemplo. Uno por cliente.', hasta = hoy() + 7 where titulo = 'Nuevo Kebab Box';
update ofertas set titulo = 'Ejemplo: Kebab Box' where titulo = 'Nuevo Kebab Box'; update ofertas set foto_url = 'img/datil-goulih-1kg.jpg' where titulo = 'Dátiles' and foto_url is null;
insert into ofertas(negocio,titulo,descripcion,precio_antes,precio_ahora,foto_url,hasta,cupon,condiciones,segmento) values
 ('kebab','Ejemplo: 2 kebabs de pollo','Dos kebabs de pollo con su bebida.','10 €','9 €','img/kebab.webp',hoy()+7,true,'Cupón de ejemplo. Uno por cliente.','todos'),
 ('supermercado','Ejemplo: aceite Benimelal 1 L','Aceite de oliva.','8 €','7 €','img/aceite.jpg',hoy()+5,true,'Cupón de ejemplo. Uno por cliente.','todos'),
 ('supermercado','Ejemplo: cuscús Kayna 1 kg',null,'2,50 €','2 €','img/cuscus-kayna.jpg',hoy()+5,true,'Cupón de ejemplo. Uno por cliente.','todos');
