-- KNUST Waakye: delivery details, the pay-when-you-collect unlock, and deposits.
-- Run this whole file once in the Supabase SQL Editor, after 001_ordering.sql.
-- It is safe to run again.
--
-- Rules it enforces (the app shows the same rules, but the database decides):
--   * "Pay when I collect" unlocks after `unlock_after_orders` paid orders,
--     or earlier if Auntie unlocks the customer. Auntie can also lock anyone.
--   * Every pay-when-you-collect order needs a MoMo deposit before it is created:
--     deposit_small if the food is up to deposit_threshold, deposit_large above it.
--   * The stored order total includes the delivery fee.
-- MoMo is still simulated: these functions trust the app's payment result.

-- 1. Shop settings (one row) --------------------------------------------------
create table if not exists public.shop_settings (
  id boolean primary key default true check (id),
  delivery_fee_pesewas      integer not null default 500  check (delivery_fee_pesewas >= 0),
  unlock_after_orders       integer not null default 5    check (unlock_after_orders >= 0),
  deposit_small_pesewas     integer not null default 800  check (deposit_small_pesewas >= 0),
  deposit_large_pesewas     integer not null default 2000 check (deposit_large_pesewas >= 0),
  deposit_threshold_pesewas integer not null default 2000 check (deposit_threshold_pesewas > 0),
  updated_at timestamptz not null default now()
);
insert into public.shop_settings (id) values (true) on conflict (id) do nothing;

alter table public.shop_settings enable row level security;
drop policy if exists "anyone reads settings" on public.shop_settings;
drop policy if exists "seller writes settings" on public.shop_settings;
create policy "anyone reads settings" on public.shop_settings for select using (true);
create policy "seller writes settings" on public.shop_settings for all using (is_seller()) with check (is_seller());

-- 2. New order columns --------------------------------------------------------
alter table public.orders
  add column if not exists fulfil text not null default 'pickup',
  add column if not exists delivery_address text,
  add column if not exists delivery_fee_pesewas integer not null default 0,
  add column if not exists deposit_pesewas integer not null default 0;

alter table public.orders drop constraint if exists orders_fulfil_check;
alter table public.orders add constraint orders_fulfil_check check (fulfil in ('pickup', 'delivery'));
alter table public.orders drop constraint if exists orders_delivery_needs_address;
alter table public.orders add constraint orders_delivery_needs_address
  check (fulfil = 'pickup' or nullif(trim(delivery_address), '') is not null);
alter table public.orders drop constraint if exists orders_delivery_fee_check;
alter table public.orders add constraint orders_delivery_fee_check check (delivery_fee_pesewas >= 0);
alter table public.orders drop constraint if exists orders_deposit_check;
alter table public.orders add constraint orders_deposit_check check (deposit_pesewas >= 0);

-- A voice order reaches Auntie before the customer chooses how to pay: pay_mode is empty until then.
alter table public.orders alter column pay_mode drop not null;

-- 3. Paid-order count ---------------------------------------------------------
-- customers.completed_payments counts orders that became paid (MoMo or cash).
create or replace function public.track_completed_payments()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.payment_status = 'paid' and old.payment_status is distinct from 'paid' then
    update public.customers set completed_payments = completed_payments + 1 where id = new.customer_id;
  elsif old.payment_status = 'paid' and new.payment_status is distinct from 'paid' then
    update public.customers set completed_payments = greatest(0, completed_payments - 1) where id = new.customer_id;
  end if;
  return new;
end;
$$;

drop trigger if exists orders_completed_payments on public.orders;
create trigger orders_completed_payments
  after update of payment_status on public.orders
  for each row execute function public.track_completed_payments();

-- One-time catch-up from orders already paid.
update public.customers c
set completed_payments = (select count(*) from public.orders o where o.customer_id = c.id and o.payment_status = 'paid');

