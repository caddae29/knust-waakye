--- 005: Roles are decided by the database, never by the app.
--- Run once in the Supabase SQL Editor, after 004. Safe to run again.
--
-- One sign-in page serves everyone: the app reads profiles.is_seller to decide
-- whether to show Auntie's screens. That choice is only for convenience. What a
-- person can actually see or change is enforced here, by row-level security:
-- every seller-only table already checks is_seller(), so a customer who forces
-- the seller screens open still only gets their own rows and every change is refused.

-- 1. Nobody can make themselves a seller through the app.
--    Seller accounts are created by you in this SQL Editor (which bypasses these rules):
--      insert into public.profiles (id, is_seller)
--      select id, true from auth.users where email = 'auntie@example.com'
--      on conflict (id) do update set is_seller = true;
alter table public.profiles enable row level security;

do $$
declare
  p record;
begin
  -- Remove any policy that lets an app user write to profiles; reading your own row stays.
  for p in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'profiles' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.profiles', p.policyname);
  end loop;
end $$;

revoke insert, update, delete on public.profiles from anon, authenticated;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for select using (id = auth.uid());

-- 2. Customers place orders only through place_order(), which checks prices, the
--    pay-later unlock and the deposit. Remove the direct insert route that let a
--    signed-in user write an order row with any total or payment status.
drop policy if exists "create orders" on public.orders;

-- 3. is_seller() must read profiles with its own rights, so the check works for
--    everyone without opening profiles up. (Recreated here in case it was not.)
create or replace function public.is_seller()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select is_seller from public.profiles where id = auth.uid()), false);
$$;

revoke all on function public.is_seller() from public;
grant execute on function public.is_seller() to anon, authenticated;
