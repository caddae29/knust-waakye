-- KNUST Waakye: Auntie's Open / Stopped switch and her "Cooked today" count.
-- Run this whole file once in the Supabase SQL Editor, after 004. Safe to run again.
--
-- Before this, both lived only in the memory of Auntie's phone: a reload put the
-- count back to 40 and the switch back on, and customers' phones never saw them.
-- Now they are saved in shop_settings, which every phone already reads and gets
-- live updates for (004). Only Auntie can change them ("seller writes settings").

alter table public.shop_settings
  add column if not exists taking_orders boolean not null default true;

alter table public.shop_settings
  add column if not exists cooked_packs integer not null default 40
  check (cooked_packs between 0 and 2000);

-- When the switch is off, new customer orders are refused by the database too,
-- so a phone that has not caught up yet still cannot send one. Auntie's own
-- account is not affected.
create or replace function public.orders_refuse_when_closed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not coalesce((select taking_orders from public.shop_settings limit 1), true)
     and not coalesce(public.is_seller(), false) then
    raise exception 'SHOP_CLOSED';
  end if;
  return new;
end;
$$;

drop trigger if exists orders_refuse_when_closed on public.orders;
create trigger orders_refuse_when_closed
  before insert on public.orders
  for each row execute function public.orders_refuse_when_closed();
