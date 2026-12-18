-- KNUST Waakye: one MoMo number per customer account.
-- Run this whole file once in the Supabase SQL Editor. It is safe to run again.
--
-- A number counts as "the same" when its last 9 digits match, however it was
-- typed (024 455 9012, +233 24 455 9012, 233244559012 ...).

-- 1. save_customer refuses a number that another account already uses -------
--    Same as in 001, plus the check. The app shows "This number has been used
--    already" when it sees error code 23505.
create or replace function public.save_customer(p_name text, p_phone text)
returns public.customers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.customers;
  v_phone text := nullif(trim(p_phone), '');
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  if v_phone is not null and exists (
    select 1
    from public.customers c
    where c.id <> auth.uid()
      and c.phone is not null
      and right(regexp_replace(c.phone, '\D', '', 'g'), 9) = right(regexp_replace(v_phone, '\D', '', 'g'), 9)
  ) then
    raise exception 'This number has been used already'
      using errcode = '23505', detail = 'phone';
  end if;

  insert into public.customers (id, email, name, phone)
  values (auth.uid(), auth.jwt() ->> 'email', nullif(trim(p_name), ''), v_phone)
  on conflict (id) do update
    set name = coalesce(excluded.name, customers.name),
        phone = coalesce(excluded.phone, customers.phone)
  returning * into v_row;

  return v_row;
end;
$$;

-- 2. The database itself keeps numbers unique (also stops two sign-ups at the
--    same moment). Only added when no number is shared yet; otherwise it says
--    which numbers to sort out first, and step 1 still protects new sign-ups.
do $$
begin
  if exists (
    select 1
    from public.customers
    where phone is not null
    group by right(regexp_replace(phone, '\D', '', 'g'), 9)
    having count(*) > 1
  ) then
    raise notice 'Some numbers are already shared by more than one account, so the unique index was not added. See them with: select right(regexp_replace(phone, ''\D'', '''', ''g''), 9) as number, count(*) from public.customers where phone is not null group by 1 having count(*) > 1;';
  else
    create unique index if not exists customers_phone_unique
      on public.customers (right(regexp_replace(phone, '\D', '', 'g'), 9))
      where phone is not null;
  end if;
end;
$$;
