-- The showcase café's nightly reset (private.reset_showcase_live): open
-- activity goes, finished history and every other café stay.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned

reset role;
select set_config('request.jwt.claims', '', false);

insert into auth.users (id, email, is_anonymous, created_at) values
  ('5e0c0000-0000-0000-0000-000000000001', 'showcase-owner@example.am', false, now()),
  ('5e0c0000-0000-0000-0000-000000000002', 'other-owner@example.am', false, now());

select test.act_as('5e0c0000-0000-0000-0000-000000000001');
select api.create_restaurant('Pativ Demo', 'pativ-demo', 'Main', 'Owner') as r_show \gset
select test.act_as('5e0c0000-0000-0000-0000-000000000002');
select api.create_restaurant('Other cafe', 'showcase-other', 'Main', 'Owner') as r_other \gset
reset role;

-- One table with a session, a guest session, an order with an item, a bill and
-- a waiter call; the session is closed when p_closed.
create function pg_temp.add_table(p_r uuid, p_closed boolean) returns uuid language plpgsql as $$
declare
  v_l uuid; v_t uuid; v_ts uuid; v_u uuid; v_gs uuid; v_o uuid;
  v_n integer := 8000 + (random() * 900)::integer;
begin
  select id into v_l from public.locations where restaurant_id = p_r limit 1;
  insert into public.tables (restaurant_id, location_id, label)
  values (p_r, v_l, 'S' || v_n) returning id into v_t;
  insert into public.table_sessions (restaurant_id, location_id, table_id, opened_at)
  values (p_r, v_l, v_t, now() - interval '2 hours') returning id into v_ts;
  insert into auth.users (id, is_anonymous) values (gen_random_uuid(), true) returning id into v_u;
  insert into public.guest_sessions (restaurant_id, location_id, table_id, table_session_id, user_id, qr_version, created_at, expires_at)
  values (p_r, v_l, v_t, v_ts, v_u, 1, now() - interval '2 hours', now() + interval '1 day') returning id into v_gs;
  insert into public.orders (restaurant_id, location_id, table_id, table_session_id, guest_session_id, source, locale,
                             business_date, number, idempotency_key, request_hash, item_count, subtotal, total, placed_at)
  values (p_r, v_l, v_t, v_ts, v_gs, 'qr', 'hy', current_date, v_n, gen_random_uuid(), 'h', 1, 100, 100, now() - interval '2 hours')
  returning id into v_o;
  insert into public.order_items (restaurant_id, order_id, name_i18n, unit_price, quantity, line_total)
  values (p_r, v_o, '{"hy": "Թեյ"}', 100, 1, 100);
  insert into public.bills (restaurant_id, location_id, table_session_id, business_date, number, idempotency_key, opened_at)
  values (p_r, v_l, v_ts, current_date, v_n, gen_random_uuid(), now() - interval '2 hours');
  insert into public.service_requests (restaurant_id, location_id, table_id, table_session_id, guest_session_id, kind, created_at)
  values (p_r, v_l, v_t, v_ts, v_gs, 'call_waiter', now() - interval '2 hours');
  if p_closed then
    update public.service_requests set status = 'resolved' where table_session_id = v_ts;
    update public.table_sessions set closed_at = now() - interval '1 hour' where id = v_ts;
  end if;
  return v_ts;
end $$;

select pg_temp.add_table(:'r_show', false) as open_ts \gset
select pg_temp.add_table(:'r_show', true) as closed_ts \gset
select pg_temp.add_table(:'r_other', false) as other_ts \gset

-- Idle clean-up: a table quiet for two hours goes, one with a phone seen now stays.
select pg_temp.add_table(:'r_show', false) as idle_ts \gset
select pg_temp.add_table(:'r_show', false) as busy_ts \gset
update public.guest_sessions set last_seen_at = now() - interval '2 hours' where table_session_id in (:'idle_ts', :'open_ts');
update public.table_sessions set opened_at = now() - interval '2 hours' where id in (:'idle_ts', :'busy_ts', :'open_ts');
update public.service_requests set created_at = now() - interval '2 hours', last_pressed_at = now() - interval '2 hours' where table_session_id in (:'idle_ts', :'busy_ts', :'open_ts');
update public.guest_sessions set last_seen_at = now() where table_session_id = :'busy_ts';
select private.reset_showcase_live('pativ-demo', interval '60 minutes') as idle_res \gset
select test.ok(not exists (select 1 from public.table_sessions where id = :'idle_ts'), 'an idle table is freed');
select test.ok(exists (select 1 from public.table_sessions where id = :'busy_ts'), 'a table in use stays');
select test.ok(exists (select 1 from public.table_sessions where id = :'closed_ts'), 'the idle run keeps finished tables');
select test.ok(exists (select 1 from public.table_sessions where id = :'other_ts'), 'the idle run keeps other cafés');
-- the busy table goes in the full nightly run below
select test.ok((:'idle_res'::jsonb ->> 'orders')::integer = 2, 'the idle run removed the two quiet tables'' orders');
select count(*) as show_tables_before from public.tables where restaurant_id = :'r_show' \gset
select count(*) as show_items_before from public.items where restaurant_id = :'r_show' \gset

-- Only the server may run it
select test.act_as('5e0c0000-0000-0000-0000-000000000001');
select test.fails('select private.reset_showcase_live()', '%permission denied%', 'the showcase owner cannot run the reset');
reset role;
set role anon;
select test.fails('select private.reset_showcase_live()', '%permission denied%', 'anon cannot run the reset');
reset role;

-- Any other café is refused, even by the server
select test.fails($$select private.reset_showcase_live('showcase-other')$$, '%only the showcase cafe%', 'another café cannot be reset');

select private.reset_showcase_live() as reset1 \gset
select test.ok((:'reset1'::jsonb ->> 'orders')::int = 1, 'one open order was removed');
select test.ok((:'reset1'::jsonb ->> 'table_sessions')::int = 1, 'one open table session was removed');
select test.ok(not exists (select 1 from public.table_sessions where id = :'open_ts'), 'the open table is free again');
select test.ok(not exists (select 1 from public.orders where table_session_id = :'open_ts'), 'its order is gone (cascading to items)');
select test.ok(not exists (select 1 from public.bills where table_session_id = :'open_ts'), 'its bill is gone');
select test.ok(not exists (select 1 from public.service_requests where table_session_id = :'open_ts'), 'its waiter call is gone');

select test.ok(exists (select 1 from public.table_sessions where id = :'closed_ts'), 'the finished table stays');
select test.ok(exists (select 1 from public.orders where table_session_id = :'closed_ts'), 'the finished order stays for the reports');
select test.ok(exists (select 1 from public.bills where table_session_id = :'closed_ts'), 'the finished bill stays');

select test.ok(exists (select 1 from public.table_sessions where id = :'other_ts')
  and exists (select 1 from public.orders where table_session_id = :'other_ts'), 'another café''s open table is untouched');

select test.ok((select count(*) from public.tables where restaurant_id = :'r_show') = :'show_tables_before'::int, 'the showcase tables stay');
select test.ok((select count(*) from public.items where restaurant_id = :'r_show') = :'show_items_before'::int, 'the showcase menu stays');

-- A second run finds nothing left to do
select private.reset_showcase_live() as reset2 \gset
select test.ok((:'reset2'::jsonb ->> 'orders')::int = 0 and (:'reset2'::jsonb ->> 'table_sessions')::int = 0, 'a second run removes nothing');
