-- Camper photos: one picture per camper, kept in a private bucket. Who may see or change them is its own
-- item in "Who can see what" (directors always; office see and change, infirmary see by default).
alter table public.campers add column if not exists photo_path text;

create or replace function public.seed_photo_permission(p_camp uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.perm_items (camp_id, key, label, help, kind, sort)
  values (p_camp, 'photos', 'Camper photos', 'Each camper''s picture. Change: add, replace or remove pictures', 'builtin', 16)
  on conflict do nothing;
  insert into public.permissions (camp_id, role_key, item_key, can_see, can_change)
  select p_camp, 'office', 'photos', true, true where exists (select 1 from public.roles where camp_id = p_camp and key = 'office')
  on conflict do nothing;
  insert into public.permissions (camp_id, role_key, item_key, can_see, can_change)
  select p_camp, 'infirmary', 'photos', true, false where exists (select 1 from public.roles where camp_id = p_camp and key = 'infirmary')
  on conflict do nothing;
end $$;
select public.seed_photo_permission(id) from public.camps;
create or replace function public.seed_photo_permission_trigger() returns trigger
language plpgsql security definer set search_path = public as $$ begin perform public.seed_photo_permission(new.id); return new; end $$;
create trigger camps_seed_zz_photos after insert on public.camps for each row execute function public.seed_photo_permission_trigger();
grant execute on function public.seed_photo_permission(uuid) to service_role;

-- Files are named <camp id>/<camper id>/photo-….jpg (and thumb-….jpg beside it).
create or replace function public.photo_file_ok(p_name text, p_mode text) returns boolean
language sql stable security definer set search_path = public as $$
  select split_part(p_name, '/', 1) ~ '^[0-9a-f-]{36}$' and public.can(split_part(p_name, '/', 1)::uuid, 'photos', p_mode)
$$;
grant execute on function public.photo_file_ok(text, text) to authenticated;

-- Who has a picture (the path is only useful to someone the bucket lets in).
create or replace function public.camper_photos(p_camp uuid) returns table (camper_id uuid, external_id text, photo_path text)
language sql stable security definer set search_path = public as $$
  select c.id, c.external_id, c.photo_path from public.campers c
  where c.camp_id = p_camp and c.active and public.can(p_camp, 'photos', 'see')
$$;
grant execute on function public.camper_photos(uuid) to authenticated;

-- Records (or clears, with null) a camper's picture. The file must sit in that camper's own folder.
create or replace function public.set_camper_photo(p_camper uuid, p_path text) returns void
language plpgsql security definer set search_path = public as $$
declare v_camp uuid;
begin
  select camp_id into v_camp from public.campers where id = p_camper;
  if v_camp is null or not public.can(v_camp, 'photos', 'change') then raise exception 'Not allowed'; end if;
  if p_path is not null and p_path not like v_camp::text || '/' || p_camper::text || '/photo-%' then raise exception 'Wrong folder for this camper'; end if;
  update public.campers set photo_path = p_path where id = p_camper;
end $$;
grant execute on function public.set_camper_photo(uuid, text) to authenticated;
