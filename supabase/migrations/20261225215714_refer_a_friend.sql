-- Referral links and rewards. The feature stays off for customers until staff turn it on.
create table public.referral_settings (
  id integer primary key default 1 check (id = 1),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by text
);
insert into public.referral_settings default values;

-- The same inbox written differently (plus tags, Gmail dots) gives the same key.
create function private.email_key(p_email text)
returns text language sql immutable set search_path = '' as $$
  select case when host in ('gmail.com','googlemail.com') then replace(name, '.', '') || '@gmail.com'
    else name || '@' || host end
  from (select split_part(split_part(e, '@', 1), '+', 1) as name, split_part(e, '@', 2) as host
    from (select lower(btrim(p_email)) as e) a) b;
$$;

-- One link per referrer. email and email_key become null when the customer is anonymised.
create table public.referral_links (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  email text,
  email_key text unique,
  customer_id uuid references public.customers(id) on delete set null,
  created_at timestamptz not null default now()
);
create index referral_links_customer on public.referral_links(customer_id);

-- One row per friend. test_mode rows come from Stripe test checkouts and never earn live credit.
create table public.referrals (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references public.referral_links(id),
  friend_email text,
  friend_key text,
  test_mode boolean not null,
  promotion_code_id text unique,
  promotion_code text unique,
  code_expires_at timestamptz,
  code_sent_at timestamptz,
  status text not null default 'invited'
    check (status in ('invited','pending','review','released','cancelled','blocked')),
  reason text check (reason in ('self_referral','existing_customer','below_minimum','same_address',
    'yearly_limit','refunded','rejected','referrer_deleted')),
  order_id uuid unique references public.orders(id) on delete set null,
  gift_card_id uuid unique references public.gift_cards(id),
  released_at timestamptz,
  spent integer check (spent >= 0),
  reward_email_sent_at timestamptz,
  reward_email_error text,
  decided_by text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (friend_key, test_mode),
  constraint referrals_released check (status <> 'released' or (gift_card_id is not null and released_at is not null))
);
create index referrals_link on public.referrals(link_id, released_at);
create index referrals_latest on public.referrals(created_at desc);

-- service_role can read, and can record codes and emails. Status and credit change only below.
alter table public.referral_settings enable row level security;
alter table public.referral_links enable row level security;
alter table public.referrals enable row level security;
revoke all on public.referral_settings, public.referral_links, public.referrals
  from public, anon, authenticated, service_role;
grant select, update on public.referral_settings to service_role;
grant select on public.referral_links, public.referrals to service_role;
grant update (promotion_code_id, promotion_code, code_expires_at, code_sent_at, reward_email_sent_at,
  reward_email_error, updated_at) on public.referrals to service_role;

-- Paid website orders in the same Stripe mode, plus paid orders from the old Shopify store.
-- With p_kept, refunded and cancelled orders don't count.
create function private.has_ordered(p_key text, p_test_mode boolean, p_kept boolean, p_before timestamptz default 'infinity')
returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.orders o
      where private.email_key(o.customer_email) = p_key and o.channel <> 'etsy' and o.paid_at < p_before
        and coalesce(o.stripe_session_id like 'cs_test_%', false) = p_test_mode
        and (not p_kept or o.status not in ('refunded','cancelled')))
    or exists (select 1 from shopify_history.customers c join shopify_history.orders o on o.candidate_id = c.shopify_id
      where private.email_key(c.email) = p_key and o.cancelled_at is null and o.net_paid_cents > 0);
$$;

-- What the friend paid for products, after the discount and refunds, is still $30 or more.
create function private.referral_order_kept(o public.orders)
returns boolean language sql immutable set search_path = '' as $$
  select o.status not in ('refunded','cancelled')
    and o.total - o.amount_shipping - o.amount_discount - o.amount_refunded >= 3000;
$$;

