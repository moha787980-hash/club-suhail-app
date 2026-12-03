-- Fotos (ofertas, premios, negocios): bucket público de solo lectura; solo el administrador sube
insert into storage.buckets (id, name, public) values ('fotos', 'fotos', true) on conflict (id) do nothing;
create policy "fotos lectura" on storage.objects for select using (bucket_id = 'fotos');
create policy "fotos admin sube" on storage.objects for insert with check (bucket_id = 'fotos' and public.es_staff('admin'));
create policy "fotos admin borra" on storage.objects for delete using (bucket_id = 'fotos' and public.es_staff('admin'));