-- 4. Helpers ------------------------------------------------------------------
create or replace function public.pay_later_unlocked(p_customer uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(c.pay_later_override, c.completed_payments >= s.unlock_after_orders)
  from public.customers c cross join public.shop_settings s
  where c.id = p_customer;
$$;

create or replace function public.deposit_for(p_food_pesewas integer)
returns integer
language sql
stable
set search_path = public
as $$
  select case when p_food_pesewas <= deposit_threshold_pesewas then deposit_small_pesewas else deposit_large_pesewas end
  from public.shop_settings;
$$;

-- Records a successful (simulated) MoMo deposit and puts it on the order.
create or replace function public.take_deposit(p_order uuid, p_food_pesewas integer, p_deposit jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_amount integer := public.deposit_for(p_food_pesewas);
begin
  if p_deposit is null then
    raise exception 'DEPOSIT_REQUIRED: pay the deposit by MoMo first';
  end if;
  insert into public.payments (order_id, network, amount_pesewas, status, reference, is_deposit, cleared_at)
  values (p_order, p_deposit ->> 'network', v_amount, 'success', p_deposit ->> 'reference', true, now());
  update public.orders set deposit_pesewas = v_amount where id = p_order;
  return v_amount;
end;
$$;

-- 5. Place an order (replaces the version in 001) -----------------------------
drop function if exists public.place_order(text, text, timestamptz, text, text, jsonb);

create or replace function public.place_order(
  p_order_code text,
  p_pickup_code text,
  p_pickup_at timestamptz,
  p_pay_mode text,          -- 'now', 'on_collection', or null (voice order, not chosen yet)
  p_voice_note_url text,
  p_packs jsonb,
  p_fulfil text,
  p_delivery_address text,
  p_deposit jsonb           -- { "network", "reference" } of the deposit, or null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order uuid;
  v_pack uuid;
  v_food integer := 0;
  v_fee integer := 0;
  v_n integer := 0;
  v_pk jsonb;
  v_ln jsonb;
  v_item public.items;
  v_qty integer;
  v_price integer;
  v_amount integer;
  v_refused boolean;
  v_voice boolean;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  if not exists (select 1 from public.customers where id = auth.uid()) then
    raise exception 'Customer profile missing: save your name first';
  end if;
  if jsonb_typeof(p_packs) is distinct from 'array' or jsonb_array_length(p_packs) = 0 then
    raise exception 'An order needs at least one pack';
  end if;
  if coalesce(p_fulfil, 'pickup') not in ('pickup', 'delivery') then
    raise exception 'Bad fulfilment';
  end if;
  if p_fulfil = 'delivery' and nullif(trim(p_delivery_address), '') is null then
    raise exception 'A delivery needs an address';
  end if;
  if p_pay_mode = 'on_collection' and not public.pay_later_unlocked(auth.uid()) then
    raise exception 'PAY_LATER_LOCKED: pay by MoMo until pay-when-you-collect unlocks';
  end if;
  if p_pay_mode = 'on_collection' and p_deposit is null then
    raise exception 'DEPOSIT_REQUIRED: pay the deposit by MoMo first';
  end if;

  if p_fulfil = 'delivery' then
    select delivery_fee_pesewas into v_fee from public.shop_settings;
  end if;

  insert into public.orders (order_code, pickup_code, customer_id, pay_mode, pickup_at, voice_note_url, fulfil, delivery_address, delivery_fee_pesewas)
  values (p_order_code, p_pickup_code, auth.uid(), p_pay_mode, p_pickup_at, p_voice_note_url,
          coalesce(p_fulfil, 'pickup'), case when p_fulfil = 'delivery' then trim(p_delivery_address) end, v_fee)
  returning id into v_order;

  for v_pk in select value from jsonb_array_elements(p_packs) loop
    v_n := v_n + 1;
    insert into public.packs (order_id, pack_number) values (v_order, v_n) returning id into v_pack;

    for v_ln in select value from jsonb_array_elements(coalesce(v_pk -> 'items', '[]'::jsonb)) loop
      select * into v_item from public.items where id = (v_ln ->> 'item_id')::uuid;
      if not found then
        raise exception 'Unknown item %', v_ln ->> 'item_id';
      end if;

      v_qty := coalesce((v_ln ->> 'quantity')::integer, 1);
      v_refused := coalesce((v_ln ->> 'is_refused')::boolean, false);
      v_voice := coalesce((v_ln ->> 'from_voice')::boolean, false);
      if v_qty < 0 then
        raise exception 'Bad quantity for %', v_item.name;
      end if;

      if v_refused or v_qty = 0 then
        v_qty := 0; v_price := 0; v_amount := 0;
      elsif v_item.pricing_mode = 'stepped' then
        v_amount := (v_ln ->> 'amount_pesewas')::integer;
        if v_amount is null or v_amount <= 0
           or v_amount % v_item.step_pesewas <> 0
           or (not v_voice and v_amount < v_item.min_pesewas) then
          raise exception 'Bad amount for %', v_item.name;
        end if;
        v_qty := 1; v_price := v_amount;
      elsif v_item.pricing_mode = 'fixed' then
        v_price := v_item.unit_pesewas; v_amount := v_price * v_qty;
      elsif v_item.pricing_mode = 'sized' then
        select price_pesewas into v_price
        from public.item_sizes
        where item_id = v_item.id and label = v_ln ->> 'size_label';
        if v_price is null then
          raise exception 'Bad size for %', v_item.name;
        end if;
        v_amount := v_price * v_qty;
      else
        v_price := 0; v_amount := 0;
      end if;

      insert into public.order_items
        (pack_id, item_id, size_label, quantity, amount_pesewas, price_at_order, is_refused, is_uncertain, from_voice)
      values
        (v_pack, v_item.id, v_ln ->> 'size_label', v_qty, v_amount, v_price, v_refused,
         coalesce((v_ln ->> 'is_uncertain')::boolean, false), v_voice);

      v_food := v_food + v_amount;
    end loop;
  end loop;

  update public.orders set total_pesewas = v_food + v_fee where id = v_order;
  if p_pay_mode = 'on_collection' then
    perform public.take_deposit(v_order, v_food, p_deposit);
  end if;
  return v_order;
end;
$$;

-- 6. Choose or change how an existing order is paid (replaces the version in 001)
drop function if exists public.set_pay_mode(text, text);

create or replace function public.set_pay_mode(p_order_code text, p_pay_mode text, p_deposit jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
begin
  if p_pay_mode not in ('now', 'on_collection') then
    raise exception 'Bad pay mode';
  end if;
  select * into v_order from public.orders where order_code = p_order_code and customer_id = auth.uid();
  if not found then
    raise exception 'Order not found';
  end if;
  if v_order.payment_status = 'paid' or v_order.deposit_pesewas > 0 then
    raise exception 'This order is already paid for';
  end if;
  if p_pay_mode = 'on_collection' and not public.pay_later_unlocked(auth.uid()) then
    raise exception 'PAY_LATER_LOCKED: pay by MoMo until pay-when-you-collect unlocks';
  end if;

  update public.orders set pay_mode = p_pay_mode where id = v_order.id;
  if p_pay_mode = 'on_collection' then
    perform public.take_deposit(v_order.id, v_order.total_pesewas - v_order.delivery_fee_pesewas, p_deposit);
  end if;
end;
$$;

-- 7. Record a (simulated) full MoMo payment ----------------------------------
-- p_status: 'pending' when the prompt is sent, then 'success' or 'failed'.
create or replace function public.record_payment(p_order_code text, p_status text, p_network text, p_reference text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
begin
  if p_status not in ('pending', 'success', 'failed') then
    raise exception 'Bad payment status';
  end if;
  select * into v_order from public.orders where order_code = p_order_code and customer_id = auth.uid();
  if not found then
    raise exception 'Order not found';
  end if;
  if v_order.pay_mode is distinct from 'now' then
    raise exception 'This order is not paid by MoMo';
  end if;
  if v_order.payment_status = 'paid' then
    return;
  end if;

  if p_status = 'pending' then
    update public.orders set payment_status = 'pending' where id = v_order.id;
    return;
  end if;

  insert into public.payments (order_id, network, amount_pesewas, status, reference, is_deposit, cleared_at)
  values (v_order.id, p_network, v_order.total_pesewas, p_status, p_reference, false,
          case when p_status = 'success' then now() end);
  update public.orders
  set payment_status = case when p_status = 'success' then 'paid' else 'unpaid' end
  where id = v_order.id;
end;
$$;

-- 8. Permissions: only signed-in users may call these --------------------------
revoke all on function public.place_order(text, text, timestamptz, text, text, jsonb, text, text, jsonb) from public, anon;
revoke all on function public.set_pay_mode(text, text, jsonb) from public, anon;
revoke all on function public.record_payment(text, text, text, text) from public, anon;
revoke all on function public.take_deposit(uuid, integer, jsonb) from public, anon, authenticated;
revoke all on function public.pay_later_unlocked(uuid) from public, anon, authenticated;
grant execute on function public.place_order(text, text, timestamptz, text, text, jsonb, text, text, jsonb) to authenticated;
grant execute on function public.set_pay_mode(text, text, jsonb) to authenticated;
grant execute on function public.record_payment(text, text, text, text) to authenticated;