-- Returns the customer's link code, creating it on first use, or null if they haven't bought anything.
create function public.referral_link_code(p_email text, p_new_code text, p_test_mode boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare v_key text := private.email_key(p_email); v_code text;
begin
  if not private.has_ordered(v_key, p_test_mode, true) then return null; end if;
  insert into public.referral_links(code, email, email_key, customer_id)
    values (p_new_code, lower(btrim(p_email)), v_key,
      (select id from public.customers where email = lower(btrim(p_email))))
    on conflict (email_key) do nothing;
  select code into v_code from public.referral_links where email_key = v_key;
  return v_code;
end $$;

-- Records that a friend asked for the offer. Returns null when they can't have it: their own link,
-- an earlier order, or an offer they already used. The first referrer keeps a friend until the code expires.
create function public.claim_referral(p_link_id uuid, p_email text, p_test_mode boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare l public.referral_links; r public.referrals; v_key text := private.email_key(p_email);
begin
  select * into l from public.referral_links where id = p_link_id;
  if l.email_key is null or l.email_key = v_key or private.has_ordered(v_key, p_test_mode, false) then return null; end if;
  insert into public.referrals(link_id, friend_email, friend_key, test_mode)
    values (l.id, lower(btrim(p_email)), v_key, p_test_mode) on conflict (friend_key, test_mode) do nothing;
  select * into r from public.referrals where friend_key = v_key and test_mode = p_test_mode for update;
  if r.status <> 'invited' then return null; end if;
  if r.code_expires_at <= now() then
    update public.referrals set link_id = l.id, friend_email = lower(btrim(p_email)), promotion_code_id = null,
      promotion_code = null, code_expires_at = null, code_sent_at = null, updated_at = now() where id = r.id;
  end if;
  return r.id;
end $$;

-- The email a friend's code belongs to, or null once they can't use it.
create function public.referral_code_email(p_promotion_code_id text)
returns text language sql stable security definer set search_path = '' as $$
  select friend_email from public.referrals where promotion_code_id = p_promotion_code_id and status = 'invited'
    and not private.has_ordered(friend_key, test_mode, false);
$$;

-- Same inbox check for the cart, where the friend types their email.
create function public.same_inbox(p_a text, p_b text)
returns boolean language sql immutable security definer set search_path = '' as $$
  select coalesce(private.email_key(p_a) = private.email_key(p_b), false);
$$;

-- Moves the referral behind an order forward: records the paid order, cancels it after a refund, or
-- releases the credit once delivered. Every caller uses this, and it is safe to repeat in any order.
-- The new card code is used only if credit is issued by this call.
create function public.settle_referral(p_order_id uuid, p_code_hash text, p_code_encrypted text, p_code_last4 text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.orders; r public.referrals; l public.referral_links; c public.gift_cards;
  v_from text; v_key text; v_reason text;
begin
  o := private.lock_order(p_order_id);
  if o.paid_at is null then return null; end if;
  select * into r from public.referrals where order_id = o.id;
  if r.id is null then
    select * into r from public.referrals where status = 'invited'
      and test_mode = coalesce(o.stripe_session_id like 'cs_test_%', false)
      and o.discount_code in (promotion_code, promotion_code_id);
    if r.id is null then return null; end if;
  end if;
  select * into l from public.referral_links where id = r.link_id for no key update;
  select * into r from public.referrals where id = r.id for update;
  if r.order_id <> o.id then return null; end if;
  v_from := r.status;

  if r.status = 'invited' then
    v_key := private.email_key(o.customer_email);
    v_reason := case
      when l.email_key is null then 'referrer_deleted'
      when v_key = l.email_key then 'self_referral'
      when private.has_ordered(v_key, r.test_mode, false, o.paid_at) then 'existing_customer'
      when o.total - o.amount_shipping - o.amount_discount < 3000 then 'below_minimum'
      when exists (select 1 from public.orders x where private.email_key(x.customer_email) = l.email_key
          and x.paid_at is not null and x.id <> o.id
          and private.address_key(x.shipping_address) = private.address_key(o.shipping_address)) then 'same_address'
    end;
    r.status := case when v_reason is null then 'pending' when v_reason = 'same_address' then 'review' else 'blocked' end;
    update public.referrals set order_id = o.id, status = r.status, reason = v_reason, updated_at = now()
      where id = r.id returning * into r;
  end if;

  if r.status in ('pending','review','released') and not private.referral_order_kept(o) then
    if r.gift_card_id is not null then
      c := public.set_gift_card_disabled('referral:' || r.id || ':refund', r.gift_card_id, true, null,
        'The friend''s order was refunded');
    end if;
    update public.referrals set status = 'cancelled', reason = 'refunded', updated_at = now(),
      spent = greatest(0, c.initial_amount - c.balance) where id = r.id returning * into r;
  elsif r.status = 'pending' and o.status = 'delivered' then
    if l.email_key is null or (select count(*) from public.referrals x where x.link_id = l.id
        and x.test_mode = r.test_mode and x.released_at > now() - interval '1 year') >= 10 then
      update public.referrals set status = 'blocked', updated_at = now(),
        reason = case when l.email_key is null then 'referrer_deleted' else 'yearly_limit' end
        where id = r.id returning * into r;
    else
      c := public.issue_gift_card('referral:' || r.id, p_code_hash, p_code_encrypted, p_code_last4, 'store_credit',
        'referral', 1000, now() + interval '12 months', l.customer_id, o.id, null, 'Refer a friend');
      update public.referrals set status = 'released', reason = null, gift_card_id = c.id, released_at = now(),
        updated_at = now() where id = r.id returning * into r;
    end if;
  end if;
  return jsonb_build_object('id', r.id, 'from', v_from, 'to', r.status, 'reason', r.reason,
    'spent', r.spent, 'held', coalesce(c.held, 0));
end $$;

-- Street and postcode without spaces or punctuation. Null when either is missing.
create function private.address_key(p_address jsonb)
returns text language sql immutable set search_path = '' as $$
  select nullif(regexp_replace(lower(p_address ->> 'line1'), '[^[:alnum:]]', '', 'g'), '')
    || '|' || nullif(regexp_replace(lower(p_address ->> 'postalCode'), '[^[:alnum:]]', '', 'g'), '')
    || '|' || upper(p_address ->> 'country');
$$;

-- A staff decision on a referral held for review. Returns its order, or null if it was already decided.
create function public.decide_referral(p_id uuid, p_approve boolean, p_actor text)
returns uuid language sql security definer set search_path = '' as $$
  update public.referrals set status = case when p_approve then 'pending' else 'blocked' end,
    reason = case when p_approve then null else 'rejected' end, decided_by = p_actor, decided_at = now(), updated_at = now()
    where id = p_id and status = 'review' returning order_id;
$$;

-- Orders whose referral still needs settling, for the scheduled job that catches missed webhooks.
create function public.referral_orders_to_settle(p_test_mode boolean)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select o.id from public.referrals r join public.orders o on o.id = r.order_id
    where r.test_mode = p_test_mode and ((r.status = 'pending' and o.status = 'delivered')
      or (r.status in ('pending','review','released') and not private.referral_order_kept(o)))
  union
  select o.id from public.referrals r join public.orders o on o.discount_code in (r.promotion_code, r.promotion_code_id)
    where r.test_mode = p_test_mode and r.status = 'invited' and o.paid_at is not null
      and coalesce(o.stripe_session_id like 'cs_test_%', false) = p_test_mode
  limit 100;
$$;

-- Erases referral emails when a customer is anonymised. Credit not yet released is dropped.
create function private.redact_referrals() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_key text := private.email_key(old.email);
begin
  update public.referrals set status = 'cancelled', reason = 'referrer_deleted', updated_at = now()
    where status in ('pending','review') and link_id in (select id from public.referral_links where email_key = v_key);
  update public.referral_links set email = null, email_key = null where email_key = v_key;
  update public.referrals set friend_email = null, friend_key = null where friend_key = v_key;
  return null;
end $$;
create trigger redact_referrals after update of anonymised_at on public.customers
  for each row when (old.anonymised_at is null and new.anonymised_at is not null)
  execute function private.redact_referrals();

-- Credit from a test referral is test money, like a card bought with a Stripe test key.
create function public.is_test_gift_card(p_card_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.gift_card_purchases where gift_card_id = p_card_id and test_mode)
    or exists (select 1 from public.referrals where gift_card_id = p_card_id and test_mode);
$$;

-- Unchanged except that the test mode check now covers referral credit.
create or replace function public.hold_order_gift_cards(p_order_id uuid, p_card_ids uuid[], p_amount integer, p_test_mode boolean,
  p_discount integer default 0, p_discount_code text default null, p_promotion_code_id text default null,
  p_code_uses_left integer default null, p_first_order boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders; c public.gift_cards; v_id uuid; v_left integer := p_amount; v_take integer;
begin
  o := private.lock_order(p_order_id);
  if o.status <> 'pending' or o.gift_card_amount > 0 then raise exception 'order_not_open'; end if;
  if coalesce(p_amount, 0) <= 0 or p_discount < 0 or p_amount + p_discount > o.total then
    raise exception 'invalid_amount';
  end if;

  if p_promotion_code_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('promotion_code:' || p_promotion_code_id, 0));
    if public.promotion_code_uses(p_promotion_code_id) >= p_code_uses_left then raise exception 'code_used_up'; end if;
    if p_first_order then
      perform pg_advisory_xact_lock(hashtextextended('first_order:' || lower(o.customer_email), 0));
      if o.customer_email is null or exists (
        select 1 from public.orders x where lower(x.customer_email) = lower(o.customer_email) and x.id <> o.id
          and x.channel <> 'etsy' and (x.paid_at is not null or (x.promotion_code_id is not null and exists (
            select 1 from public.gift_card_holds h where h.order_id = x.id and h.status = 'held')))
      ) then raise exception 'not_first_order'; end if;
    end if;
  end if;

  for v_id in select distinct unnest(p_card_ids) order by 1 loop
    c := private.lock_gift_card(v_id);
    if c.status <> 'active' then raise exception 'card_disabled'; end if;
    if c.expires_at <= now() then raise exception 'expired'; end if;
    if p_test_mode is distinct from public.is_test_gift_card(c.id) then raise exception 'wrong_mode'; end if;
  end loop;

  for c in select * from public.gift_cards where id = any(p_card_ids)
      order by expires_at nulls last, balance - held, id loop
    v_take := least(v_left, c.balance - c.held);
    continue when v_take <= 0;
    perform public.hold_gift_card('order:' || o.id || ':' || c.id, c.id, v_take, o.id);
    v_left := v_left - v_take;
  end loop;
  if v_left > 0 then raise exception 'insufficient_balance'; end if;

  update public.orders set gift_card_amount = p_amount, amount_discount = p_discount,
    discount_code = p_discount_code, promotion_code_id = p_promotion_code_id where id = o.id;
end $$;

alter table public.marketing_emails drop constraint marketing_emails_flow_check;
alter table public.marketing_emails add constraint marketing_emails_flow_check check (flow in
  ('checkout_recovery','saved_design','review_request','first_order_reminder','win_back','referral_invite'));
alter table public.marketing_emails drop constraint marketing_emails_check;
alter table public.marketing_emails add constraint marketing_emails_check check (
  (flow in ('checkout_recovery','review_request','win_back','referral_invite') and order_id is not null)
  or (flow = 'saved_design' and saved_design_id is not null)
  or (flow = 'first_order_reminder' and first_order_signup_id is not null)
);

revoke all on function private.email_key, private.has_ordered, private.referral_order_kept, private.address_key,
  private.redact_referrals from public, anon, authenticated;
revoke all on function public.referral_link_code, public.claim_referral, public.referral_code_email, public.same_inbox,
  public.settle_referral, public.decide_referral, public.referral_orders_to_settle, public.is_test_gift_card
  from public, anon, authenticated;
grant execute on function public.referral_link_code, public.claim_referral, public.referral_code_email, public.same_inbox,
  public.settle_referral, public.decide_referral, public.referral_orders_to_settle, public.is_test_gift_card
  to service_role;
