-- Creator commission and payouts. All amounts are US cents.

-- One row per paid order that belongs to a creator. earned is the commission when the order was paid, amount is
-- what is left of it after refunds, and paid_out is the part already in a payout. amount below paid_out means the
-- difference comes off the next payout.
create table public.creator_commissions (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.creators(id),
  order_id uuid unique references public.orders(id) on delete set null,
  test_mode boolean not null,
  rate integer not null check (rate between 1 and 100),
  earned integer not null check (earned > 0),
  amount integer not null check (amount between 0 and earned),
  paid_out integer not null default 0 check (paid_out between 0 and earned),
  delivered_at timestamptz,
  payable_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by text,
  cancel_reason text check (char_length(cancel_reason) between 1 and 500),
  email_sent_at timestamptz,
  email_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint creator_commissions_cancelled check ((cancelled_at is null) = (cancel_reason is null))
);
create index creator_commissions_creator on public.creator_commissions(creator_id, created_at desc);

-- A payout is opened with a fixed amount and PayPal address, sent by hand, then marked as paid.
create table public.creator_payouts (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.creators(id),
  test_mode boolean not null,
  status text not null default 'open' check (status in ('open','paid')),
  amount integer not null check (amount > 0),
  paypal_email text,
  paypal_reference text check (char_length(paypal_reference) between 1 and 100),
  opened_by text not null,
  paid_by text,
  paid_at timestamptz,
  email_sent_at timestamptz,
  email_error text,
  created_at timestamptz not null default now(),
  constraint creator_payouts_paid check ((status = 'paid') = (paid_at is not null))
);
create unique index creator_payouts_one_open on public.creator_payouts(creator_id) where status = 'open';
create index creator_payouts_latest on public.creator_payouts(paid_at desc);

-- What each commission added to a payout. Negative after a refund of an order that was already paid out.
create table public.creator_payout_items (
  payout_id uuid not null references public.creator_payouts(id) on delete cascade,
  commission_id uuid not null references public.creator_commissions(id),
  amount integer not null check (amount <> 0),
  primary key (payout_id, commission_id)
);
create index creator_payout_items_commission on public.creator_payout_items(commission_id);

-- The cost used in profit reports: what is owed or already paid for the order, whichever is more.
alter table public.orders add column creator_commission integer not null default 0 check (creator_commission >= 0);

alter table public.creator_settings add column payout_list_sent_on date;

-- A new PayPal address waits here until the creator confirms it from their sign-up email.
alter table public.creators
  alter column email drop not null,
  alter column paypal_email drop not null,
  add column new_paypal_email text check (new_paypal_email = lower(btrim(new_paypal_email))),
  add column new_paypal_token_hash text unique,
  add column new_paypal_expires_at timestamptz,
  add column erased_at timestamptz,
  drop constraint creators_handle,
  drop constraint creators_status_check,
  add constraint creators_status_check check (status in ('applied','approved','paused','rejected','erased')),
  add constraint creators_details check (case when status = 'erased'
    then erased_at is not null and num_nonnulls(email, paypal_email, new_paypal_email, instagram, tiktok) = 0
    else email is not null and paypal_email is not null and num_nonnulls(instagram, tiktok) > 0 end);

alter table public.creator_commissions enable row level security;
alter table public.creator_payouts enable row level security;
alter table public.creator_payout_items enable row level security;
revoke all on public.creator_commissions, public.creator_payouts, public.creator_payout_items
  from public, anon, authenticated, service_role;
grant select on public.creator_commissions, public.creator_payouts, public.creator_payout_items to service_role;
grant update (email_sent_at, email_error) on public.creator_commissions, public.creator_payouts to service_role;
grant update (new_paypal_email, new_paypal_token_hash, new_paypal_expires_at) on public.creators to service_role;

create function private.copy_commission_to_order() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.orders set creator_commission = greatest(new.amount, new.paid_out)
    where id = new.order_id and creator_commission <> greatest(new.amount, new.paid_out);
  return null;
