-- La tarea de cada noche (caducidad, avisos y cumpleaños), a las 4 de la mañana. Usa pg_cron, que Supabase trae gratis.
-- Va aparte para que, si fallara, no afecte a lo demás: también se puede lanzar a mano en Gestión.
create extension if not exists pg_cron;
select cron.schedule('club-suhail-diaria', '0 3 * * *', 'select public.tarea_diaria()');
