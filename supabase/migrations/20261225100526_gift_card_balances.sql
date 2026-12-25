-- Amounts are US cents. balance includes held, so the spendable amount is balance - held.
create table public.gift_cards (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('gift_card','store_credit')),
  source text not null check (source in ('purchase','admin','referral')),
  status text not null default 'active' check (status in ('active','disabled')),
  code_hash text not null unique,
  code_encrypted text not null,
  code_last4 text not null check (char_length(code_last4) = 4),
  initial_amount integer not null check (initial_amount > 0),
  balance integer not null check (balance >= 0),
  held integer not null default 0 check (held >= 0),
  expires_at timestamptz,
  customer_id uuid references public.customers(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint gift_cards_no_overspend check (held <= balance),
  constraint gift_cards_never_expire check (kind = 'store_credit' or expires_at is null)
);
create index gift_cards_latest on public.gift_cards(created_at desc);
create index gift_cards_customer on public.gift_cards(customer_id);
create index gift_cards_order on public.gift_cards(order_id);

create table public.gift_card_holds (
  id uuid primary key default gen_random_uuid(),
  gift_card_id uuid not null references public.gift_cards(id),
  order_id uuid references public.orders(id) on delete set null,
  amount integer not null check (amount > 0),
  refunded integer not null default 0,
  status text not null default 'held' check (status in ('held','captured','released')),
  created_at timestamptz not null default now(),
  constraint gift_card_holds_refund check (refunded between 0 and amount and (refunded = 0 or status = 'captured'))
);
create index gift_card_holds_card on public.gift_card_holds(gift_card_id);
create index gift_card_holds_order on public.gift_card_holds(order_id);
create index gift_card_holds_open on public.gift_card_holds(created_at) where status = 'held';

create table public.gift_card_entries (
  id bigint generated always as identity primary key,
  gift_card_id uuid not null references public.gift_cards(id),
  hold_id uuid references public.gift_card_holds(id),
  type text not null check (type in ('issue','hold','capture','release','refund','adjust','disable','enable')),
  balance_change integer not null default 0,
  held_change integer not null default 0,
  balance_after integer not null,
  held_after integer not null,
  idempotency_key text not null unique check (char_length(idempotency_key) between 1 and 200),
  actor text,
  reason text check (char_length(reason) <= 500),
  created_at timestamptz not null default now(),
  constraint gift_card_entries_reason check (type not in ('adjust','disable','enable') or btrim(coalesce(reason,'')) <> '')
);
create index gift_card_entries_card on public.gift_card_entries(gift_card_id, id desc);
create index gift_card_entries_hold on public.gift_card_entries(hold_id);

-- service_role can read. Every change goes through the functions below.
alter table public.gift_cards enable row level security;
alter table public.gift_card_holds enable row level security;
alter table public.gift_card_entries enable row level security;
revoke all on public.gift_cards, public.gift_card_holds, public.gift_card_entries
  from public, anon, authenticated, service_role;
grant select on public.gift_cards, public.gift_card_holds, public.gift_card_entries to service_role;

create function private.keep_gift_card_entries() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'gift_card_entries is append-only';
end $$;
create trigger keep_gift_card_entries before update or delete or truncate on public.gift_card_entries
for each statement execute function private.keep_gift_card_entries();

-- Serialises calls that share a key and returns the entry an earlier call wrote, if any.
create function private.gift_card_replay(p_key text, p_type text)
returns public.gift_card_entries language plpgsql set search_path = '' as $$
declare e public.gift_card_entries;
begin
  perform pg_advisory_xact_lock(hashtextextended('gift_card:' || p_key, 0));
  select * into e from public.gift_card_entries where idempotency_key = p_key;
  if e.id is not null and e.type <> p_type then raise exception 'key_reused'; end if;
  return e;
end $$;

create function private.lock_gift_card(p_card_id uuid)
returns public.gift_cards language plpgsql set search_path = '' as $$
declare c public.gift_cards;
begin
  select * into c from public.gift_cards where id = p_card_id for update;
  if c.id is null then raise exception 'card_not_found'; end if;
  return c;
end $$;

-- Applies one change to a locked card and records it in the ledger.
create function private.change_gift_card(p_card_id uuid, p_type text, p_balance integer, p_held integer,
  p_hold_id uuid, p_key text, p_actor text, p_reason text)
