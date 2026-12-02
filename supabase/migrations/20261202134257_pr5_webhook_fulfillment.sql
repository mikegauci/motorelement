create table public.stripe_events (
  id text primary key,
  type text not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

alter table public.stripe_events enable row level security;

create policy "stripe_events_admin_all" on public.stripe_events
  for all
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create table public.order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  type text not null,
  message text,
  data jsonb not null default '{}'::jsonb,
  stripe_event_id text,
  created_at timestamptz not null default now()
);

create index order_events_order_id_created_at_idx on public.order_events (order_id, created_at);

alter table public.order_events enable row level security;

create policy "order_events_admin_all" on public.order_events
  for all
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

alter table public.orders
  add column customer_email text,
  add column shipping_address jsonb,
  add column paid_at timestamptz;

create index orders_stripe_payment_id_idx on public.orders (stripe_payment_id);

alter table public.orders drop constraint orders_status_check;

alter table public.orders
  add constraint orders_status_check check (status in (
    'pending',
    'paid',
    'awaiting_artwork',
    'in_production',
    'shipped',
    'delivered',
    'cancelled',
    'expired',
    'refunded',
    'fulfillment_failed'
  ));
