-- Showcase tables free themselves after an hour of quiet (20 Dec 2026).
-- The printed demo kit sends every prospect to the same table of Pativ Demo.
-- Once a table's orders are served and 45 minutes pass, the next phone that
-- scans it is held "waiting for the waiter" (private.session_looks_finished),
-- so the second prospect of the day would be stuck. The nightly reset
-- (ADR-107) is too late for that.
--
-- private.reset_showcase_live() takes an optional idle time: with it, only
-- open (or waiting) table sessions with no activity for that long are cleared
-- (no new order, waiter call or guest phone seen). A cron job runs it every 15
-- minutes with 60 minutes; the nightly run still clears everything.

drop function if exists private.reset_showcase_live(text);

create function private.reset_showcase_live(p_slug text default 'pativ-demo', p_idle interval default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_r uuid;
  v_open uuid[];
  v_orders integer;
  v_bills integer;
  v_requests integer;
  v_gsessions integer;
  v_tsessions integer;
begin
  if p_slug is distinct from 'pativ-demo' then
    raise exception using errcode = 'RS403', message = 'only the showcase cafe can be reset';
  end if;
  select id into v_r from public.restaurants where slug = p_slug;
  if v_r is null then
    return jsonb_build_object('orders', 0);
  end if;

  select coalesce(array_agg(t.id), '{}'::uuid[]) into v_open
  from public.table_sessions t
  where t.restaurant_id = v_r and t.closed_at is null
    and (p_idle is null or greatest(
          t.opened_at,
          (select max(o.placed_at) from public.orders o where o.table_session_id = t.id),
          (select max(greatest(s.created_at, s.last_pressed_at)) from public.service_requests s where s.table_session_id = t.id),
          (select max(g.last_seen_at) from public.guest_sessions g where g.table_session_id = t.id)
        ) < now() - p_idle);

  with d as (delete from public.orders where restaurant_id = v_r and table_session_id = any (v_open) returning 1)
  select count(*) into v_orders from d;
  with d as (delete from public.bills where restaurant_id = v_r and table_session_id = any (v_open) returning 1)
  select count(*) into v_bills from d;
  with d as (
    delete from public.service_requests
    where restaurant_id = v_r and (table_session_id = any (v_open) or (p_idle is null and status <> 'resolved'))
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

revoke execute on function private.reset_showcase_live(text, interval) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    if exists (select 1 from cron.job where jobname = 'pativ-showcase-idle-tables') then
      perform cron.unschedule('pativ-showcase-idle-tables');
    end if;
    perform cron.schedule('pativ-showcase-idle-tables', '*/15 * * * *',
      $job$select private.reset_showcase_live('pativ-demo', interval '60 minutes')$job$);
  else
    raise notice 'pg_cron is not available: idle showcase tables are not freed';
  end if;
end $$;
