-- Las ofertas de la app desde el primer día. Se ejecuta una vez, después de la 008.
-- Salen las cinco que eligió el encargado el 26-12-2026: Dátiles Goul-Ih, dátil a granel de medio kilo, Playadito, Caja Roja de 21 y Asad negro.
-- Las demás que están puestas en la caja (Caja Suhail 14.5) quedan guardadas sin salir: se ponen con un toque en Gestión, Ofertas.
-- Cuando la caja tenga el enlace (14.6), las manda ella sola y esto se va poniendo al día sin hacer nada: se reconocen por «caja_ref».
begin;
-- las que se pusieron a mano se ocultan, porque en la caja están con su precio de ahora. Siguen guardadas en Gestión, Ofertas, «Las de antes»
update ofertas set activa = false where negocio = 'supermercado' and caja_ref is null and not cupon and activa and titulo <> 'Asad negro';
insert into ofertas(negocio, orden, caja_ref, titulo, cantidad, descripcion, precio_ahora, precio_antes, etiqueta, foto_url, foto_hash, desde, activa, oculta)
select 'supermercado', x.*, hoy(), true, x.ref not in ('visor:o03', 'visor:o05', 'visor:or04', 'visor:o08') from (values
  (1, 'visor:or01', 'Dátil Medjoul', '1 kg', 'Natural Medjoul Dates', '14 €', null, null, 'img/ofertas/fr01-ll.webp', 'fabricafr01'),
  (2, 'visor:or02', 'Dátil Medjoul', '1 kg', 'Natural Medjoul Dates', '13 €', null, null, 'img/ofertas/fr02-ll.webp', 'fabricafr02'),
  (3, 'visor:or03', 'Dátil Medjoul', '1 kg', 'Natural Medjoul Dates', '9,99 €', null, null, 'img/ofertas/fr03-ll.webp', 'fabricafr03'),
  (4, 'visor:or04', 'Yerba Mate Playadito', '1 kg', null, '6,50 €', null, 'Oferta limitada', 'img/ofertas/fr04-ap.webp', 'fabricafr04'),
  (5, 'visor:or05', 'Chocolinas', '170 g', '8,82 €/kg', '1,50 €', null, null, 'img/ofertas/fr05.webp', 'fabricafr05'),
  (6, 'visor:or06', 'Termos para tu mate', 'Desde', null, '9,99 €', null, null, 'img/ofertas/fr06.webp', 'fabricafr06'),
  (7, 'visor:or07', 'Especias bote 100 g', 'Llevando 5 o más', 'Menos de 5: 1,50 € la unidad', '1 €', null, null, 'img/ofertas/fr07-ll.webp', 'fabricafr07'),
  (8, 'visor:o01', 'Dátil Algeria', '2 kg', 'Sale a 4,99 € el kilo', '9,99 €', '10,99 €', 'Nuevo', 'img/ofertas/f01.webp', 'fabricaf01'),
  (9, 'visor:o02', 'Dátiles en rama', '1 kg', 'Rama incluida en el peso', '4,99 €', null, null, 'img/ofertas/f02-ll.webp', 'fabricaf02'),
  (10, 'visor:o03', 'Dátiles Goul-Ih', '1 kg', null, '3,99 €', '5,99 €', null, 'img/ofertas/f03.webp', 'fabricaf03'),
  (11, 'visor:o04', 'Dátil Túnez', '1 kg', 'Deglet Nour', '4,50 €', '4,99 €', null, 'img/ofertas/f04.webp', 'fabricaf04'),
  (12, 'visor:o05', 'Dátil a granel', '500 g', null, '2,50 €', null, null, 'img/ofertas/f05-ll.webp', 'fabricaf05'),
  (13, 'visor:o06', 'Mantecados Fuentes', 'Surtido', 'Surtido de mantecados y polvorones', '3,99 €', null, null, 'img/ofertas/f06.webp', 'fabricaf06'),
  (14, 'visor:o07', 'Mantecados a granel', '1 kg', null, '3,99 €', null, null, 'img/ofertas/f07-ll.webp', 'fabricaf07'),
  (15, 'visor:o08', 'Caja Roja Nestlé', '21 bombones', '11 variedades', '6,95 €', null, null, 'img/ofertas/f08.webp', 'fabricaf08'),
  (16, 'visor:o09', 'Caja Roja Nestlé', '42 bombones', '11 variedades', '12,95 €', null, 'Oferta fin de semana', 'img/ofertas/f09.webp', 'fabricaf09'),
  (17, 'visor:o10', 'Lindor Lindt', '200 g', 'Chocolate con leche', '8,99 €', null, null, 'img/ofertas/f10.webp', 'fabricaf10'),
  (18, 'visor:o11', 'Yerba Mate Pajarito', '500 g', null, '4,50 €', null, null, 'img/ofertas/f11.webp', 'fabricaf11'),
  (19, 'visor:o12', 'Zumo Disfruta', '1 L', 'Plátano o multifrutas', '1 €', null, null, 'img/ofertas/f12.webp', 'fabricaf12'),
  (20, 'visor:o13', 'Mortadela de pollo', '850 g', 'La Campera', '6 €', null, null, 'img/ofertas/f13.webp', 'fabricaf13'),
  (21, 'visor:o14', 'Tchicha Chatar', '1 kg', 'Fina o media', '1,99 €', '2,50 €', null, 'img/ofertas/f14.webp', 'fabricaf14'),
  (22, 'visor:o15', 'Nuez sin piel', '1 kg', 'A granel', '9,99 €', null, null, 'img/ofertas/f15.webp', 'fabricaf15'),
  (23, 'visor:o17', 'Manta Colorado', '1 manta + bolsa', 'Especial invierno', '24,99 €', null, null, 'img/ofertas/f17-ll.webp', 'fabricaf17'),
  (24, 'visor:o18', 'Pechuga de pollo', '1 kg', 'Fresca, entera', '6,99 €', null, null, 'img/ofertas/f18-ll.webp', 'fabricaf18'),
  (25, 'pf:asad-black+yara-pink-100-ml', 'Asad Black + Yara Pink', '2 perfumes', null, '40 €', null, null, 'img/ofertas/p-asad-yara.webp', null),
  (26, 'pf:badee-al-oud-amethyst+badee-al-oud-honor-glory+badee-al-oud-sublime', 'Lattafa a elegir', '2 perfumes', 'Badee Al Oud Sublime, Badee Al Oud Amethyst o Badee Al Oud Honor & Glory', '45 €', null, null, 'img/ofertas/p-badee.webp', null),
  (27, 'pf:afeef+beyond-precious', 'Afeef o Beyond Precious', '2 perfumes', null, '65 €', null, null, 'img/ofertas/p-afeef-beyond.webp', null),
  (28, 'pf:al-qiam-gold', 'Al Qiam Gold', '2 perfumes', null, '55 €', null, null, 'img/ofertas/p-qiam.webp', null),
  (29, 'pf:club-de-nuit-bling+club-de-nuit-intense-man', 'Club de Nuit Intense Man o Club de Nuit Bling', '2 perfumes', null, '70 €', null, null, 'img/ofertas/p-nuit.webp', null),
  (30, 'pf:club-de-nuit-absolu+club-de-nuit-elite', 'Club de Nuit Elite o Club de Nuit Absolu', '2 perfumes', null, '80 €', null, null, 'img/ofertas/p-elite.webp', null)
) x(orden, ref, titulo, cantidad, descripcion, precio_ahora, precio_antes, etiqueta, foto_url, foto_hash)
on conflict (negocio, caja_ref) where caja_ref is not null do update set oculta = excluded.oculta, activa = true;   -- si la caja ya las ha mandado, el nombre y el precio son los de la caja
-- el Asad negro está en la caja como producto («Asad Black»), no como oferta: se pone aquí, la última. Allí tiene que costar lo mismo, 19,99 €
insert into ofertas(negocio, orden, titulo, cantidad, precio_ahora, foto_url, desde, activa)
select 'supermercado', 99, 'Asad negro', '100 ml', '19,99 €', 'img/ofertas/p-asad.webp', hoy(), true
where not exists (select 1 from ofertas where negocio = 'supermercado' and caja_ref is null and titulo = 'Asad negro');
commit;
select count(*) || ' ofertas en la app del Supermercado' que from app_ofertas() where negocio = 'supermercado';
