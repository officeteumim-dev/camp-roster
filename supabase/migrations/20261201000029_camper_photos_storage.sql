-- Private bucket for camper pictures (Supabase only; skipped by the local database tests).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('camper-photos', 'camper-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
create policy photos_read on storage.objects for select to authenticated using (bucket_id = 'camper-photos' and public.photo_file_ok(name, 'see'));
create policy photos_upload on storage.objects for insert to authenticated with check (bucket_id = 'camper-photos' and public.photo_file_ok(name, 'change'));
create policy photos_delete on storage.objects for delete to authenticated using (bucket_id = 'camper-photos' and public.photo_file_ok(name, 'change'));
