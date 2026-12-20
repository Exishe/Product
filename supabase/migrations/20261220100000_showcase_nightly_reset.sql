-- The showcase café resets itself every night (owner, 20 Dec 2026: "a better
-- demo"). Pativ Demo (slug pativ-demo) is what prospects see; a table left
-- open, an order still in the kitchen or a waiter call from yesterday made it
-- look broken in the next meeting. The nightly purge of ADR-050 only covers the
-- CI fixture (demo-cafe), and it deletes everything older than a day, which
-- would also wipe the history the owner's reports show.
--
-- This one removes only what is still open: every table session not closed,
-- with its orders (cascading to items, kitchen tickets, status history and
-- bill lines), its bills, waiter calls and guest sessions, plus any waiter
-- call still unresolved. Finished tables and their orders stay, so the
-- dashboard and reports keep their history. Menu, tables, staff and settings
-- are never touched.

create or replace function private.reset_showcase_live(p_slug text default 'pativ-demo') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_r uuid;
  v_open uuid[];
  v_orders integer;
  v_bills integer;
  v_requests integer;
  v_gsessions integer;
  v_tsessions integer;
begin
  -- Only the showcase café; any other slug is refused, so a mistyped call
  -- can never empty a real café.
  if p_slug is distinct from 'pativ-demo' then
    raise exception using errcode = 'RS403', message = 'only the showcase cafe can be reset';
  end if;
  select id into v_r from public.restaurants where slug = p_slug;
  if v_r is null then
    return jsonb_build_object('orders', 0);
  end if;

  select coalesce(array_agg(t.id), '{}'::uuid[]) into v_open
  from public.table_sessions t
  where t.restaurant_id = v_r and t.closed_at is null;

  with d as (delete from public.orders where restaurant_id = v_r and table_session_id = any (v_open) returning 1)
  select count(*) into v_orders from d;
  with d as (delete from public.bills where restaurant_id = v_r and table_session_id = any (v_open) returning 1)
  select count(*) into v_bills from d;
  with d as (
    delete from public.service_requests
    where restaurant_id = v_r and (table_session_id = any (v_open) or status <> 'resolved')
    returning 1)
  select count(*) into v_requests from d;
  with d as (
    delete from public.guest_sessions g
    where g.restaurant_id = v_r and g.table_session_id = any (v_open)
      and not exists (select 1 from public.orders o where o.guest_session_id = g.id)
      and not exists (select 1 from public.service_requests s where s.guest_session_id = g.id)
    returning 1)
  select count(*) into v_gsessions from d;
  with d as (
    delete from public.table_sessions t
    where t.restaurant_id = v_r and t.id = any (v_open)
      and not exists (select 1 from public.orders o where o.table_session_id = t.id)
      and not exists (select 1 from public.bills b where b.table_session_id = t.id)
      and not exists (select 1 from public.service_requests s where s.table_session_id = t.id)
      and not exists (select 1 from public.guest_sessions g where g.table_session_id = t.id)
    returning 1)
  select count(*) into v_tsessions from d;

  return jsonb_build_object(
    'orders', v_orders, 'bills', v_bills, 'service_requests', v_requests,
    'guest_sessions', v_gsessions, 'table_sessions', v_tsessions);
end $$;

revoke execute on function private.reset_showcase_live(text) from public, anon, authenticated;

-- 02:50 UTC = 06:50 in Yerevan: after the other purge jobs (02:40, 02:45),
-- before the first demo of the day.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    if exists (select 1 from cron.job where jobname = 'pativ-reset-showcase') then
      perform cron.unschedule('pativ-reset-showcase');
    end if;
    perform cron.schedule('pativ-reset-showcase', '50 2 * * *', $job$select private.reset_showcase_live()$job$);
  else
    raise notice 'pg_cron is not available: the showcase reset is not scheduled';
  end if;
end $$;
