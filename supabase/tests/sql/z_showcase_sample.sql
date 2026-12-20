-- A month of sample history for the showcase café (private.seed_showcase_sample)
-- and its removal (private.clear_showcase_sample).
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned

reset role;
select set_config('request.jwt.claims', '', false);

insert into auth.users (id, email, is_anonymous, created_at) values
  ('5e0d0000-0000-0000-0000-000000000001', 'sample-owner@example.am', false, now()),
  ('5e0d0000-0000-0000-0000-000000000002', 'sample-other@example.am', false, now());

-- The showcase café from the reset test may still exist; start clean.
delete from public.restaurants where slug = 'pativ-demo';

select test.act_as('5e0d0000-0000-0000-0000-000000000001');
select api.create_restaurant('Pativ Demo', 'pativ-demo', 'Main', 'Owner') as r \gset
select test.act_as('5e0d0000-0000-0000-0000-000000000002');
select api.create_restaurant('Other cafe', 'sample-other', 'Main', 'Owner') as r2 \gset
reset role;
select id as l from public.locations where restaurant_id = :'r' \gset

insert into public.menus (restaurant_id, internal_name) values (:'r', 'Main') returning id as menu \gset
insert into public.categories (restaurant_id, menu_id, sort) values (:'r', :'menu', 1) returning id as cat \gset
insert into public.items (restaurant_id, category_id, price, tags)
select :'r', :'cat', 1000 + g * 300, case when g = 1 then '{chefs_pick}'::text[] else '{}' end
from generate_series(1, 8) g;
insert into public.item_translations (restaurant_id, item_id, locale, name)
select :'r', i.id, 'hy', 'Dish ' || row_number() over (order by i.price) from public.items i where i.restaurant_id = :'r';
insert into public.item_pairings (restaurant_id, item_id, suggest_item_id, sort)
select :'r', a.id, b.id, 1 from public.items a, public.items b
where a.restaurant_id = :'r' and b.restaurant_id = :'r' and a.price = 1300 and b.price = 1600;
insert into public.tables (restaurant_id, location_id, label)
select :'r', :'l', g::text from generate_series(1, 4) g;
-- A real cost the owner set stays.
insert into public.item_costs (restaurant_id, item_id, cost)
select :'r', id, 111 from public.items where restaurant_id = :'r' and price = 1300;

-- Only the database runs it, and only for the showcase café
select test.act_as('5e0d0000-0000-0000-0000-000000000001');
select test.fails($$select private.seed_showcase_sample(7)$$, '%permission denied%', 'the owner cannot seed');
reset role;
select test.fails($$select private.seed_showcase_sample(7, 'sample-other')$$, '%only the showcase cafe%', 'another café cannot be seeded');
select test.fails($$select private.clear_showcase_sample('sample-other')$$, '%only the showcase cafe%', 'another café cannot be cleared');

select private.seed_showcase_sample(14) as res \gset
select test.ok((:'res'::jsonb ->> 'orders')::integer between 14 * 12 and 14 * 40, 'two weeks of orders: ' || (:'res'::jsonb ->> 'orders'));
select test.ok(not exists (select 1 from public.orders where restaurant_id = :'r' and business_date >= private.business_date(:'l')), 'nothing is written for today');
select test.ok(not exists (select 1 from public.orders where restaurant_id = :'r' and (is_test or status <> 'accepted')), 'orders are real, accepted ones');
select test.ok(not exists (select 1 from public.table_sessions where restaurant_id = :'r' and closed_at is null), 'every sample table is closed');
select test.ok(not exists (
  select 1 from public.table_sessions s where s.restaurant_id = :'r'
    and (select coalesce(sum(total), 0) from public.orders o where o.table_session_id = s.id)
     <> (select total from public.bills b where b.table_session_id = s.id and b.status = 'paid')), 'every table has a paid bill equal to its orders');
select test.ok(not exists (
  select 1 from public.orders o where o.restaurant_id = :'r'
    and o.total <> (select sum(line_total) from public.order_items i where i.order_id = o.id)), 'order totals match their lines');
select test.ok((select count(*) filter (where source = 'waiter') between 1 and count(*) / 2 from public.orders where restaurant_id = :'r'), 'some orders come from the waiter');
select test.ok(not exists (
  select 1 from public.orders where restaurant_id = :'r'
    and extract(hour from placed_at at time zone 'Asia/Yerevan') not between 9 and 23), 'orders fall in opening hours');
select test.ok((select count(*) from public.guest_events where restaurant_id = :'r' and kind = 'suggestion_accepted') > 0, 'some suggestions were taken');
select test.ok((select count(*) from public.item_costs where restaurant_id = :'r') = 8, 'every dish has a cost');
select test.ok((select cost from public.item_costs c join public.items i on i.id = c.item_id where i.restaurant_id = :'r' and i.price = 1300) = 111, 'an owner cost is kept');
select test.ok((select sum(orders) from public.metrics_daily where location_id = :'l') = (:'res'::jsonb ->> 'orders')::integer, 'daily metrics are filled');
select test.ok(not exists (select 1 from public.orders where restaurant_id = :'r2'), 'another café gets nothing');

-- What the owner sees
select private.business_date(:'l') - 14 as d_from, private.business_date(:'l') - 1 as d_to \gset
select test.act_as('5e0d0000-0000-0000-0000-000000000001');
select api.busy_hours(:'l', :'d_from', :'d_to') as busy \gset
select test.ok((:'busy'::jsonb -> 'table_time' ->> 'sessions')::integer > 100, 'table times are measured');
select test.ok((select max(c ->> 'hour') from jsonb_array_elements(:'busy'::jsonb -> 'cells') c
                where (c ->> 'orders')::integer = (select max((c2 ->> 'orders')::integer) from jsonb_array_elements(:'busy'::jsonb -> 'cells') c2))::integer between 12 and 21,
               'the busiest hour is at lunch or in the evening');
select api.upsell_report(:'l', :'d_from', :'d_to') as up \gset
select test.ok((:'up'::jsonb ->> 'orders_with_suggestion')::integer > 0, 'suggestions are linked to orders');
reset role;

select test.ok(private.seed_showcase_sample(14) ->> 'skipped' = 'already seeded', 'a second run adds nothing');
select private.clear_showcase_sample() as cl \gset
select test.ok((:'cl'::jsonb ->> 'orders')::integer = (:'res'::jsonb ->> 'orders')::integer, 'clearing removes every sample order');
select test.ok(not exists (select 1 from public.bills where restaurant_id = :'r')
           and not exists (select 1 from public.table_sessions where restaurant_id = :'r')
           and not exists (select 1 from public.guest_events where restaurant_id = :'r'), 'and their bills, visits and events');
select test.ok((select count(*) from public.items where restaurant_id = :'r') = 8, 'the menu stays');
