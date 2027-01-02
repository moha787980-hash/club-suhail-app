-- «En la app pon ofertas solo fin de semana» (el encargado, 2-1-2027). Cada tienda lo enciende en Gestión, Ofertas. Repetirla no estropea nada.
-- Encendido: las ofertas salen el sábado y el domingo, con la hora de Madrid. Los cupones y las marcadas «todos los días» no cambian. Apagado: como siempre.
begin;
alter table negocios add column if not exists ofertas_finde boolean not null default false;  -- encendido: las ofertas, solo sábado y domingo
alter table ofertas  add column if not exists siempre boolean not null default false;        -- esta sale también entre semana

create or replace function app_ofertas() returns setof ofertas
language sql stable security definer set search_path = public as $$
  select o.* from ofertas o
  join negocios n on n.id = o.negocio
  left join clientes c on c.id = mi_cliente()
  where o.activa and not o.oculta and o.desde <= hoy() and (o.hasta is null or o.hasta >= hoy()) and (o.caja_ref is null or o.foto_url is not null)
    and (o.cupon or o.siempre or not n.ofertas_finde or extract(isodow from hoy()) in (6, 7))
    and (c.id is null or o.negocio = c.club or (c.club <> 'kebab' and o.negocio <> 'kebab'))
    and (o.cliente_id is null or o.cliente_id = c.id)
    and (o.segmento in ('todos', 'cliente')
         or (o.segmento = 'con_ofertas' and c.acepta_ofertas)
         or (o.segmento in ('normal','restaurante','premium') and c.tipo = o.segmento)
         or (o.segmento = 'nuevos' and c.alta > now() - interval '30 days')
         or (o.segmento = 'dormidos' and c.ultima_compra < now() - interval '30 days')
         or (o.segmento = 'cumple' and c.cumple in (select to_char(hoy() - g, 'MM-DD') from generate_series(0, 6) g)))
    and (o.segmento <> 'cliente' or o.cliente_id is not null)
  order by o.destacada desc, o.orden, o.creado desc;
$$;
commit;
