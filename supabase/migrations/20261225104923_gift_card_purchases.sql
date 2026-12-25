-- One row. Customers can't buy gift cards until staff turn sales on.
create table public.gift_card_settings (
  id smallint primary key default 1 check (id = 1),
  sales_enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by text
);
insert into public.gift_card_settings default values;

-- Kept apart from orders so gift cards never reach Printify, order numbers, profit or marketing.
create table public.gift_card_purchases (
  id uuid primary key default gen_random_uuid(),
  purchase_number bigint generated always as identity (start with 1001) unique,
  status text not null default 'pending' check (status in ('pending','paid','refunded')),
  amount integer not null check (amount between 1000 and 25000),
  recipient_name text not null check (char_length(recipient_name) between 1 and 80),
  recipient_email text not null check (char_length(recipient_email) between 3 and 254),
  sender_name text not null check (char_length(sender_name) between 1 and 80),
  message text check (char_length(message) <= 500),
  deliver_on date,
  test_mode boolean not null default false,
  stripe_session_id text unique,
  stripe_payment_id text unique,
  buyer_email text,
  customer_id uuid references public.customers(id) on delete set null,
  gift_card_id uuid unique references public.gift_cards(id),
  amount_refunded integer not null default 0,
  refund_removed integer not null default 0,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  constraint gift_card_purchases_card check (status <> 'paid' or gift_card_id is not null),
  constraint gift_card_purchases_refund check (
    amount_refunded between 0 and amount and refund_removed between 0 and amount_refunded)
);
create index gift_card_purchases_customer on public.gift_card_purchases(customer_id);

