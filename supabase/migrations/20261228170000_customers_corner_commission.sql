-- Commission for the owners of designs sold in Customer's Corner. All amounts are US cents.

-- The code in the owner's short link. The public can't read it, so it isn't in any column grant.
alter table public.customers_corner_listings
  add column link_code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)
    check (link_code ~ '^[a-z0-9]{10}$');

alter table public.customers_corner_settings add column payout_list_sent_on date;

-- A listing fee that was paid but whose design can no longer go live, waiting for the email to staff.
alter table public.customers_corner_fees add column refund_due boolean not null default false;

-- How a customer wants to be paid, one row per customer and Stripe mode. Money waits while payout_method is null.
-- A new PayPal address waits in new_paypal_* until it is confirmed from the customer's own email.
create table public.customers_corner_owners (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete restrict,
  test_mode boolean not null,
  payout_method text check (payout_method in ('paypal','credit')),
  paypal_email text check (paypal_email = lower(btrim(paypal_email))),
  new_paypal_email text check (new_paypal_email = lower(btrim(new_paypal_email))),
  new_paypal_token_hash text unique,
  new_paypal_expires_at timestamptz,
  gift_card_id uuid unique references public.gift_cards(id),
  erased_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (customer_id, test_mode),
  constraint customers_corner_owners_paypal check (payout_method is distinct from 'paypal' or paypal_email is not null),
  constraint customers_corner_owners_erased check (erased_at is null
    or num_nonnulls(payout_method, paypal_email, new_paypal_email, new_paypal_token_hash) = 0)
);

-- One row per sold item that has a listed design. earned is the commission when the order was paid, amount is what is
-- left of it after refunds, and paid_out is the part already paid. amount below paid_out means the difference comes
-- off the next payout. review means the order went to an address the owner used, so staff decide.
create table public.customers_corner_commissions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.customers_corner_owners(id),
  listing_id uuid references public.customers_corner_listings(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  order_item_id uuid unique references public.order_items(id) on delete set null,
  test_mode boolean not null,
  quantity integer not null check (quantity > 0),
  rate integer not null check (rate between 1 and 100),
  earned integer not null check (earned > 0),
  amount integer not null check (amount between 0 and earned),
  paid_out integer not null default 0 check (paid_out between 0 and earned),
  status text not null default 'ok' check (status in ('ok','review','cancelled')),
  on_hold boolean not null default false,
  delivered_at timestamptz,
  payable_at timestamptz,
  cancel_reason text check (char_length(cancel_reason) between 1 and 500),
  decided_by text,
  decided_at timestamptz,
  sale_email_sent_at timestamptz,
  ready_email_sent_at timestamptz,
  review_alert_sent_at timestamptz,
  email_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customers_corner_commissions_cancelled check ((status = 'cancelled') = (cancel_reason is not null))
);
create index customers_corner_commissions_owner on public.customers_corner_commissions(owner_id, created_at desc);
create index customers_corner_commissions_order on public.customers_corner_commissions(order_id);
create index customers_corner_commissions_listing on public.customers_corner_commissions(listing_id);

-- PayPal payouts are opened with a fixed amount and address, sent by hand, then marked as paid. Store credit is paid
-- at once; a negative row is credit taken back after a refund.
create table public.customers_corner_payouts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.customers_corner_owners(id),
  test_mode boolean not null,
  method text not null check (method in ('paypal','credit')),
  status text not null default 'open' check (status in ('open','paid')),
  amount integer not null check (amount <> 0),
  paypal_email text,
  paypal_reference text check (char_length(paypal_reference) between 1 and 100),
  opened_by text,
  paid_by text,
  paid_at timestamptz,
  email_sent_at timestamptz,
  email_error text,
  created_at timestamptz not null default now(),
  constraint customers_corner_payouts_paid check ((status = 'paid') = (paid_at is not null)),
  constraint customers_corner_payouts_method check (case when method = 'paypal' then amount > 0 and opened_by is not null
    else status = 'paid' and num_nonnulls(paypal_email, paypal_reference) = 0 end)
);
create unique index customers_corner_payouts_one_open on public.customers_corner_payouts(owner_id) where status = 'open';
create index customers_corner_payouts_owner on public.customers_corner_payouts(owner_id, created_at desc);

