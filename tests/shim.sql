-- Simula lo mínimo de Supabase para probar en local, con sus permisos de serie: allí lo que se crea en «public» nace abierto a todos, y si una migración olvida cerrarlo aquí se tiene que ver
do $$ begin if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; end if; end $$;
create schema auth;
create table auth.users(id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
grant usage on schema auth, public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
create schema if not exists storage;
create table storage.buckets(id text primary key, name text, public boolean);
create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text);
alter table storage.buckets enable row level security; alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role; grant all on storage.buckets, storage.objects to anon, authenticated, service_role;
