-- Datos de mentira para probar y enseñar la app. Solo en la base de pruebas.
update negocios set suma_puntos = true where id = 'kebab';
update reglas set centimos_por_tramo = 1000 where negocio = 'supermercado';
insert into recompensas(negocio,nombre,categoria,puntos,stock,foto_url) values
 ('kebab','Patatas fritas','Extras',20,50,'img/patatas.webp'),('kebab','Alitas de pollo','Alitas',30,50,'img/alitas.webp'),
 ('kebab','Kebab de pollo','Kebabs',50,50,'img/kebab.webp'),('kebab','Hamburguesa doble','Hamburguesas',70,50,'img/hamburguesa.webp'),('kebab','Kebab Box','Box',70,50,'img/kebabbox.webp');
update ofertas set cupon = true, condiciones = 'Un cupón por cliente. No se junta con otras ofertas.', hasta = hoy() + 7 where titulo = 'Nuevo Kebab Box';
