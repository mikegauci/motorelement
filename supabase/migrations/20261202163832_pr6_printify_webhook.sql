create table public.printify_events (
  id text primary key,
  type text not null,
  printify_order_id text,
  event_created_at timestamptz,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

alter table public.printify_events enable row level security;

create policy "printify_events_admin_all" on public.printify_events
  for all
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

alter table public.order_events
  add column printify_event_id text;

alter table public.orders
  add column printify_status text,
  add column printify_status_at timestamptz,
  add column tracking_carrier text,
  add column tracking_number text,
  add column tracking_url text,
  add column shipped_at timestamptz,
  add column delivered_at timestamptz,
  add column shipments jsonb not null default '[]'::jsonb;
