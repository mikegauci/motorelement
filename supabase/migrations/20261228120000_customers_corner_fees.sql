-- Fees owners pay to list a design, one row per payment. A fee paid with an order is part of that
-- order's total; one paid from the account has its own Stripe checkout.
create table public.customers_corner_fees (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  paid_with text not null check (paid_with in ('order','account')),
  product_types text[] not null check (
    cardinality(product_types) between 1 and 3 and product_types <@ array['apparel','poster','canvas']),
  amount integer not null check (amount between 1 and 800),
  amount_refunded integer not null default 0 check (amount_refunded between 0 and amount),
  brand text check (brand ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(brand) <= 40 and brand <> 'images'),
  model text check (model ~ '\S' and char_length(model) <= 60),
  year smallint check (year between 1885 and 2100),
  first_name text check (first_name ~ '^\S+$' and char_length(first_name) <= 40),
  instagram text check (instagram ~ '^[a-z0-9._]{1,30}$'),
  owner_agreed_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending','paid','review','live','not_listed')),
  reason text check (char_length(reason) <= 300),
  attempts smallint not null default 0,
  test_mode boolean not null,
  stripe_session_id text unique,
  stripe_payment_id text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customers_corner_fees_paid check (status = 'pending' or paid_at is not null),
  constraint customers_corner_fees_details check (
    status in ('live','not_listed') or (brand is not null and model is not null and first_name is not null))
);
create unique index customers_corner_fees_order_idx on public.customers_corner_fees (order_item_id) where paid_with = 'order';
create unique index customers_corner_fees_open_idx on public.customers_corner_fees (order_item_id)
  where paid_with = 'account' and status = 'pending';
create index customers_corner_fees_item_idx on public.customers_corner_fees (order_item_id);
create index customers_corner_fees_customer_idx on public.customers_corner_fees (customer_id) where customer_id is not null;
create index customers_corner_fees_status_idx on public.customers_corner_fees (status, updated_at) where status in ('pending','paid','review');

alter table public.customers_corner_fees enable row level security;
revoke all on public.customers_corner_fees from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.customers_corner_fees to service_role;

-- Fees with something to do: an order was just paid, a design can go live, or its order was closed first.
-- A fee that was just tried rests for two minutes, so two runs never publish it at once.
create function public.due_corner_fees(p_order_id uuid default null)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select f.id from public.customers_corner_fees f
  join public.order_items i on i.id = f.order_item_id
  join public.orders o on o.id = i.order_id
  where (p_order_id is null or o.id = p_order_id) and o.paid_at is not null
    and (f.attempts = 0 or f.updated_at < now() - interval '2 minutes')
    and ((f.status = 'pending' and f.paid_with = 'order')
      or (f.status = 'paid' and o.status in ('paid','in_production','shipped','delivered','cancelled','refunded'))
      or (f.status = 'review' and o.status in ('cancelled','refunded')))
  order by f.updated_at limit 20;
$$;

-- What paid fees brought in, after refunds. Fees paid with an order are also part of that order's total.
create function public.corner_fee_totals()
returns table (paid_with text, fees bigint, amount bigint)
language sql stable security definer set search_path = '' as $$
  select f.paid_with, count(*), sum(f.amount - f.amount_refunded) from public.customers_corner_fees f
  where f.paid_at is not null and not f.test_mode group by f.paid_with;
$$;

-- Anonymising also clears what the owner typed and stops designs that aren't live yet.
create or replace function private.erase_corner_listings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.customers_corner_listings where customer_id = new.id or order_item_id in (
    select i.id from public.order_items i join public.orders o on o.id = i.order_id where o.customer_id = new.id);
  delete from public.customers_corner_fees where status = 'pending' and order_item_id in (
    select i.id from public.order_items i join public.orders o on o.id = i.order_id
    where o.customer_id = new.id and (paid_with = 'account' or o.paid_at is null));
  update public.customers_corner_fees set brand = null, model = null, year = null, first_name = null, instagram = null,
    customer_id = null, updated_at = now(), paid_at = coalesce(paid_at, now()),
    reason = case when status = 'live' then reason else 'The customer was anonymised' end,
    status = case when status = 'live' then 'live' else 'not_listed' end
  where customer_id = new.id or order_item_id in (
    select i.id from public.order_items i join public.orders o on o.id = i.order_id where o.customer_id = new.id);
  return null;
end $$;

revoke all on function public.due_corner_fees, public.corner_fee_totals from public, anon, authenticated;
grant execute on function public.due_corner_fees, public.corner_fee_totals to service_role;
