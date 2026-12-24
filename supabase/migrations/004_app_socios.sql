-- BORRADOR: sin probar. No aplicar en producción todavía.
-- App de las tres tiendas: tarjeta digital sin pasar por caja y borrar la cuenta desde la app.
-- Solo añade funciones: no cambia tablas ni datos.

-- Códigos digitales: 962 + una cifra del 5 al 9 + 8 al azar + la de control (EAN-13).
-- Así la caja los lee como cualquier tarjeta del Club y no coinciden con las de plástico.
create or replace function codigo_digital() returns text
language plpgsql volatile set search_path = public as $$
declare d text := '962' || (5 + floor(random() * 5))::int::text || lpad((floor(random() * 100000000))::bigint::text, 8, '0'); s int := 0;
begin
  for i in 1..12 loop s := s + substr(d, i, 1)::int * case when i % 2 = 0 then 3 else 1 end; end loop;
  return d || ((10 - s % 10) % 10)::text;
end $$;

create or replace function app_alta(p_nombre text, p_apellidos text, p_telefono text,
                                    p_acepta_datos boolean, p_acepta_ofertas boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare tel text := normalizar_tel(p_telefono); c clientes; r reglas; cod text;
begin
  if auth.uid() is null then raise exception 'inicia sesión'; end if;
  if mi_cliente() is not null then return jsonb_build_object('error', 'Este móvil ya tiene una cuenta abierta.'); end if;
  if not coalesce(p_acepta_datos, false) then return jsonb_build_object('error', 'Falta tu permiso para guardar tus datos.'); end if;
  if length(trim(coalesce(p_nombre,''))) not between 2 and 60 or length(coalesce(p_apellidos,'')) > 80 then
    return jsonb_build_object('error', 'Escribe tu nombre.'); end if;
  if tel !~ '^[6789][0-9]{8}$' then return jsonb_build_object('error', 'Escribe un teléfono de 9 cifras.'); end if;
  if (select count(*) from intentos_vincular where user_id = auth.uid() and fecha > now() - interval '1 hour') >= 5
     or (select count(*) from tarjetas where codigo ~ '^962[5-9]' and asignada > now() - interval '1 hour') >= 60 then
    return jsonb_build_object('error', 'Demasiados intentos. Prueba dentro de una hora.'); end if;
  if exists(select 1 from clientes where telefono = tel) then
    insert into intentos_vincular(telefono, user_id) values (tel, auth.uid());
    return jsonb_build_object('error', 'Ese teléfono ya tiene tarjeta. Entra con ella o pregunta en caja.');
  end if;
  insert into clientes(nombre, apellidos, telefono, tipo, acepta_datos, acepta_ofertas, consent_fecha)
  values (trim(p_nombre), nullif(trim(coalesce(p_apellidos,'')),''), tel, 'normal', true, coalesce(p_acepta_ofertas,false), now())
  returning * into c;
  loop
    cod := codigo_digital();
    insert into tarjetas(codigo, serie, estado, cliente_id, asignada)
    values (cod, 'supermercado', 'activa', c.id, now()) on conflict do nothing;
    exit when found;
  end loop;
  select * into r from reglas where negocio = 'supermercado';
  if found and r.puntos_bienvenida > 0 then
    update clientes set puntos = puntos + r.puntos_bienvenida where id = c.id returning * into c;
    insert into movimientos(cliente_id, negocio, tipo, puntos, detalle)
    values (c.id, 'supermercado', 'bono', r.puntos_bienvenida, 'Bienvenida Club Suhail');
  end if;
  insert into accesos(user_id, cliente_id) values (auth.uid(), c.id)
  on conflict (user_id) do update set cliente_id = excluded.cliente_id, creado = now();
  return resumen_cliente(c);
end $$;

-- El socio borra su cuenta. Igual que la baja que hace el encargado: se borran sus datos personales
-- y quedan los importes de las compras sin nombre.
create or replace function app_borrar_cuenta() returns void
language plpgsql security definer set search_path = public as $$
declare cli uuid := mi_cliente(); tel text;
begin
  if cli is null then raise exception 'no hay ninguna cuenta abierta'; end if;
  select telefono into tel from clientes where id = cli;
  delete from push_subs where cliente_id = cli;
  delete from intentos_vincular where telefono = tel or user_id = auth.uid();
  update canjes set estado = 'anulado' where cliente_id = cli and estado = 'pendiente';
  update tarjetas set estado='bloqueada', bloqueada=now(), motivo='baja del cliente' where cliente_id = cli and estado='activa';
  delete from accesos where cliente_id = cli;
  update clientes set nombre='(baja)', apellidos=null, telefono=null, email=null, user_id=null,
         acepta_ofertas=false, puntos=0, baja=now() where id = cli;
  perform auditar('baja_desde_app', jsonb_build_object('cliente', cli));
end $$;

revoke execute on function app_alta(text,text,text,boolean,boolean), app_borrar_cuenta(), codigo_digital() from public, anon;
grant execute on function app_alta(text,text,text,boolean,boolean), app_borrar_cuenta() to authenticated;