-- One row per email. The row id is the Resend idempotency key, so a retry can't send twice.
create table public.gift_card_emails (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.gift_card_purchases(id) on delete cascade,
  kind text not null check (kind in ('delivery','receipt')),
  recipient text not null,
  status text not null default 'scheduled' check (status in ('scheduled','sending','sent','failed','cancelled')),
  send_after timestamptz not null default now(),
  attempts integer not null default 0,
  error text,
  resend_id text,
  actor text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index gift_card_emails_one_open on public.gift_card_emails(purchase_id, kind)
  where status in ('scheduled','sending');
create index gift_card_emails_due on public.gift_card_emails(send_after)
  where status in ('scheduled','sending');
create index gift_card_emails_purchase on public.gift_card_emails(purchase_id, created_at desc);

alter table public.gift_card_settings enable row level security;
alter table public.gift_card_purchases enable row level security;
alter table public.gift_card_emails enable row level security;
revoke all on public.gift_card_settings, public.gift_card_purchases, public.gift_card_emails
  from public, anon, authenticated, service_role;
grant select, update on public.gift_card_settings to service_role;
grant select, insert, delete, update (stripe_session_id) on public.gift_card_purchases to service_role;
grant select, insert, update on public.gift_card_emails to service_role;

create function private.lock_gift_card_purchase(p_purchase_id uuid)
returns public.gift_card_purchases language plpgsql set search_path = '' as $$
declare p public.gift_card_purchases;
begin
  select * into p from public.gift_card_purchases where id = p_purchase_id for update;
  if p.id is null then raise exception 'purchase_not_found'; end if;
  return p;
end $$;

-- Takes a refund off the card, as far as the unspent balance allows. The purchase must be locked.
create function private.apply_gift_card_refund(p_purchase_id uuid)
returns void language plpgsql set search_path = '' as $$
declare p public.gift_card_purchases; c public.gift_cards; v_take integer;
begin
  select * into p from public.gift_card_purchases where id = p_purchase_id;
  if p.gift_card_id is null or p.amount_refunded = 0 then return; end if;
  c := private.lock_gift_card(p.gift_card_id);
  v_take := least(p.amount_refunded - p.refund_removed, c.balance - c.held);
  if v_take > 0 then
    perform private.change_gift_card(c.id, 'adjust', -v_take, 0, null,
      'purchase-refund:' || p.id || ':' || p.amount_refunded, null, 'Purchase refunded');
    update public.gift_card_purchases set refund_removed = refund_removed + v_take where id = p.id;
  end if;
  if p.amount_refunded = p.amount then
    if c.status = 'active' then
      update public.gift_cards set status = 'disabled' where id = c.id;
      perform private.change_gift_card(c.id, 'disable', 0, 0, null,
        'purchase-refund-disable:' || p.id, null, 'Purchase refunded');
    end if;
    update public.gift_card_purchases set status = 'refunded' where id = p.id;
    update public.gift_card_emails set status = 'cancelled', error = 'Purchase refunded', updated_at = now()
      where purchase_id = p.id and status = 'scheduled';
  end if;
end $$;

-- Links the issued card to its payment and queues both emails, once. Returns false on a repeat.
-- The card may only be missing when the payment was fully refunded before this ran.
create function public.complete_gift_card_purchase(p_purchase_id uuid, p_gift_card_id uuid,
  p_payment_id text, p_buyer_email text, p_customer_id uuid default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare p public.gift_card_purchases;
begin
  p := private.lock_gift_card_purchase(p_purchase_id);
  if p.status <> 'pending' then return false; end if;
  if p_gift_card_id is null and p.amount_refunded < p.amount then raise exception 'gift_card_required'; end if;
  update public.gift_card_purchases set
      status = case when p_gift_card_id is null then 'refunded' else 'paid' end,
      gift_card_id = p_gift_card_id, stripe_payment_id = p_payment_id,
      buyer_email = p_buyer_email, customer_id = p_customer_id, paid_at = now()
    where id = p.id;
  if p_gift_card_id is null then return true; end if;
  insert into public.gift_card_emails(purchase_id, kind, recipient, send_after) values
    (p.id, 'delivery', p.recipient_email,
      greatest(now(), (p.deliver_on + time '09:00') at time zone 'America/New_York'));
  if p_buyer_email is not null then
    insert into public.gift_card_emails(purchase_id, kind, recipient) values (p.id, 'receipt', p_buyer_email);
  end if;
  perform private.apply_gift_card_refund(p.id);
  return true;
end $$;

-- p_amount_refunded is Stripe's running total, so repeated and out-of-order events change nothing.
create function public.refund_gift_card_purchase(p_purchase_id uuid, p_amount_refunded integer)
returns public.gift_card_purchases language plpgsql security definer set search_path = '' as $$
declare p public.gift_card_purchases;
begin
  p := private.lock_gift_card_purchase(p_purchase_id);
  if least(p_amount_refunded, p.amount) > p.amount_refunded then
    update public.gift_card_purchases set amount_refunded = least(p_amount_refunded, amount) where id = p.id;
    perform private.apply_gift_card_refund(p.id);
  end if;
  select * into p from public.gift_card_purchases where id = p.id;
  return p;
end $$;

-- Moves a delivery that has not gone out to the new address. Returns false when none is waiting.
create function public.correct_gift_card_recipient(p_purchase_id uuid, p_email text, p_actor text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare p public.gift_card_purchases; e public.gift_card_emails;
begin
  p := private.lock_gift_card_purchase(p_purchase_id);
  if p.status <> 'paid' then raise exception 'purchase_not_active'; end if;
  select * into e from public.gift_card_emails
    where purchase_id = p.id and kind = 'delivery' and status in ('scheduled','sending') for update;
  if e.status = 'sending' then raise exception 'delivery_in_progress'; end if;
  update public.gift_card_purchases set recipient_email = p_email where id = p.id;
  if e.id is null then return false; end if;
  update public.gift_card_emails set status = 'cancelled', error = 'Recipient email corrected', updated_at = now()
    where id = e.id;
  insert into public.gift_card_emails(purchase_id, kind, recipient, send_after, actor)
    values (p.id, 'delivery', p_email, e.send_after, p_actor);
  return true;
end $$;

-- Erasing a customer erases the gift cards they bought. On cards they only received, it erases
-- their own details and the message. It is refused while one of those cards is waiting to be sent.
create function private.anonymise_gift_card_purchases() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_bought uuid[]; v_received uuid[];
begin
  select coalesce(array_agg(id), '{}') into v_bought from public.gift_card_purchases
    where customer_id = new.id or lower(buyer_email) = lower(old.email);
  select coalesce(array_agg(id), '{}') into v_received from public.gift_card_purchases
    where lower(recipient_email) = lower(old.email) and id <> all(v_bought);
  if exists (select 1 from public.gift_card_emails
      where purchase_id = any(v_bought || v_received) and status in ('scheduled','sending')) then
    raise exception 'A gift card for this customer is still waiting to be sent. Refund it or wait until it is sent.';
  end if;
  update public.gift_card_purchases set recipient_name = 'redacted', recipient_email = 'redacted', message = null
    where id = any(v_bought || v_received);
  update public.gift_card_purchases set sender_name = 'redacted',
      buyer_email = case when buyer_email is not null then 'redacted' end
    where id = any(v_bought);
  update public.gift_card_emails set recipient = 'redacted'
    where purchase_id = any(v_bought) or (purchase_id = any(v_received) and kind = 'delivery');
  return new;
end $$;
create trigger anonymise_gift_card_purchases after update of anonymised_at on public.customers
for each row when (old.anonymised_at is null and new.anonymised_at is not null)
execute function private.anonymise_gift_card_purchases();

revoke all on function private.lock_gift_card_purchase, private.apply_gift_card_refund,
  private.anonymise_gift_card_purchases from public, anon, authenticated;
revoke all on function public.complete_gift_card_purchase, public.refund_gift_card_purchase,
  public.correct_gift_card_recipient from public, anon, authenticated;
grant execute on function public.complete_gift_card_purchase, public.refund_gift_card_purchase,
  public.correct_gift_card_recipient to service_role;
