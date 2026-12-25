-- Customers can't spend gift cards or store credit until staff turn spending on.
alter table public.gift_card_settings
  add column spending_enabled boolean not null default false,
  add column spending_updated_at timestamptz not null default now(),
  add column spending_updated_by text;

-- total still includes the gift card share. amount_refunded covers both shares, so the bank card
-- refund is amount_refunded - gift_card_refunded. promotion_code_id is set only when a code was
-- checked and applied by us, because Stripe doesn't count those uses.
alter table public.orders
  add column gift_card_amount integer not null default 0 check (gift_card_amount >= 0),
  add column gift_card_refunded integer not null default 0,
  add column promotion_code_id text,
  add constraint orders_gift_card_refunded_check
    check (gift_card_refunded between 0 and gift_card_amount and gift_card_refunded <= amount_refunded);
create index orders_promotion_code on public.orders(promotion_code_id) where promotion_code_id is not null;

alter table public.gift_card_purchases
  add column dispute_status text check (dispute_status in ('open','won','lost'));

create function private.lock_order(p_order_id uuid)
returns public.orders language plpgsql set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order_id for update;
  if o.id is null then raise exception 'order_not_found'; end if;
  return o;
end $$;

-- Holds p_amount across the cards for a pending order, or nothing at all. Credit that expires
-- soonest goes first, then the smallest balance. p_code_uses_left is Stripe's remaining uses, or null.
create function public.hold_order_gift_cards(p_order_id uuid, p_card_ids uuid[], p_amount integer, p_test_mode boolean,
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
    if p_test_mode is distinct from
      exists (select 1 from public.gift_card_purchases p where p.gift_card_id = c.id and p.test_mode) then
      raise exception 'wrong_mode';
    end if;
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

-- Uses that Stripe can't see: paid orders, and open checkouts that still hold a balance.
create function public.promotion_code_uses(p_promotion_code_id text)
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.orders o where o.promotion_code_id = p_promotion_code_id
    and (o.paid_at is not null or exists (
      select 1 from public.gift_card_holds h where h.order_id = o.id and h.status = 'held'));
$$;

-- Spends an order's holds. A hold that was already released is taken again if the balance is still
-- there. Returns the cents that could not be taken. Safe to repeat.
create function public.capture_order_gift_cards(p_order_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare o public.orders; h public.gift_card_holds; again public.gift_card_holds;
begin
  o := private.lock_order(p_order_id);
  for h in select * from public.gift_card_holds
      where order_id = o.id and status <> 'captured' order by gift_card_id, id loop
    if h.status = 'held' then
      perform public.capture_gift_card_hold(h.id);
    else
      begin
        again := public.hold_gift_card('recapture:' || h.id, h.gift_card_id, h.amount, o.id);
        perform public.capture_gift_card_hold(again.id);
      exception when raise_exception then null;
      end;
    end if;
  end loop;
  return o.gift_card_amount - (select coalesce(sum(amount), 0) from public.gift_card_holds
    where order_id = o.id and status = 'captured');
end $$;

-- Does nothing once the order is paid.
create function public.release_order_gift_cards(p_order_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_id uuid;
begin
  o := private.lock_order(p_order_id);
  if o.paid_at is not null then return; end if;
  for v_id in select id from public.gift_card_holds
      where order_id = o.id and status = 'held' order by gift_card_id, id loop
    perform public.release_gift_card_hold(v_id);
  end loop;
end $$;

-- Puts value back on the cards an order used, never-expiring cards first. Returns the order.
create function public.refund_order_gift_cards(p_key text, p_order_id uuid, p_amount integer,
  p_actor text default null, p_reason text default null)
returns public.orders language plpgsql security definer set search_path = '' as $$
declare o public.orders; h record; v_left integer := p_amount; v_take integer;
begin
  o := private.lock_order(p_order_id);
  if exists (select 1 from public.gift_card_entries e join public.gift_card_holds x on x.id = e.hold_id
      where x.order_id = o.id and e.idempotency_key = p_key || ':' || x.id) then return o; end if;
  if coalesce(p_amount, 0) <= 0 then raise exception 'invalid_amount'; end if;
  perform private.lock_gift_card(x.gift_card_id)
    from (select distinct gift_card_id from public.gift_card_holds where order_id = o.id order by 1) x;
  for h in select x.id, x.amount - x.refunded as available from public.gift_card_holds x
      join public.gift_cards c on c.id = x.gift_card_id
      where x.order_id = o.id and x.status = 'captured' and x.refunded < x.amount
      order by c.expires_at desc nulls first, x.id loop
    v_take := least(v_left, h.available);
    exit when v_take = 0;
    perform public.refund_gift_card(p_key || ':' || h.id, h.id, v_take, p_actor, p_reason);
    v_left := v_left - v_take;
  end loop;
  if v_left > 0 then raise exception 'refund_too_large'; end if;
  update public.orders set gift_card_refunded = gift_card_refunded + p_amount,
    amount_refunded = amount_refunded + p_amount where id = o.id returning * into o;
  return o;
end $$;

-- p_card_refunded is Stripe's running total, so repeated and out-of-order events change nothing.
create function public.record_order_card_refund(p_order_id uuid, p_card_refunded integer)
returns void language sql security definer set search_path = '' as $$
  update public.orders set amount_refunded = p_card_refunded + gift_card_refunded
    where id = p_order_id and amount_refunded < p_card_refunded + gift_card_refunded;
$$;

-- Freezes the bought card while a dispute is open or lost, and unfreezes it when won. It never
-- enables a card that staff or a refund disabled.
create function public.set_gift_card_dispute(p_purchase_id uuid, p_status text, p_key text)
returns public.gift_card_purchases language plpgsql security definer set search_path = '' as $$
declare p public.gift_card_purchases; c public.gift_cards; v_last public.gift_card_entries;
begin
  p := private.lock_gift_card_purchase(p_purchase_id);
  if p.gift_card_id is null then
    if p.status = 'refunded' then return p; end if;
    raise exception 'purchase_not_completed';
  end if;
  c := private.lock_gift_card(p.gift_card_id);
  if p_status in ('open','lost') then
    perform public.set_gift_card_disabled('dispute:' || p_key || ':freeze', c.id, true, null, 'Payment disputed');
  elsif c.status = 'disabled' and p.status = 'paid' then
    select * into v_last from public.gift_card_entries
      where gift_card_id = c.id and type in ('disable','enable') order by id desc limit 1;
    if v_last.idempotency_key like 'dispute:%:freeze' then
      perform public.set_gift_card_disabled('dispute:' || p_key || ':unfreeze', c.id, false, null, 'Dispute won');
    end if;
  end if;
  update public.gift_card_purchases set dispute_status = p_status where id = p.id returning * into p;
  return p;
end $$;

revoke all on function private.lock_order from public, anon, authenticated;
revoke all on function public.hold_order_gift_cards, public.promotion_code_uses, public.capture_order_gift_cards,
  public.release_order_gift_cards, public.refund_order_gift_cards, public.record_order_card_refund,
  public.set_gift_card_dispute from public, anon, authenticated;
grant execute on function public.hold_order_gift_cards, public.promotion_code_uses, public.capture_order_gift_cards,
  public.release_order_gift_cards, public.refund_order_gift_cards, public.record_order_card_refund,
  public.set_gift_card_dispute to service_role;
