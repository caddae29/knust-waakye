-- 003: Auntie uploads, replaces and removes item photos, and renames items.
-- Run once in the Supabase SQL Editor, after 001 and 002. Safe to run again.

-- 1. A fixed key per item, so renaming an item never breaks how the app recognises it.
alter table public.items add column if not exists app_key text;

update public.items set app_key = case lower(split_part(trim(name), ' ', 1))
    when 'waakye' then 'waakye'
    when 'gari' then 'gari'
    when 'salad' then 'salad'
    when 'spaghetti' then 'spaghetti'
    when 'beef' then 'beef'
    when 'wele' then 'wele'
    when 'egg' then 'egg'
    when 'sausage' then 'sausage'
    when 'shito' then 'shito'
    when 'chicken' then 'chicken'
  end
where app_key is null;

create unique index if not exists items_app_key_key on public.items (app_key);

-- 2. Clear a placeholder that was pasted into Wele's photo by mistake (and any other non-URL value).
update public.items set photo_url = null where photo_url is not null and photo_url not like 'http%';

-- 3. Everyone reads the menu; only Auntie (a seller) changes it.
alter table public.items enable row level security;

drop policy if exists "anyone reads items" on public.items;
create policy "anyone reads items" on public.items for select using (true);

drop policy if exists "seller updates items" on public.items;
create policy "seller updates items" on public.items for update using (is_seller()) with check (is_seller());

-- 4. Storage for the photos: public to view, images only, 5 MB each.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('item-photos', 'item-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "anyone views item photos" on storage.objects;
create policy "anyone views item photos" on storage.objects for select
  using (bucket_id = 'item-photos');

drop policy if exists "seller uploads item photos" on storage.objects;
create policy "seller uploads item photos" on storage.objects for insert
  with check (bucket_id = 'item-photos' and is_seller());

drop policy if exists "seller replaces item photos" on storage.objects;
create policy "seller replaces item photos" on storage.objects for update
  using (bucket_id = 'item-photos' and is_seller()) with check (bucket_id = 'item-photos' and is_seller());

drop policy if exists "seller deletes item photos" on storage.objects;
create policy "seller deletes item photos" on storage.objects for delete
  using (bucket_id = 'item-photos' and is_seller());

-- 5. Send item changes live to open phones, like orders.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'items'
  ) then
    alter publication supabase_realtime add table public.items;
  end if;
end $$;