returns public.gift_cards language plpgsql set search_path = '' as $$
declare c public.gift_cards;
begin
  update public.gift_cards set balance = balance + p_balance, held = held + p_held
    where id = p_card_id returning * into c;
  insert into public.gift_card_entries(gift_card_id, hold_id, type, balance_change, held_change,
      balance_after, held_after, idempotency_key, actor, reason)
    values (c.id, p_hold_id, p_type, p_balance, p_held, c.balance, c.held, p_key, p_actor, nullif(btrim(p_reason),''));
  return c;
end $$;

create function public.issue_gift_card(p_key text, p_code_hash text, p_code_encrypted text, p_code_last4 text,
  p_kind text, p_source text, p_amount integer, p_expires_at timestamptz default null,
  p_customer_id uuid default null, p_order_id uuid default null, p_actor text default null, p_reason text default null)
returns public.gift_cards language plpgsql security definer set search_path = '' as $$
declare e public.gift_card_entries; c public.gift_cards;
begin
  e := private.gift_card_replay(p_key, 'issue');
  if e.id is not null then
    select * into c from public.gift_cards where id = e.gift_card_id;
    if (c.initial_amount, c.kind, c.source) is distinct from (p_amount, p_kind, p_source) then
      raise exception 'key_reused';
    end if;
    return c;
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'invalid_amount'; end if;
  if p_expires_at <= now() then raise exception 'expired'; end if;
  insert into public.gift_cards(kind, source, code_hash, code_encrypted, code_last4, initial_amount, balance,
      expires_at, customer_id, order_id)
    values (p_kind, p_source, p_code_hash, p_code_encrypted, p_code_last4, p_amount, 0,
      p_expires_at, p_customer_id, p_order_id)
    returning * into c;
  return private.change_gift_card(c.id, 'issue', p_amount, 0, null, p_key, p_actor, p_reason);
end $$;

create function public.hold_gift_card(p_key text, p_card_id uuid, p_amount integer, p_order_id uuid default null)
returns public.gift_card_holds language plpgsql security definer set search_path = '' as $$
declare e public.gift_card_entries; c public.gift_cards; h public.gift_card_holds;
begin
  e := private.gift_card_replay(p_key, 'hold');
  if e.id is not null then
    select * into h from public.gift_card_holds where id = e.hold_id;
    if (h.gift_card_id, h.amount) is distinct from (p_card_id, p_amount) then raise exception 'key_reused'; end if;
    return h;
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'invalid_amount'; end if;
  c := private.lock_gift_card(p_card_id);
  if c.status <> 'active' then raise exception 'card_disabled'; end if;
  if c.expires_at <= now() then raise exception 'expired'; end if;
  if c.balance - c.held < p_amount then raise exception 'insufficient_balance'; end if;
  insert into public.gift_card_holds(gift_card_id, order_id, amount)
    values (c.id, p_order_id, p_amount) returning * into h;
  perform private.change_gift_card(c.id, 'hold', 0, p_amount, h.id, p_key, null, null);
  return h;
end $$;

-- Capture and release run once per hold, so the hold id is their key. Neither checks status or
-- expiry: a checkout that started while the card was valid can still finish.
create function private.settle_gift_card_hold(p_hold_id uuid, p_type text, p_status text)
returns public.gift_card_holds language plpgsql set search_path = '' as $$
declare h public.gift_card_holds;
begin
  select * into h from public.gift_card_holds where id = p_hold_id;
  if h.id is null then raise exception 'hold_not_found'; end if;
  perform private.lock_gift_card(h.gift_card_id);
  select * into h from public.gift_card_holds where id = p_hold_id for update;
  if h.status = p_status then return h; end if;
  if h.status <> 'held' then raise exception 'hold_%', h.status; end if;
  update public.gift_card_holds set status = p_status where id = h.id returning * into h;
  perform private.change_gift_card(h.gift_card_id, p_type,
    case when p_type = 'capture' then -h.amount else 0 end, -h.amount, h.id, p_type || ':' || h.id, null, null);
  return h;
end $$;

create function public.capture_gift_card_hold(p_hold_id uuid)
returns public.gift_card_holds language sql security definer set search_path = '' as $$
  select private.settle_gift_card_hold(p_hold_id, 'capture', 'captured');
$$;

