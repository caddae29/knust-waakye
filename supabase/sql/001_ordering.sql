-- KNUST Waakye: database functions the app needs for ordering.
-- Run this whole file once in the Supabase SQL Editor. It is safe to run again.
--
-- Why functions instead of table policies: customers may only create the order
-- row itself, not its packs or items, and may not edit orders. These functions
-- run with the owner's rights but check everything themselves, and they work
-- out every price from the items / item_sizes tables, so a customer can never
-- send their own prices.

-- 1. Customer profile ---------------------------------------------------------
-- Creates or updates the signed-in user's own customers row.
create or replace function public.save_customer(p_name text, p_phone text)
returns public.customers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.customers;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  insert into public.customers (id, email, name, phone)
  values (auth.uid(), auth.jwt() ->> 'email', nullif(trim(p_name), ''), nullif(trim(p_phone), ''))
  on conflict (id) do update
    set name = coalesce(excluded.name, customers.name),
        phone = coalesce(excluded.phone, customers.phone)
  returning * into v_row;

  return v_row;
end;
$$;

-- 2. Place an order -----------------------------------------------------------
-- p_packs: [{ "items": [{ "item_id", "amount_pesewas", "quantity", "size_label",
--                          "is_refused", "is_uncertain", "from_voice" }] }]
-- A line with quantity 0 (or is_refused) is a note from the voice recording
-- (said "no salad", or not sure about "wele"). It costs nothing.
create or replace function public.place_order(
  p_order_code text,
  p_pickup_code text,
  p_pickup_at timestamptz,
  p_pay_mode text,
  p_voice_note_url text,
  p_packs jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order uuid;
  v_pack uuid;
  v_total integer := 0;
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

  insert into public.orders (order_code, pickup_code, customer_id, pay_mode, pickup_at, voice_note_url)
  values (p_order_code, p_pickup_code, auth.uid(), p_pay_mode, p_pickup_at, p_voice_note_url)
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
        -- Voice orders keep what the customer said, even below the minimum:
        -- Auntie checks the amount before she accepts the order.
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
      else -- free (shito)
        v_price := 0; v_amount := 0;
      end if;

      insert into public.order_items
        (pack_id, item_id, size_label, quantity, amount_pesewas, price_at_order, is_refused, is_uncertain, from_voice)
      values
        (v_pack, v_item.id, v_ln ->> 'size_label', v_qty, v_amount, v_price, v_refused,
         coalesce((v_ln ->> 'is_uncertain')::boolean, false), v_voice);

      v_total := v_total + v_amount;
    end loop;
  end loop;

  update public.orders set total_pesewas = v_total where id = v_order;
  return v_order;
end;
$$;

-- 3. Change how a customer pays for their own order ---------------------------
create or replace function public.set_pay_mode(p_order_code text, p_pay_mode text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_pay_mode not in ('now', 'on_collection') then
    raise exception 'Bad pay mode';
  end if;
  update public.orders
  set pay_mode = p_pay_mode
  where order_code = p_order_code
    and customer_id = auth.uid()
    and payment_status <> 'paid';
  if not found then
    raise exception 'Order not found';
  end if;
end;
$$;

-- Only signed-in users may call these.
revoke all on function public.save_customer(text, text) from public, anon;
revoke all on function public.place_order(text, text, timestamptz, text, text, jsonb) from public, anon;
revoke all on function public.set_pay_mode(text, text) from public, anon;
grant execute on function public.save_customer(text, text) to authenticated;
grant execute on function public.place_order(text, text, timestamptz, text, text, jsonb) to authenticated;
grant execute on function public.set_pay_mode(text, text) to authenticated;

-- 4. Live updates: Auntie's phone hears about new and changed orders ---------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;
end;
$$;

-- 5. Auntie's seller account (run separately, after editing the email) -------
-- First create her login: Dashboard -> Authentication -> Users -> Add user
-- (email + password, tick "Auto Confirm User"). Then replace the email below,
-- remove the leading "-- " and run these two statements:
--
-- insert into public.profiles (id, is_seller)
-- select u.id, true from auth.users u
-- where u.email = 'auntie@example.com'
--   and not exists (select 1 from public.profiles p where p.id = u.id);
--
-- update public.profiles set is_seller = true
-- where id = (select id from auth.users where email = 'auntie@example.com');