create table public.customers_corner_payout_items (
  payout_id uuid not null references public.customers_corner_payouts(id) on delete cascade,
  commission_id uuid not null references public.customers_corner_commissions(id),
  amount integer not null check (amount <> 0),
  primary key (payout_id, commission_id)
);
create index customers_corner_payout_items_commission on public.customers_corner_payout_items(commission_id);

-- The cost used in profit reports, a copy kept by a trigger. dispute_* follow the card payment's latest dispute.
alter table public.orders
  add column corner_commission integer not null default 0 check (corner_commission >= 0),
  add column dispute_id text,
  add column dispute_status text check (dispute_status in ('open','won','lost'));

create index order_items_listed_design on public.order_items(order_id) where customization #>> '{listing,id}' is not null;

alter table public.customers_corner_owners enable row level security;
alter table public.customers_corner_commissions enable row level security;
alter table public.customers_corner_payouts enable row level security;
alter table public.customers_corner_payout_items enable row level security;
revoke all on public.customers_corner_owners, public.customers_corner_commissions, public.customers_corner_payouts,
  public.customers_corner_payout_items from public, anon, authenticated, service_role;
grant select on public.customers_corner_owners, public.customers_corner_commissions, public.customers_corner_payouts,
  public.customers_corner_payout_items to service_role;
grant update (sale_email_sent_at, ready_email_sent_at, review_alert_sent_at, email_error) on public.customers_corner_commissions to service_role;
grant update (email_sent_at, email_error) on public.customers_corner_payouts to service_role;

create function private.copy_corner_commission_to_order() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.orders o set corner_commission = s.cost
    from (select coalesce(sum(greatest(c.amount, c.paid_out)), 0)::integer as cost
      from public.customers_corner_commissions c where c.order_id = new.order_id) s
    where o.id = new.order_id and o.corner_commission <> s.cost;
  return null;
end $$;
create trigger copy_corner_commission_to_order after insert or update of amount, paid_out on public.customers_corner_commissions
  for each row execute function private.copy_corner_commission_to_order();

-- The owner's share of a sale and the days until it can be paid. Each commission keeps its own rate.
create function private.corner_rate() returns integer language sql immutable set search_path = '' as $$ select 10 $$;
create function private.corner_payable_days() returns integer language sql immutable set search_path = '' as $$ select 30 $$;

create function private.is_test_order(o public.orders)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(o.stripe_session_id like 'cs_test_%', false);
$$;

-- The commission on one line of an order, given what was paid for all products. Discounts and refunds are shared
-- between the products by price.
create function private.corner_share(p_order_id uuid, p_line integer, p_products integer, p_rate integer)
returns integer language sql stable set search_path = '' as $$
  select coalesce(round(p_products::numeric * p_line * p_rate / (100 * nullif(sum(i.line_total), 0))), 0)::integer
    from public.order_items i where i.order_id = p_order_id;
$$;

create function private.corner_amount(c public.customers_corner_commissions, o public.orders)
returns integer language sql stable set search_path = '' as $$
  select case when c.status = 'cancelled' or o.dispute_status = 'lost' then 0 else least(c.earned,
    coalesce((select private.corner_share(o.id, i.line_total, private.products_paid(o), c.rate)
      from public.order_items i where i.id = c.order_item_id), 0)) end;
$$;

-- What a commission adds to the owner's next payout today.
create function private.corner_due(c public.customers_corner_commissions)
returns integer language sql stable set search_path = '' as $$
  select case when c.on_hold or c.status = 'review' then 0
    when c.payable_at <= now() or c.amount < c.paid_out then c.amount - c.paid_out else 0 end;
$$;

