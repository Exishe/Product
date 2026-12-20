-- A believable month of history for the showcase café (owner, 20 Dec 2026:
-- "a better demo"). Pativ Demo had about sixty test orders spread over ten
-- days, mostly at night, so its reports showed 1-3 AM as the busiest hours and
-- the weekly summary said "not enough data". Prospects judge Pativ by those
-- screens.
--
-- private.seed_showcase_sample() writes, for each of the last p_days business
-- days (not today): 12-26 table visits between 09:00 and 23:00 (more at lunch
-- and in the evening, more on Friday to Sunday), each with one or two orders
-- (80% from the guest's phone, 20% by the waiter), a paid bill, the guest's
-- menu views and adds, and "goes well with" suggestions shown and sometimes
-- taken. Dish popularity is fixed per dish, so the reports have clear leaders
-- and one dish that is looked at but never ordered. Dishes without a cost get
-- a typical food cost (28-42% of the price) so the menu analysis has margins.
--
-- What it does not write: waiter calls (their insert trigger sends real
-- notifications) and kitchen tickets (their trigger changes order status).
--
-- Every sample row is marked: orders.request_hash = 'showcase-sample', guest
-- events carry meta.sample; bills, table and guest sessions are those of the
-- sample orders. private.clear_showcase_sample() removes exactly those rows.
-- Both refuse any café but pativ-demo, and only the database may call them.

create or replace function private.seed_showcase_sample(p_days integer default 35, p_slug text default 'pativ-demo')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_r uuid; v_l uuid; v_tz text; v_today date;
  v_user uuid; v_waiter uuid;
  v_ids uuid[]; v_prices integer[]; v_names jsonb[]; v_areas uuid[]; v_cum numeric[];
  v_total_w numeric; v_dud integer; v_n integer;
  v_tabs uuid[];
  -- Opening hours 09-22 and how busy each hour is (lunch and evening peaks).
  v_hours integer[] := array[9,10,11,12,13,14,15,16,17,18,19,20,21,22];
  v_hw numeric[] := array[1,2,3,4,7,6,3,2,3,5,7,8,5,2];
  v_hcum numeric[]; v_htotal numeric := 0;
  d date; k integer; rnd integer; j integer; x numeric;
  v_visits integer; v_hour integer; v_open timestamptz; v_close timestamptz; v_placed timestamptz;
  v_ts uuid; v_gs uuid; v_o uuid; v_qr boolean; v_rounds integer; v_bill_total integer;
  v_onum integer; v_bnum integer; v_locale text;
  v_line_items integer[]; v_line_qty integer[]; v_sub integer; v_count integer;
  v_pick integer; v_partner uuid; v_pi integer;
  v_orders integer := 0; v_events integer := 0;
begin
  if p_slug is distinct from 'pativ-demo' then
    raise exception using errcode = 'RS403', message = 'only the showcase cafe can be seeded';
  end if;
  select r.id into v_r from public.restaurants r where r.slug = p_slug;
  if v_r is null then return jsonb_build_object('skipped', 'no showcase cafe'); end if;
  if exists (select 1 from public.orders o where o.restaurant_id = v_r and o.request_hash = 'showcase-sample') then
    return jsonb_build_object('skipped', 'already seeded');
  end if;

  select l.id, l.timezone into v_l, v_tz from public.locations l
  where l.restaurant_id = v_r order by l.created_at limit 1;
  v_today := private.business_date(v_l);

  select array_agg(t.id order by t.sort, t.label) into v_tabs
  from public.tables t where t.location_id = v_l and t.is_active;
  if v_tabs is null then return jsonb_build_object('skipped', 'no tables'); end if;

  -- A guest session needs a user; sample visits reuse one the café already has.
  select coalesce(
    (select g.user_id from public.guest_sessions g where g.restaurant_id = v_r order by g.created_at limit 1),
    (select m.user_id from public.members m where m.restaurant_id = v_r and m.role = 'owner' and m.user_id is not null limit 1))
  into v_user;
  select m.id into v_waiter from public.members m
  where m.restaurant_id = v_r and m.role = 'waiter' and m.is_active order by m.created_at limit 1;

  -- Dishes with a fixed popularity: chef's picks and "popular" sell more.
  select array_agg(i.id order by i.id), array_agg(i.price order by i.id),
         array_agg(coalesce((select jsonb_object_agg(t.locale, t.name) from public.item_translations t where t.item_id = i.id), '{}'::jsonb) order by i.id),
         array_agg(i.prep_area_id order by i.id),
         array_agg((case when 'chefs_pick' = any (i.tags) then 3 when 'popular' = any (i.tags) then 2.5 else 0.6 + (abs(hashtext(i.id::text)) % 5) * 0.4 end)::numeric order by i.id)
  into v_ids, v_prices, v_names, v_areas, v_cum
  from public.items i where i.restaurant_id = v_r and i.is_active and i.price > 0;
  v_n := coalesce(array_length(v_ids, 1), 0);
  if v_n < 3 then return jsonb_build_object('skipped', 'too few dishes'); end if;

  -- One plain dish is browsed but never ordered (the conversion report flags it).
  select j2 into v_dud from generate_series(1, v_n) j2
  where v_cum[j2] < 3 order by abs(hashtext(v_ids[j2]::text || 'dud')) limit 1;
  if v_dud is not null then v_cum[v_dud] := 0; end if;
  v_total_w := 0;
  for j in 1 .. v_n loop v_total_w := v_total_w + v_cum[j]; v_cum[j] := v_total_w; end loop;
  v_hcum := v_hw;
  for j in 1 .. array_length(v_hw, 1) loop v_htotal := v_htotal + v_hw[j]; v_hcum[j] := v_htotal; end loop;

  insert into public.item_costs (restaurant_id, item_id, cost)
  select v_r, i.id, (round(i.price * (0.28 + (abs(hashtext(i.id::text || 'cost')) % 15) / 100.0) / 10) * 10)::integer
  from public.items i
  where i.restaurant_id = v_r and i.price > 0
    and not exists (select 1 from public.item_costs c where c.item_id = i.id);

  perform setseed(0.2026);
  for d in select g::date from generate_series(v_today - p_days, v_today - 1, interval '1 day') g loop
    v_visits := round((12 + random() * 8) * case extract(isodow from d)::integer when 5 then 1.3 when 6 then 1.45 when 7 then 1.25 else 1 end);
    v_onum := 1000; v_bnum := 1000;
    for k in 1 .. v_visits loop
      x := random() * v_htotal;
      v_hour := v_hours[(select min(j2) from generate_series(1, array_length(v_hcum, 1)) j2 where v_hcum[j2] >= x)];
      v_open := (d::timestamp + make_interval(hours => v_hour, mins => (random() * 59)::integer)) at time zone v_tz;
      v_close := v_open + make_interval(mins => 35 + (random() * 75)::integer);
      v_qr := v_waiter is null or random() < 0.8;
      v_rounds := case when random() < 0.35 then 2 else 1 end;
      v_locale := case when random() < 0.7 then 'hy' when random() < 0.6 then 'ru' else 'en' end;
      v_bill_total := 0;

      insert into public.table_sessions (restaurant_id, location_id, table_id, status, guest_count, opened_at, closed_at)
      values (v_r, v_l, v_tabs[1 + floor(random() * array_length(v_tabs, 1))::integer], 'closed',
              1 + floor(random() * 4)::integer, v_open, v_close)
      returning id into v_ts;
      v_gs := null;
      if v_qr then
        insert into public.guest_sessions (restaurant_id, location_id, table_id, table_session_id, user_id, qr_version, locale, created_at, last_seen_at, expires_at, revoked_at)
        select v_r, v_l, s.table_id, v_ts, v_user, 1, v_locale::public.app_locale, v_open, v_close, v_close + interval '1 hour', v_close
        from public.table_sessions s where s.id = v_ts
        returning id into v_gs;
      end if;

      for rnd in 1 .. v_rounds loop
        v_placed := v_open + make_interval(mins => 3 + (random() * 8)::integer + (rnd - 1) * (18 + (random() * 15)::integer));
        exit when v_placed > v_close - interval '10 minutes';
        v_line_items := '{}'; v_line_qty := '{}';
        for j in 1 .. 1 + floor(random() * 3)::integer loop
          x := random() * v_total_w;
          v_pick := (select min(j2) from generate_series(1, v_n) j2 where v_cum[j2] >= x);
          if not v_pick = any (v_line_items) then
            v_line_items := v_line_items || v_pick;
            v_line_qty := v_line_qty || case when random() < 0.2 then 2 else 1 end;
          end if;
        end loop;

        if v_qr then
          -- The guest looked at what they ordered, plus a few other dishes.
          insert into public.guest_events (restaurant_id, location_id, session_key, kind, item_id, at, meta)
          select v_r, v_l, v_gs::text, e.kind, v_ids[e.idx], v_placed - make_interval(secs => e.secs), '{"sample":true}'::jsonb
          from (
            select 'item_view' as kind, li as idx, 200 + (random() * 300)::integer as secs from unnest(v_line_items) li
            union all
            select 'item_add', li, 60 + (random() * 100)::integer from unnest(v_line_items) li
            union all
            select 'item_view', 1 + floor(random() * v_n)::integer, 300 + (random() * 200)::integer
            from generate_series(1, floor(random() * 3)::integer)
            union all
            select 'item_view', v_dud, 250 from (select 1) z where v_dud is not null and random() < 0.15
          ) e;
          get diagnostics j = row_count; v_events := v_events + j;

          -- "Goes well with": the owner's pairing for the first dish, taken about a third of the time.
          select p.suggest_item_id into v_partner from public.item_pairings p
          where p.restaurant_id = v_r and p.item_id = v_ids[v_line_items[1]] order by p.sort limit 1;
          v_pi := array_position(v_ids, v_partner);
          if v_pi is not null and not v_pi = any (v_line_items) then
            insert into public.guest_events (restaurant_id, location_id, session_key, kind, item_id, at, meta)
            values (v_r, v_l, v_gs::text, 'suggestion_shown', v_partner, v_placed - interval '100 seconds',
                    jsonb_build_object('from', v_ids[v_line_items[1]], 'sample', true));
            v_events := v_events + 1;
            if random() < 0.33 then
              insert into public.guest_events (restaurant_id, location_id, session_key, kind, item_id, at, meta)
              values (v_r, v_l, v_gs::text, 'suggestion_accepted', v_partner, v_placed - interval '90 seconds',
                      jsonb_build_object('from', v_ids[v_line_items[1]], 'sample', true));
              v_events := v_events + 1;
              v_line_items := v_line_items || v_pi;
              v_line_qty := v_line_qty || 1;
            end if;
          end if;
        end if;

        v_sub := 0; v_count := 0;
        for j in 1 .. array_length(v_line_items, 1) loop
          v_sub := v_sub + v_prices[v_line_items[j]] * v_line_qty[j];
          v_count := v_count + v_line_qty[j];
        end loop;
        v_onum := v_onum + 1;
        insert into public.orders (restaurant_id, location_id, table_id, table_session_id, guest_session_id, created_by_member,
                                   source, fulfillment, status, kitchen_status, locale, business_date, number,
                                   idempotency_key, request_hash, item_count, subtotal, total,
                                   placed_at, accepted_at, ready_at, served_at, paid_at, is_test)
        select v_r, v_l, s.table_id, v_ts, v_gs, case when v_qr then null else v_waiter end,
               case when v_qr then 'qr' else 'waiter' end::public.order_source, 'dine_in', 'accepted', 'served',
               v_locale::public.app_locale, d, v_onum, gen_random_uuid(), 'showcase-sample', v_count, v_sub, v_sub,
               v_placed, v_placed + interval '20 seconds',
               v_placed + make_interval(mins => 8 + (random() * 12)::integer),
               v_placed + make_interval(mins => 11 + (random() * 12)::integer), v_close, false
        from public.table_sessions s where s.id = v_ts
        returning id into v_o;
        insert into public.order_items (restaurant_id, order_id, item_id, name_i18n, prep_area_id, unit_price, quantity, line_total, sort, created_at)
        select v_r, v_o, v_ids[v_line_items[j2]], v_names[v_line_items[j2]], v_areas[v_line_items[j2]],
               v_prices[v_line_items[j2]], v_line_qty[j2], v_prices[v_line_items[j2]] * v_line_qty[j2], j2, v_placed
        from generate_series(1, array_length(v_line_items, 1)) j2;
        v_bill_total := v_bill_total + v_sub;
        v_orders := v_orders + 1;
      end loop;

      v_bnum := v_bnum + 1;
      insert into public.bills (restaurant_id, location_id, table_session_id, business_date, number, status,
                                subtotal, discount_total, service_charge, total, idempotency_key, opened_at, closed_at)
      values (v_r, v_l, v_ts, d, v_bnum, 'paid', v_bill_total, 0, 0, v_bill_total, gen_random_uuid(), v_open, v_close);
    end loop;
    perform private.compute_metrics_daily(d);
  end loop;

  return jsonb_build_object('orders', v_orders, 'events', v_events, 'from', v_today - p_days, 'to', v_today - 1);
end $$;

create or replace function private.clear_showcase_sample(p_slug text default 'pativ-demo')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_r uuid; v_ts uuid[]; v_orders integer; v_events integer;
begin
  if p_slug is distinct from 'pativ-demo' then
    raise exception using errcode = 'RS403', message = 'only the showcase cafe can be cleared';
  end if;
  select r.id into v_r from public.restaurants r where r.slug = p_slug;
  if v_r is null then return jsonb_build_object('orders', 0); end if;
  select coalesce(array_agg(distinct o.table_session_id), '{}') into v_ts
  from public.orders o where o.restaurant_id = v_r and o.request_hash = 'showcase-sample';
  with x as (delete from public.orders o where o.restaurant_id = v_r and o.request_hash = 'showcase-sample' returning 1)
  select count(*) into v_orders from x;
  delete from public.bills b where b.restaurant_id = v_r and b.table_session_id = any (v_ts);
  delete from public.guest_sessions g where g.restaurant_id = v_r and g.table_session_id = any (v_ts);
  delete from public.table_sessions s where s.restaurant_id = v_r and s.id = any (v_ts);
  with x as (delete from public.guest_events e where e.restaurant_id = v_r and e.meta ? 'sample' returning 1)
  select count(*) into v_events from x;
  return jsonb_build_object('orders', v_orders, 'events', v_events);
end $$;

revoke execute on function private.seed_showcase_sample(integer, text) from public, anon, authenticated;
revoke execute on function private.clear_showcase_sample(text) from public, anon, authenticated;

-- Seed once where the showcase café exists (the dev project); elsewhere (CI's
-- empty database) this does nothing.
select private.seed_showcase_sample();
