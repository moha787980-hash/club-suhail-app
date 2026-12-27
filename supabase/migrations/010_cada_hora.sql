-- Cada hora, una copia (si algo ha cambiado). Cada noche se borra el detalle de los tickets de hace más de 24 meses.
-- Va aparte, como la 007, porque usa pg_cron: si fallara, no afecta a lo demás y la copia se puede hacer a mano en Gestión.
create extension if not exists pg_cron;
select cron.schedule('club-suhail-copia', '5 * * * *', 'select copias.hacer()');
select cron.schedule('club-suhail-tickets', '20 3 * * *', 'select public.limpia_tickets()');