end $$;
create trigger copy_commission_to_order after insert or update of amount, paid_out on public.creator_commissions
  for each row execute function private.copy_commission_to_order();

-- What the customer has paid for products: after discounts and refunds, before shipping.
create function private.products_paid(o public.orders)
returns integer language sql immutable set search_path = '' as $$
  select case when o.status in ('refunded','cancelled') then 0
    else greatest(0, o.total - o.amount_shipping - o.amount_discount - o.amount_refunded) end;
$$;

create function private.commission_amount(c public.creator_commissions, o public.orders)
returns integer language sql immutable set search_path = '' as $$
  select case when c.cancelled_at is not null then 0
    else least(c.earned, round(private.products_paid(o) * c.rate / 100.0)::integer) end;
$$;

-- What a commission adds to the creator's next payout today.
create function private.commission_due(c public.creator_commissions)
returns integer language sql stable set search_path = '' as $$
  select case when c.payable_at <= now() or c.amount < c.paid_out then c.amount - c.paid_out else 0 end;
$$;

-- The creator who earns from a paid order that has no commission yet, or null.
-- An order without an email can't be checked against the creator's own, so it earns nothing.
create function private.order_creator(o public.orders)
returns uuid language sql stable set search_path = '' as $$
  select cr.id from public.creators cr where cr.id = o.creator_id and o.paid_at is not null
    and cr.status in ('approved','paused') and cr.promotion_code_id is not null
    and cr.test_mode = coalesce(o.stripe_session_id like 'cs_test_%', false)
    and private.email_key(o.customer_email) <> private.email_key(cr.email);
$$;

