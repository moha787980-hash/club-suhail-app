-- Lo que pidió el encargado el 2-1-2027: «en la app pon ofertas solo fin de semana», y los perfumes de sus vídeos. Se ejecuta una vez, con la 013 pasada y la v31 publicada (las fotos van en ella).
-- Los diez perfumes llevan el precio que él puso en su web y dice en los vídeos. Es el de siempre, no una oferta: salen todos los días. El Asad ya está, en las ofertas.
-- Solo el Supermercado. Se apaga con un toque en Gestión, Ofertas. Repetirlo no los duplica.
begin;
insert into ofertas(negocio, orden, titulo, cantidad, precio_ahora, foto_url, desde, activa, siempre)
select 'supermercado', x.o, x.t, 'Perfume Lattafa, 100 ml', x.p, 'img/ofertas/p-' || x.f || '.webp', hoy(), true, true from (values
  (51, 'Khamrah', '24,95 €', 'khamrah'),
  (52, 'Yara', '20 €', 'yara'),
  (53, 'Eclaire', '24,95 €', 'eclaire'),
  (54, 'Asad Bourbon', '21,95 €', 'asad-bourbon'),
  (55, 'Yara Candy', '20 €', 'yara-candy'),
  (56, 'Fakhar Black', '23,99 €', 'fakhar-black'),
  (57, 'Badee Al Oud Amethyst', '26,99 €', 'badee-al-oud'),
  (58, 'The Kingdom Man', '27,95 €', 'the-kingdom-man'),
  (59, 'Layaan', '24,95 €', 'layaan'),
  (60, 'Qimmah Women', '19,99 €', 'qimmah-women')) x(o, t, p, f)
where not exists (select 1 from ofertas y where y.negocio = 'supermercado' and y.foto_url = 'img/ofertas/p-' || x.f || '.webp');
update negocios set ofertas_finde = true where id = 'supermercado' and not ofertas_finde;
commit;
select count(*) filter (where siempre) todos_los_dias, count(*) filter (where not siempre) fin_de_semana from app_ofertas() where negocio = 'supermercado';
