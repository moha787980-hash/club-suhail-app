-- Horario y texto de las tiendas. La carta del Kebab va en 005_carta_kebab.sql.
-- Creado por herramientas/datos-tiendas.mjs.
update negocios set estado = 'activo', horario = coalesce(horario, 'Todos los días, de 9:00 a 21:00') where id = 'carniceria' and estado = 'proximamente';
update negocios set descripcion = 'Carne fresca de calidad, cortada al momento. Encarga tus cortes desde la app.' where id = 'carniceria' and descripcion like '%Muy pronto%';
update negocios set horario = coalesce(horario, 'De 10:00 a 20:00') where id = 'supermercado';
