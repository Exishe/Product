-- The showcase café never runs out of trial (20 Dec 2026). Its 30-day trial
-- was due to end on 23 Dec; after that private.location_can_order() is false
-- and every demo order would be refused. A trial with no end date is allowed by
-- location_can_order() and shown as "active" by the admin (no banner), while
-- the café stays price 0, not converted, out of the platform's paying count.
update public.subscriptions s
set trial_ends_at = null
from public.restaurants r
where r.id = s.restaurant_id and r.slug = 'pativ-demo'
  and s.plan = 'service' and s.status = 'trialing';