-- The items of a paid order that earn commission and don't have a row yet. The owner's own orders earn nothing, and an
-- order without an email can't be checked, so it earns nothing either. A live order never earns on a test design.
create function private.new_corner_sales(o public.orders)
returns table (item_id uuid, listing_id uuid, customer_id uuid, quantity integer, earned integer, same_address boolean)
language sql stable set search_path = '' as $$
  select i.id, l.id, c.id, i.quantity,
    private.corner_share(o.id, i.line_total, o.total - o.amount_shipping - o.amount_discount, private.corner_rate()),
    exists (select 1 from public.orders x where (x.customer_id = c.id
        or private.email_key(x.customer_email) = private.email_key(c.email)) and x.paid_at is not null and x.id <> o.id
      and private.address_key(x.shipping_address) = private.address_key(o.shipping_address))
  from public.order_items i
  join public.customers_corner_listings l on l.id::text = i.customization #>> '{listing,id}'
  join public.customers c on c.id = l.customer_id and c.anonymised_at is null and c.email is not null
  join public.order_items li on li.id = l.order_item_id
  join public.orders lo on lo.id = li.order_id
  where i.order_id = o.id and o.paid_at is not null and o.customer_email is not null
    and o.customer_id is distinct from c.id
    and private.email_key(o.customer_email) <> private.email_key(c.email)
    and private.email_key(o.customer_email) is distinct from private.email_key(lo.customer_email)
    and (private.is_test_order(o) or not private.is_test_order(lo))
    and not exists (select 1 from public.customers_corner_commissions x where x.order_item_id = i.id);
$$;

-- Brings the commission of a locked order up to date.
create function private.settle_corner_sales(o public.orders)
returns void language plpgsql set search_path = '' as $$
declare s record; v_owner uuid;
begin
  for s in select * from private.new_corner_sales(o) loop
    continue when s.earned <= 0;
    insert into public.customers_corner_owners(customer_id, test_mode) values (s.customer_id, private.is_test_order(o))
      on conflict (customer_id, test_mode) do nothing;
    select id into v_owner from public.customers_corner_owners
      where customer_id = s.customer_id and test_mode = private.is_test_order(o);
    insert into public.customers_corner_commissions(owner_id, listing_id, order_id, order_item_id, test_mode, quantity,
        rate, earned, amount, status)
      values (v_owner, s.listing_id, o.id, s.item_id, private.is_test_order(o), s.quantity, private.corner_rate(),
        s.earned, s.earned, case when s.same_address then 'review' else 'ok' end)
      on conflict (order_item_id) do nothing;
  end loop;
  update public.customers_corner_commissions c set amount = private.corner_amount(c, o),
      on_hold = o.dispute_status is not distinct from 'open', delivered_at = o.delivered_at,
      payable_at = case when o.delivered_at is distinct from c.delivered_at
        then o.delivered_at + make_interval(days => private.corner_payable_days()) else c.payable_at end, updated_at = now()
    where c.order_id = o.id and (c.amount <> private.corner_amount(c, o) or c.delivered_at is distinct from o.delivered_at
      or c.on_hold <> (o.dispute_status is not distinct from 'open'));
end $$;