create function public.release_gift_card_hold(p_hold_id uuid)
returns public.gift_card_holds language sql security definer set search_path = '' as $$
  select private.settle_gift_card_hold(p_hold_id, 'release', 'released');
$$;

-- Expiring credit stays usable for at least 30 days after a refund.
create function public.refund_gift_card(p_key text, p_hold_id uuid, p_amount integer,
  p_actor text default null, p_reason text default null)
returns public.gift_card_holds language plpgsql security definer set search_path = '' as $$
declare e public.gift_card_entries; h public.gift_card_holds;
begin
  e := private.gift_card_replay(p_key, 'refund');
  if e.id is not null then
    if (e.hold_id, e.balance_change) is distinct from (p_hold_id, p_amount) then raise exception 'key_reused'; end if;
    select * into h from public.gift_card_holds where id = e.hold_id;
    return h;
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'invalid_amount'; end if;
  select * into h from public.gift_card_holds where id = p_hold_id;
  if h.id is null then raise exception 'hold_not_found'; end if;
  perform private.lock_gift_card(h.gift_card_id);
  select * into h from public.gift_card_holds where id = p_hold_id for update;
  if h.status <> 'captured' then raise exception 'hold_not_captured'; end if;
  if p_amount > h.amount - h.refunded then raise exception 'refund_too_large'; end if;
  update public.gift_card_holds set refunded = refunded + p_amount where id = h.id returning * into h;
  update public.gift_cards set expires_at = greatest(expires_at, now() + interval '30 days')
    where id = h.gift_card_id and expires_at is not null;
  perform private.change_gift_card(h.gift_card_id, 'refund', p_amount, 0, h.id, p_key, p_actor, p_reason);
  return h;
end $$;

create function public.adjust_gift_card(p_key text, p_card_id uuid, p_change integer, p_actor text, p_reason text)
returns public.gift_cards language plpgsql security definer set search_path = '' as $$
declare e public.gift_card_entries; c public.gift_cards;
begin
  e := private.gift_card_replay(p_key, 'adjust');
  if e.id is not null then
    if (e.gift_card_id, e.balance_change) is distinct from (p_card_id, p_change) then raise exception 'key_reused'; end if;
    select * into c from public.gift_cards where id = e.gift_card_id;
    return c;
  end if;
  if coalesce(p_change, 0) = 0 then raise exception 'invalid_amount'; end if;
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'reason_required'; end if;
  c := private.lock_gift_card(p_card_id);
  if c.expires_at <= now() and p_change > 0 then raise exception 'expired'; end if;
  if c.balance - c.held + p_change < 0 then raise exception 'insufficient_balance'; end if;
  return private.change_gift_card(c.id, 'adjust', p_change, 0, null, p_key, p_actor, p_reason);
end $$;

create function public.set_gift_card_disabled(p_key text, p_card_id uuid, p_disabled boolean, p_actor text, p_reason text)
returns public.gift_cards language plpgsql security definer set search_path = '' as $$
declare e public.gift_card_entries; c public.gift_cards;
  v_type text := case when p_disabled then 'disable' else 'enable' end;
  v_status text := case when p_disabled then 'disabled' else 'active' end;
begin
  e := private.gift_card_replay(p_key, v_type);
  if e.id is not null then
    if e.gift_card_id is distinct from p_card_id then raise exception 'key_reused'; end if;
    select * into c from public.gift_cards where id = e.gift_card_id;
    return c;
  end if;
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'reason_required'; end if;
  c := private.lock_gift_card(p_card_id);
  if c.status = v_status then return c; end if;
  update public.gift_cards set status = v_status where id = c.id;
  return private.change_gift_card(c.id, v_type, 0, 0, null, p_key, p_actor, p_reason);
end $$;

revoke all on function private.keep_gift_card_entries, private.gift_card_replay, private.lock_gift_card,
  private.change_gift_card, private.settle_gift_card_hold from public, anon, authenticated;
revoke all on function public.issue_gift_card, public.hold_gift_card, public.capture_gift_card_hold,
  public.release_gift_card_hold, public.refund_gift_card, public.adjust_gift_card, public.set_gift_card_disabled
  from public, anon, authenticated;
grant execute on function public.issue_gift_card, public.hold_gift_card, public.capture_gift_card_hold,
  public.release_gift_card_hold, public.refund_gift_card, public.adjust_gift_card, public.set_gift_card_disabled
  to service_role;
