-- 004: Auntie's prices and "finished" list live in the database.
-- Run once in the Supabase SQL Editor, after 003. Safe to run again.
--
-- Finished items come back automatically every morning at her start time
-- (shop_settings.finished_reset_minutes, Ghana time = UTC). Nothing is changed by a
-- timer: an item only counts as finished if it was marked finished since the last
-- start time, and the app shows Auntie which items came back.

-- 1. Her start time, in minutes after midnight (360 = 6:00).
alter table public.shop_settings
  add column if not exists finished_reset_minutes integer not null default 360
  check (finished_reset_minutes between 0 and 1439);

-- 2. When each item was marked finished. Kept in step with is_finished by a trigger.
alter table public.items add column if not exists finished_at timestamptz;
update public.items set finished_at = now() where is_finished and finished_at is null;
update public.items set finished_at = null where not is_finished and finished_at is not null;

create or replace function public.items_finished_stamp()
returns trigger
language plpgsql
as $$
begin
  -- A fresh time when switched on, including an item still flagged from a previous day.
  if new.is_finished and (tg_op = 'INSERT' or not old.is_finished or old.finished_at is null or old.finished_at < public.day_start()) then
    new.finished_at := now();
  elsif not new.is_finished then
    new.finished_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists items_finished_stamp on public.items;
create trigger items_finished_stamp
  before insert or update of is_finished on public.items
  for each row execute function public.items_finished_stamp();

-- 3. The start of today's selling day: today at her start time, or yesterday's if that is still ahead.
create or replace function public.day_start()
returns timestamptz
language sql
stable
as $$
  with t as (
    select date_trunc('day', now(), 'UTC')
           + make_interval(mins => coalesce((select finished_reset_minutes from public.shop_settings limit 1), 360)) as x
  )
  select case when x > now() then x - interval '1 day' else x end from t;
$$;

-- 4. Safety net: refuse an order line for an item that is finished today, in case a
--    customer's phone had not caught up. Refused lines, voice-note lines (Auntie sorts
--    those out with the customer) and empty lines still go through.
create or replace function public.refuse_finished_items()
returns trigger
language plpgsql
as $$
declare
  v_name text;
begin
  if new.quantity > 0 and not coalesce(new.is_refused, false) and not coalesce(new.from_voice, false) then
    select name into v_name
    from public.items
    where id = new.item_id and is_finished and finished_at >= public.day_start();
    if found then
      raise exception 'ITEM_FINISHED:%', v_name;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists order_items_not_finished on public.order_items;
create trigger order_items_not_finished
  before insert on public.order_items
  for each row execute function public.refuse_finished_items();

-- 5. Sausage prices: everyone reads, only Auntie changes.
alter table public.item_sizes enable row level security;

drop policy if exists "anyone reads item sizes" on public.item_sizes;
create policy "anyone reads item sizes" on public.item_sizes for select using (true);

drop policy if exists "seller updates item sizes" on public.item_sizes;
create policy "seller updates item sizes" on public.item_sizes for update using (is_seller()) with check (is_seller());

-- 6. Send price, size and settings changes live to open phones (items is added in 003).
do $$
declare
  t text;
begin
  foreach t in array array['item_sizes', 'shop_settings'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