-- Brings an order's commission up to date: creates it once, follows refunds, and sets the payable date after
-- delivery. Every caller uses this, and it is safe to repeat in any order. created is true only the first time.
create function public.settle_creator_commission(p_order_id uuid, p_rate integer, p_payable_days integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.orders; c public.creator_commissions; v_creator uuid; v_earned integer; v_created boolean := false;
begin
  o := private.lock_order(p_order_id);
  select * into c from public.creator_commissions where order_id = o.id for update;
  if c.id is null then
    v_creator := private.order_creator(o);
    v_earned := round((o.total - o.amount_shipping - o.amount_discount) * p_rate / 100.0);
    if v_creator is null or v_earned <= 0 then return null; end if;
    insert into public.creator_commissions(creator_id, order_id, test_mode, rate, earned, amount)
      values (v_creator, o.id, coalesce(o.stripe_session_id like 'cs_test_%', false), p_rate, v_earned, v_earned)
      returning * into c;
    v_created := true;
  end if;
  update public.creator_commissions set amount = private.commission_amount(c, o), delivered_at = o.delivered_at,
      payable_at = case when o.delivered_at is distinct from c.delivered_at
        then o.delivered_at + make_interval(days => p_payable_days) else c.payable_at end, updated_at = now()
    where id = c.id and (amount <> private.commission_amount(c, o) or delivered_at is distinct from o.delivered_at)
    returning * into c;
  return jsonb_build_object('created', v_created);
end $$;

-- Paid orders whose commission is missing or out of date, for the scheduled job that catches missed webhooks.
create function public.creator_orders_to_settle(p_test_mode boolean, p_rate integer)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select o.id from public.orders o left join public.creator_commissions c on c.order_id = o.id
    where o.creator_id is not null and o.paid_at is not null
      and coalesce(o.stripe_session_id like 'cs_test_%', false) = p_test_mode
      and case when c.id is null then private.order_creator(o) is not null
          and round((o.total - o.amount_shipping - o.amount_discount) * p_rate / 100.0) > 0
        else c.amount <> private.commission_amount(c, o) or c.delivered_at is distinct from o.delivered_at end
    order by o.paid_at limit 100;
$$;

-- pending is not payable yet, ready is due now and can be negative, sending is in an open payout.
create function public.creator_balances(p_test_mode boolean, p_creator_id uuid default null)
returns table (creator_id uuid, pending integer, ready integer, sending integer, paid integer)
language sql stable security definer set search_path = '' as $$
  select cr.id,
    coalesce((select sum(c.amount - c.paid_out) from public.creator_commissions c
      where c.creator_id = cr.id and c.amount > c.paid_out and (c.payable_at > now() or c.payable_at is null)), 0)::integer,
    coalesce((select sum(private.commission_due(c)) from public.creator_commissions c where c.creator_id = cr.id), 0)::integer,
    coalesce((select sum(p.amount) from public.creator_payouts p where p.creator_id = cr.id and p.status = 'open'), 0)::integer,
    coalesce((select sum(p.amount) from public.creator_payouts p where p.creator_id = cr.id and p.status = 'paid'), 0)::integer
  from public.creators cr
  where cr.test_mode = p_test_mode and (p_creator_id is null or cr.id = p_creator_id)
    and exists (select 1 from public.creator_commissions c where c.creator_id = cr.id);
$$;

-- Payouts lock the creator, then the orders, then the commissions. Settling locks the order, then its commission.
create function private.lock_creator(p_creator_id uuid)
returns public.creators language plpgsql set search_path = '' as $$
declare cr public.creators;
begin
  select * into cr from public.creators where id = p_creator_id for no key update;
  if cr.id is null then raise exception 'creator_not_found'; end if;
  perform 1 from public.orders where id in
    (select order_id from public.creator_commissions where creator_id = cr.id) order by id for update;
  perform 1 from public.creator_commissions where creator_id = cr.id order by id for update;
  return cr;
end $$;

-- Fixes what to send now. Opening twice returns the same payout. Later refunds come off the next one.
create function public.open_creator_payout(p_creator_id uuid, p_minimum integer, p_leaving_minimum integer, p_actor text)
returns public.creator_payouts language plpgsql security definer set search_path = '' as $$
declare cr public.creators; p public.creator_payouts; v_amount integer;
begin
  cr := private.lock_creator(p_creator_id);
  select * into p from public.creator_payouts where creator_id = cr.id and status = 'open';
  if p.id is not null then return p; end if;
  if cr.status not in ('approved','paused') then raise exception 'creator_not_payable'; end if;
  select sum(private.commission_due(c)) into v_amount from public.creator_commissions c where creator_id = cr.id;
  if coalesce(v_amount, 0) < (case when cr.status = 'paused' then p_leaving_minimum else p_minimum end) then
    raise exception 'below_minimum';
  end if;
  insert into public.creator_payouts(creator_id, test_mode, amount, paypal_email, opened_by)
    values (cr.id, cr.test_mode, v_amount, cr.paypal_email, p_actor) returning * into p;
  insert into public.creator_payout_items(payout_id, commission_id, amount)
    select p.id, c.id, private.commission_due(c) from public.creator_commissions c
      where c.creator_id = cr.id and private.commission_due(c) <> 0;
  update public.creator_commissions c set paid_out = c.paid_out + i.amount, updated_at = now()
    from public.creator_payout_items i where i.payout_id = p.id and i.commission_id = c.id;
  return p;
end $$;

-- Returns null when the payout was already marked as paid or was cancelled.
create function public.mark_creator_payout_paid(p_payout_id uuid, p_reference text, p_actor text)
returns uuid language sql security definer set search_path = '' as $$
  update public.creator_payouts set status = 'paid', paid_at = now(), paid_by = p_actor,
    paypal_reference = nullif(btrim(p_reference), '')
    where id = p_payout_id and status = 'open' returning id;
$$;

-- Undoes a payout that was never sent. Returns false when it is no longer open.
create function public.cancel_creator_payout(p_payout_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform private.lock_creator(creator_id) from public.creator_payouts where id = p_payout_id;
  perform 1 from public.creator_payouts where id = p_payout_id and status = 'open' for update;
  if not found then return false; end if;
  update public.creator_commissions c set paid_out = c.paid_out - i.amount, updated_at = now()
    from public.creator_payout_items i where i.payout_id = p_payout_id and i.commission_id = c.id;
  delete from public.creator_payouts where id = p_payout_id;
  return true;
end $$;

-- Staff cancel the commission on an order that broke the rules, or bring it back with a null reason.
create function public.set_creator_commission_cancelled(p_order_id uuid, p_reason text, p_actor text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare o public.orders; c public.creator_commissions;
begin
  o := private.lock_order(p_order_id);
  update public.creator_commissions set cancel_reason = p_reason,
      cancelled_at = case when p_reason is null then null else now() end,
      cancelled_by = case when p_reason is null then null else p_actor end
    where order_id = o.id and (cancelled_at is null) = (p_reason is not null) returning * into c;
  if c.id is null then return false; end if;
  update public.creator_commissions set amount = private.commission_amount(c, o), updated_at = now() where id = c.id;
  return true;
end $$;

-- Applies a new PayPal address from the link sent to the creator. Returns null when the link no longer works.
create function public.confirm_creator_paypal(p_token_hash text)
returns uuid language sql security definer set search_path = '' as $$
  update public.creators set paypal_email = new_paypal_email, new_paypal_email = null, new_paypal_token_hash = null,
    new_paypal_expires_at = null, updated_at = now()
    where new_paypal_token_hash = p_token_hash and new_paypal_expires_at > now() returning id;
$$;

-- Removes a creator's personal data. Payout amounts, dates and references stay for the accounts, and the code stays
-- taken. Unpaid commission is dropped. An application that was never approved is deleted.
create function public.erase_creator(p_creator_id uuid, p_actor text)
returns void language plpgsql security definer set search_path = '' as $$
declare cr public.creators;
begin
  cr := private.lock_creator(p_creator_id);
  if cr.status in ('applied','rejected') then
    delete from public.creators where id = cr.id;
    return;
  end if;
  if cr.status = 'approved' then raise exception 'still_active'; end if;
  if exists (select 1 from public.creator_payouts where creator_id = cr.id and status = 'open') then
    raise exception 'payout_open';
  end if;
  update public.creator_commissions set amount = 0, cancelled_at = now(), cancelled_by = p_actor,
    cancel_reason = 'Creator erased', updated_at = now()
    where creator_id = cr.id and cancelled_at is null and paid_out = 0;
  update public.creator_payouts set paypal_email = null where creator_id = cr.id;
  update public.creators set status = 'erased', erased_at = now(), name = 'Erased creator', email = null,
    paypal_email = null, new_paypal_email = null, new_paypal_token_hash = null, new_paypal_expires_at = null,
    instagram = null, tiktok = null, email_error = null, decided_by = p_actor, decided_at = now(), updated_at = now()
    where id = cr.id;
end $$;

create function public.delete_old_creator_applications()
returns integer language sql security definer set search_path = '' as $$
  with gone as (delete from public.creators where status = 'rejected' and decided_at < now() - interval '6 months' returning 1)
  select count(*)::integer from gone;
$$;

revoke all on function private.copy_commission_to_order, private.products_paid, private.commission_amount,
  private.commission_due, private.order_creator, private.lock_creator from public, anon, authenticated;
revoke all on function public.settle_creator_commission, public.creator_orders_to_settle, public.creator_balances,
  public.open_creator_payout, public.mark_creator_payout_paid, public.cancel_creator_payout,
  public.set_creator_commission_cancelled, public.confirm_creator_paypal, public.erase_creator,
  public.delete_old_creator_applications from public, anon, authenticated;
grant execute on function public.settle_creator_commission, public.creator_orders_to_settle, public.creator_balances,
  public.open_creator_payout, public.mark_creator_payout_paid, public.cancel_creator_payout,
  public.set_creator_commission_cancelled, public.confirm_creator_paypal, public.erase_creator,
  public.delete_old_creator_applications to service_role;