-- Records the sales of listed designs in an order, follows refunds and disputes, and sets the payable date after
-- delivery. Every caller uses this, and it is safe to repeat in any order.
create function public.settle_corner_commission(p_order_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.settle_corner_sales(private.lock_order(p_order_id));
end $$;

-- Paid orders whose commission is missing or out of date, for the scheduled job that catches missed webhooks.
create function public.corner_orders_to_settle(p_test_mode boolean)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select o.id from public.orders o
    where o.paid_at is not null and private.is_test_order(o) = p_test_mode
      and (exists (select 1 from public.customers_corner_commissions c where c.order_id = o.id
          and (c.amount <> private.corner_amount(c, o) or c.delivered_at is distinct from o.delivered_at
            or c.on_hold <> (o.dispute_status is not distinct from 'open')))
        or (exists (select 1 from public.order_items i where i.order_id = o.id and i.customization #>> '{listing,id}' is not null)
          and exists (select 1 from private.new_corner_sales(o) s where s.earned > 0)))
    order by o.paid_at limit 100;
$$;

-- Follows a dispute of an order's card payment. A repeated or late "created" never reopens a finished dispute.
-- Returns the order, or null when the payment isn't an order or nothing changed.
create function public.record_order_dispute(p_payment_id text, p_dispute_id text, p_status text)
returns uuid language sql security definer set search_path = '' as $$
  update public.orders set dispute_id = p_dispute_id, dispute_status = p_status
    where stripe_payment_id = p_payment_id and (dispute_id, dispute_status) is distinct from (p_dispute_id, p_status)
      and (p_status <> 'open' or dispute_id is distinct from p_dispute_id)
    returning id;
$$;

-- pending is not payable yet, ready is due now and can be negative, sending is in an open payout.
create function public.corner_balances(p_test_mode boolean, p_owner_id uuid default null)
returns table (owner_id uuid, pending integer, ready integer, sending integer, paid integer, credited integer, in_review integer)
language sql stable security definer set search_path = '' as $$
  select w.id, coalesce(c.pending, 0)::integer, coalesce(c.ready, 0)::integer, coalesce(p.sending, 0)::integer,
    coalesce(p.paid, 0)::integer, coalesce(p.credited, 0)::integer, coalesce(c.in_review, 0)::integer
  from public.customers_corner_owners w
  left join lateral (select
      sum(x.amount - x.paid_out) filter (where x.amount > x.paid_out
        and (x.on_hold or x.status = 'review' or x.payable_at > now() or x.payable_at is null)) as pending,
      sum(private.corner_due(x)) as ready, count(*) filter (where x.status = 'review') as in_review
    from public.customers_corner_commissions x where x.owner_id = w.id) c on true
  left join lateral (select sum(x.amount) filter (where x.status = 'open') as sending,
      sum(x.amount) filter (where x.status = 'paid' and x.method = 'paypal') as paid,
      sum(x.amount) filter (where x.method = 'credit') as credited
    from public.customers_corner_payouts x where x.owner_id = w.id) p on true
  where w.test_mode = p_test_mode and (p_owner_id is null or w.id = p_owner_id)
    and exists (select 1 from public.customers_corner_commissions x where x.owner_id = w.id);
$$;

-- What each design sold and earned. Refunded and cancelled sales don't count.
create function public.corner_design_sales(p_test_mode boolean, p_owner_id uuid default null)
returns table (listing_id uuid, owner_id uuid, sold integer, pending integer, ready integer, earned integer)
language sql stable security definer set search_path = '' as $$
  select c.listing_id, c.owner_id, (sum(c.quantity) filter (where c.amount > 0))::integer,
    coalesce(sum(c.amount - c.paid_out) filter (where c.amount > c.paid_out
      and (c.on_hold or c.status = 'review' or c.payable_at > now() or c.payable_at is null)), 0)::integer,
    sum(private.corner_due(c))::integer, sum(c.amount)::integer
  from public.customers_corner_commissions c
  where c.test_mode = p_test_mode and (p_owner_id is null or c.owner_id = p_owner_id)
  group by c.listing_id, c.owner_id;
$$;

-- Payouts lock the owner, then the orders, then the commissions. Settling locks the order, then its commissions.
create function private.lock_corner_owner(p_owner_id uuid)
returns public.customers_corner_owners language plpgsql set search_path = '' as $$
declare w public.customers_corner_owners;
begin
  select * into w from public.customers_corner_owners where id = p_owner_id for no key update;
  if w.id is null then raise exception 'owner_not_found'; end if;
  perform 1 from public.orders where id in
    (select order_id from public.customers_corner_commissions where owner_id = w.id) order by id for update;
  perform 1 from public.customers_corner_commissions where owner_id = w.id order by id for update;
  return w;
end $$;

-- Puts everything that is due into a payout and marks it as paid out.
create function private.fill_corner_payout(p public.customers_corner_payouts)
returns void language plpgsql set search_path = '' as $$
begin
  insert into public.customers_corner_payout_items(payout_id, commission_id, amount)
    select p.id, c.id, private.corner_due(c) from public.customers_corner_commissions c
      where c.owner_id = p.owner_id and private.corner_due(c) <> 0;
  update public.customers_corner_commissions c set paid_out = c.paid_out + i.amount, updated_at = now()
    from public.customers_corner_payout_items i where i.payout_id = p.id and i.commission_id = c.id;
end $$;

-- Fixes what to send now by PayPal. Opening twice returns the same payout. Later refunds come off the next one.
create function public.open_corner_payout(p_owner_id uuid, p_minimum integer, p_actor text)
returns public.customers_corner_payouts language plpgsql security definer set search_path = '' as $$
declare w public.customers_corner_owners; p public.customers_corner_payouts; v_amount integer;
begin
  w := private.lock_corner_owner(p_owner_id);
  select * into p from public.customers_corner_payouts where owner_id = w.id and status = 'open';
  if p.id is not null then return p; end if;
  if w.payout_method is distinct from 'paypal' then raise exception 'not_paypal'; end if;
  select sum(private.corner_due(c)) into v_amount from public.customers_corner_commissions c where owner_id = w.id;
  if coalesce(v_amount, 0) < p_minimum then raise exception 'below_minimum'; end if;
  insert into public.customers_corner_payouts(owner_id, test_mode, method, amount, paypal_email, opened_by)
    values (w.id, w.test_mode, 'paypal', v_amount, w.paypal_email, p_actor) returning * into p;
  perform private.fill_corner_payout(p);
  return p;
end $$;

-- Returns null when the payout was already marked as paid or was cancelled.
create function public.mark_corner_payout_paid(p_payout_id uuid, p_reference text, p_actor text)
returns uuid language sql security definer set search_path = '' as $$
  update public.customers_corner_payouts set status = 'paid', paid_at = now(), paid_by = p_actor,
    paypal_reference = nullif(btrim(p_reference), '')
    where id = p_payout_id and status = 'open' returning id;
$$;

-- Undoes a payout that was never sent. Returns false when it is no longer open.
create function public.cancel_corner_payout(p_payout_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform private.lock_corner_owner(owner_id) from public.customers_corner_payouts where id = p_payout_id;
  perform 1 from public.customers_corner_payouts where id = p_payout_id and status = 'open' for update;
  if not found then return false; end if;
  update public.customers_corner_commissions c set paid_out = c.paid_out - i.amount, updated_at = now()
    from public.customers_corner_payout_items i where i.payout_id = p_payout_id and i.commission_id = c.id;
  delete from public.customers_corner_payouts where id = p_payout_id;
  return true;
end $$;

-- The part of a refunded commission that was paid as store credit and can come back from it.
create function private.corner_credit_owed(c public.customers_corner_commissions)
returns integer language sql stable set search_path = '' as $$
  select greatest(0, least(-private.corner_due(c), coalesce((select sum(i.amount) from public.customers_corner_payout_items i
    join public.customers_corner_payouts p on p.id = i.payout_id
    where i.commission_id = c.id and p.method = 'credit'), 0)))::integer;
$$;

-- Moves store credit: first takes back unspent credit for refunded sales, then adds what is ready to the owner's one
-- credit code if they chose credit. What was already spent comes off later earnings. Safe to repeat.
-- The new code is used only when this call issues the credit.
create function public.settle_corner_credit(p_owner_id uuid, p_code_hash text, p_code_encrypted text, p_code_last4 text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare w public.customers_corner_owners; c public.customers_corner_commissions; g public.gift_cards;
  p public.customers_corner_payouts; v_take integer; v_taken integer := 0; v_added integer := 0;
begin
  w := private.lock_corner_owner(p_owner_id);
  if w.gift_card_id is not null then
    for c in select * from public.customers_corner_commissions x
        where x.owner_id = w.id and x.amount < x.paid_out order by x.created_at, x.id loop
      select * into g from public.gift_cards where id = w.gift_card_id for update;
      v_take := least(private.corner_credit_owed(c), g.balance - g.held);
      continue when v_take <= 0;
      insert into public.customers_corner_payouts(owner_id, test_mode, method, status, amount, paid_at)
        values (w.id, w.test_mode, 'credit', 'paid', -v_take, now()) returning * into p;
      insert into public.customers_corner_payout_items(payout_id, commission_id, amount) values (p.id, c.id, -v_take);
      update public.customers_corner_commissions set paid_out = paid_out - v_take, updated_at = now() where id = c.id;
      perform public.adjust_gift_card('corner:' || p.id, g.id, -v_take, null, 'A Customer''s Corner sale was refunded');
      v_taken := v_taken + v_take;
    end loop;
  end if;
  if w.payout_method = 'credit' then
    select sum(private.corner_due(x)) into v_added from public.customers_corner_commissions x where x.owner_id = w.id;
    v_added := greatest(0, coalesce(v_added, 0));
    if v_added > 0 then
      insert into public.customers_corner_payouts(owner_id, test_mode, method, status, amount, paid_at)
        values (w.id, w.test_mode, 'credit', 'paid', v_added, now()) returning * into p;
      perform private.fill_corner_payout(p);
      if w.gift_card_id is null then
        g := public.issue_gift_card('corner:' || p.id, p_code_hash, p_code_encrypted, p_code_last4, 'store_credit',
          'corner', v_added, null, w.customer_id, null, null, 'Customer''s Corner sales');
        update public.customers_corner_owners set gift_card_id = g.id, updated_at = now() where id = w.id;
      else
        perform public.adjust_gift_card('corner:' || p.id, w.gift_card_id, v_added, null, 'Customer''s Corner sales');
      end if;
    end if;
  end if;
  return jsonb_build_object('added', v_added, 'taken', v_taken);
end $$;

-- Owners whose store credit needs settling.
create function public.corner_credits_to_settle(p_test_mode boolean)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select w.id from public.customers_corner_owners w left join public.gift_cards g on g.id = w.gift_card_id
    where w.test_mode = p_test_mode and (
      (w.payout_method = 'credit'
        and (select sum(private.corner_due(c)) from public.customers_corner_commissions c where c.owner_id = w.id) > 0)
      or (g.balance > g.held and exists (select 1 from public.customers_corner_commissions c
        where c.owner_id = w.id and c.amount < c.paid_out and private.corner_credit_owed(c) > 0)))
    limit 100;
$$;

-- Staff approve or reject a sale in review, cancel a commission, or bring a cancelled one back.
-- Returns the order, or null when the commission isn't in a state that allows it.
create function public.decide_corner_commission(p_id uuid, p_status text, p_reason text, p_actor text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_order uuid;
begin
  select order_id into v_order from public.customers_corner_commissions where id = p_id;
  if v_order is null or p_status not in ('ok','cancelled') then return null; end if;
  o := private.lock_order(v_order);
  update public.customers_corner_commissions c set status = p_status, decided_by = p_actor, decided_at = now(),
      cancel_reason = case when p_status = 'cancelled' then p_reason end, updated_at = now()
    where c.id = p_id and c.status <> p_status
      and not exists (select 1 from public.customers_corner_owners w where w.id = c.owner_id and w.erased_at is not null);
  if not found then return null; end if;
  perform private.settle_corner_sales(o);
  return o.id;
end $$;

-- Saves how a customer wants to be paid. Returns 'confirm' when the PayPal address still needs confirming by email,
-- otherwise 'saved'. Nothing changes until it is confirmed.
create function public.set_corner_payout_method(p_customer_id uuid, p_test_mode boolean, p_method text,
  p_paypal_email text default null, p_token_hash text default null, p_expires_at timestamptz default null)
returns text language plpgsql security definer set search_path = '' as $$
declare w public.customers_corner_owners; v_email text := lower(btrim(p_paypal_email));
begin
  if not exists (select 1 from public.customers where id = p_customer_id and anonymised_at is null) then
    raise exception 'owner_not_found';
  end if;
  insert into public.customers_corner_owners(customer_id, test_mode) values (p_customer_id, p_test_mode)
    on conflict (customer_id, test_mode) do nothing;
  select * into w from public.customers_corner_owners where customer_id = p_customer_id and test_mode = p_test_mode for update;
  if w.erased_at is not null then raise exception 'owner_not_found'; end if;
  if p_method = 'credit' or (p_method = 'paypal' and w.paypal_email = v_email) then
    update public.customers_corner_owners set payout_method = p_method, new_paypal_email = null,
      new_paypal_token_hash = null, new_paypal_expires_at = null, updated_at = now() where id = w.id;
    return 'saved';
  end if;
  if p_method <> 'paypal' or v_email is null or p_token_hash is null or p_expires_at is null then
    raise exception 'invalid_method';
  end if;
  update public.customers_corner_owners set new_paypal_email = v_email, new_paypal_token_hash = p_token_hash,
    new_paypal_expires_at = p_expires_at, updated_at = now() where id = w.id;
  return 'confirm';
end $$;

-- Applies the PayPal address from the link sent to the owner. Returns null when the link no longer works.
create function public.confirm_corner_paypal(p_token_hash text)
returns uuid language sql security definer set search_path = '' as $$
  update public.customers_corner_owners set paypal_email = new_paypal_email, payout_method = 'paypal',
    new_paypal_email = null, new_paypal_token_hash = null, new_paypal_expires_at = null, updated_at = now()
    where new_paypal_token_hash = p_token_hash and new_paypal_expires_at > now() returning id;
$$;

-- The creator's part of what was paid for products: everything except listed designs whose owner earns on them.
create function private.creator_products(o public.orders, p_products integer)
returns integer language sql stable set search_path = '' as $$
  select case when s.owned = 0 then p_products
    else round(p_products::numeric * (s.total - s.owned) / nullif(s.total, 0))::integer end
  from (select coalesce(sum(i.line_total), 0) as total, coalesce(sum(i.line_total) filter (where exists (
      select 1 from public.customers_corner_commissions c where c.order_item_id = i.id and c.status <> 'cancelled')), 0) as owned
    from public.order_items i where i.order_id = o.id) s;
$$;

-- What a creator earned before refunds. It only moves on orders with listed designs, when staff cancel an owner's
-- commission or bring it back.
create function private.creator_earned(c public.creator_commissions, o public.orders)
returns integer language sql stable set search_path = '' as $$
  select case when exists (select 1 from public.customers_corner_commissions x where x.order_id = o.id)
    then greatest(1, c.paid_out,
      round(private.creator_products(o, o.total - o.amount_shipping - o.amount_discount) * c.rate / 100.0)::integer)
    else c.earned end;
$$;

create or replace function private.commission_amount(c public.creator_commissions, o public.orders)
returns integer language sql stable set search_path = '' as $$
  select case when c.cancelled_at is not null then 0
    else least(private.creator_earned(c, o),
      round(private.creator_products(o, private.products_paid(o)) * c.rate / 100.0)::integer) end;
$$;

-- Unchanged except that sales of listed designs are recorded first and don't count for the creator.
create or replace function public.settle_creator_commission(p_order_id uuid, p_rate integer, p_payable_days integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.orders; c public.creator_commissions; v_creator uuid; v_earned integer; v_created boolean := false;
begin
  o := private.lock_order(p_order_id);
  perform private.settle_corner_sales(o);
  select * into c from public.creator_commissions where order_id = o.id for update;
  if c.id is null then
    v_creator := private.order_creator(o);
    v_earned := round(private.creator_products(o, o.total - o.amount_shipping - o.amount_discount) * p_rate / 100.0);
    if v_creator is null or v_earned <= 0 then return null; end if;
    insert into public.creator_commissions(creator_id, order_id, test_mode, rate, earned, amount)
      values (v_creator, o.id, coalesce(o.stripe_session_id like 'cs_test_%', false), p_rate, v_earned, v_earned)
      returning * into c;
    v_created := true;
  end if;
  update public.creator_commissions set amount = private.commission_amount(c, o), earned = private.creator_earned(c, o),
      delivered_at = o.delivered_at, payable_at = case when o.delivered_at is distinct from c.delivered_at
        then o.delivered_at + make_interval(days => p_payable_days) else c.payable_at end, updated_at = now()
    where id = c.id and (amount <> private.commission_amount(c, o) or earned <> private.creator_earned(c, o)
      or delivered_at is distinct from o.delivered_at)
    returning * into c;
  return jsonb_build_object('created', v_created);
end $$;

create or replace function public.creator_orders_to_settle(p_test_mode boolean, p_rate integer)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select o.id from public.orders o left join public.creator_commissions c on c.order_id = o.id
    where o.creator_id is not null and o.paid_at is not null
      and coalesce(o.stripe_session_id like 'cs_test_%', false) = p_test_mode
      and case when c.id is null then private.order_creator(o) is not null
          and round(private.creator_products(o, o.total - o.amount_shipping - o.amount_discount) * p_rate / 100.0) > 0
        else c.amount <> private.commission_amount(c, o) or c.delivered_at is distinct from o.delivered_at end
    order by o.paid_at limit 100;
$$;

-- Store credit from test sales is test money.
alter table public.gift_cards drop constraint gift_cards_source_check;
alter table public.gift_cards add constraint gift_cards_source_check check (source in ('purchase','admin','referral','corner'));

create or replace function public.is_test_gift_card(p_card_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.gift_card_purchases where gift_card_id = p_card_id and test_mode)
    or exists (select 1 from public.referrals where gift_card_id = p_card_id and test_mode)
    or exists (select 1 from public.customers_corner_owners where gift_card_id = p_card_id and test_mode);
$$;

-- Unchanged except that a paid fee whose design can't go live any more is flagged for a refund.
create or replace function private.erase_corner_listings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.customers_corner_listings where customer_id = new.id or order_item_id in (
    select i.id from public.order_items i join public.orders o on o.id = i.order_id where o.customer_id = new.id);
  delete from public.customers_corner_fees where status = 'pending' and order_item_id in (
    select i.id from public.order_items i join public.orders o on o.id = i.order_id
    where o.customer_id = new.id and (paid_with = 'account' or o.paid_at is null));
  update public.customers_corner_fees f set brand = null, model = null, year = null, first_name = null, instagram = null,
    customer_id = null, updated_at = now(), paid_at = coalesce(f.paid_at, now()),
    reason = case when f.status in ('live','not_listed') then f.reason else 'The customer was anonymised' end,
    refund_due = f.refund_due or (f.status not in ('live','not_listed') and f.amount_refunded < f.amount
      and (f.paid_with = 'account' or o.status not in ('cancelled','refunded'))),
    status = case when f.status = 'live' then 'live' else 'not_listed' end
  from public.order_items i join public.orders o on o.id = i.order_id
  where i.id = f.order_item_id and (f.customer_id = new.id or o.customer_id = new.id);
  return null;
end $$;

-- Anonymising an owner drops unpaid commission and their payment details. Payout amounts, dates and references stay
-- for the accounts. An open payout has to be paid or cancelled first.
create function private.erase_corner_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
declare w public.customers_corner_owners;
begin
  for w in select * from public.customers_corner_owners where customer_id = new.id order by id loop
    perform private.lock_corner_owner(w.id);
    if exists (select 1 from public.customers_corner_payouts where owner_id = w.id and status = 'open') then
      raise exception 'corner_payout_open';
    end if;
    update public.customers_corner_commissions set status = 'cancelled', cancel_reason = 'The owner was anonymised',
      amount = 0, decided_at = now(), updated_at = now()
      where owner_id = w.id and status <> 'cancelled' and paid_out = 0;
    update public.customers_corner_payouts set paypal_email = null where owner_id = w.id;
    update public.customers_corner_owners set payout_method = null, paypal_email = null, new_paypal_email = null,
      new_paypal_token_hash = null, new_paypal_expires_at = null, erased_at = now(), updated_at = now() where id = w.id;
  end loop;
  return null;
end $$;
create trigger erase_corner_owner after update of anonymised_at on public.customers
  for each row when (old.anonymised_at is null and new.anonymised_at is not null)
  execute function private.erase_corner_owner();

revoke all on function private.copy_corner_commission_to_order, private.corner_rate, private.corner_payable_days,
  private.is_test_order, private.corner_share, private.corner_amount, private.corner_due, private.new_corner_sales,
  private.settle_corner_sales, private.lock_corner_owner, private.fill_corner_payout, private.corner_credit_owed,
  private.creator_products, private.creator_earned, private.erase_corner_owner from public, anon, authenticated;
revoke all on function public.settle_corner_commission, public.corner_orders_to_settle, public.record_order_dispute,
  public.corner_balances, public.corner_design_sales, public.open_corner_payout, public.mark_corner_payout_paid,
  public.cancel_corner_payout, public.settle_corner_credit, public.corner_credits_to_settle,
  public.decide_corner_commission, public.set_corner_payout_method, public.confirm_corner_paypal
  from public, anon, authenticated;
grant execute on function public.settle_corner_commission, public.corner_orders_to_settle, public.record_order_dispute,
  public.corner_balances, public.corner_design_sales, public.open_corner_payout, public.mark_corner_payout_paid,
  public.cancel_corner_payout, public.settle_corner_credit, public.corner_credits_to_settle,
  public.decide_corner_commission, public.set_corner_payout_method, public.confirm_corner_paypal
  to service_role;
