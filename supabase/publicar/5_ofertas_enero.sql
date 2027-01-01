-- Lo que pidió el encargado el 1-1-2027: «mete las ofertas de los vídeos en la app y metemos productos». Se ejecuta una vez, con la v30 ya publicada (las fotos van en ella).
-- Las doce de su vídeo del 31-12 (las mismas que su web) y, de las que ya manda la caja, cuatro con buena foto que estaban guardadas.
-- Los dátiles en rama también están en la caja, al mismo precio, pero con la misma foto que el dátil a granel: salen estos, con la del vídeo.
-- Sin día de fin: no quiso fechas. Se quitan con un toque en Gestión, Ofertas. Repetirlo no las duplica.
begin;
insert into ofertas(negocio, orden, titulo, cantidad, descripcion, precio_ahora, foto_url, desde, activa)
select 'supermercado', x.*, hoy(), true from (values
  (1, '30 huevos', 'El cartón', '2,40 € la docena', '6 €', 'img/ofertas/v-huevos-ll.webp'),
  (2, 'Cuscús Kayna o Nor''Dar', '1 kg', null, '1,50 €', 'img/ofertas/v-cuscus.webp'),
  (3, 'Aceite de oliva de Marruecos', '5 litros', '7 € el litro', '35 €', 'img/ofertas/v-aceite-5l.webp'),
  (6, 'Zumos Don Simón', '2 zumos', null, '1,50 €', 'img/ofertas/v-zumos.webp'),
  (7, 'Dátiles Premium Dates', '2 cajas de 1 kg', '4 € el kilo', '7,99 €', 'img/ofertas/v-datiles-premium.webp'),
  (8, 'Salsa Nawhal''s', '950 ml', '6,84 € el litro', '6,50 €', 'img/ofertas/v-salsa-nawhals.webp'),
  (9, 'Almendras pequeñas', '1 kg', null, '7,50 €', 'img/ofertas/v-almendras.webp'),
  (10, 'Vinagre El Baraka', '50 cl', '2 € el litro', '1 €', 'img/ofertas/v-vinagre.webp'),
  (13, 'Cacahuetes con piel', '1 kg', null, '1,99 €', 'img/ofertas/v-cacahuetes.webp'),
  (13, 'Dátiles en rama', '1 kg', null, '4,99 €', 'img/ofertas/v-datiles-rama.webp'),
  (14, 'Tomate Aicha', '105 g', '9,52 € el kilo', '1 €', 'img/ofertas/v-tomate-aicha.webp'),
  (16, 'Higos secos de Marruecos', '500 g', '7 € el kilo', '3,50 €', 'img/ofertas/v-higos.webp')
) x(orden, titulo, cantidad, descripcion, precio_ahora, foto_url)
where not exists (select 1 from ofertas o where o.negocio = 'supermercado' and o.foto_url = x.foto_url);
-- Chocolinas, Lindor, Yerba Pajarito y zumo Disfruta
update ofertas set oculta = false where negocio = 'supermercado' and activa and caja_ref in ('visor:or05', 'visor:o10', 'visor:o11', 'visor:o12');
commit;
select count(*) as salen_en_la_app from ofertas where negocio = 'supermercado' and activa and not oculta and not cupon;
