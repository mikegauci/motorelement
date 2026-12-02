alter table public.products
  add column visibility text not null default 'public',
  add constraint products_visibility_check check (visibility in ('public', 'hidden', 'internal'));

alter table public.orders
  add column channel text not null default 'web',
  add column stripe_session_id text,
  add constraint orders_channel_check check (channel in ('web', 'etsy', 'manual')),
  add constraint orders_stripe_session_id_key unique (stripe_session_id);

alter table public.orders drop constraint orders_status_check;

update public.orders set status = 'in_production' where status = 'fulfilled';

alter table public.orders
  add constraint orders_status_check check (status in (
    'pending',
    'paid',
    'awaiting_artwork',
    'in_production',
    'shipped',
    'delivered',
    'cancelled',
    'refunded',
    'fulfillment_failed'
  ));

create index orders_customer_id_idx on public.orders (customer_id);
create index orders_printify_order_id_idx on public.orders (printify_order_id);
create index order_items_order_id_idx on public.order_items (order_id);
create index order_items_product_id_idx on public.order_items (product_id);
create index illustrations_customer_id_idx on public.illustrations (customer_id);
create index illustrations_order_id_idx on public.illustrations (order_id);

create table public.generated_car_images (
  id uuid primary key default gen_random_uuid(),
  storage_path text not null,
  content_type text not null default 'image/png',
  bytes integer not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.generated_backgrounds (
  id uuid primary key default gen_random_uuid(),
  storage_path text not null,
  content_type text not null default 'image/png',
  bytes integer not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.generated_car_images enable row level security;
alter table public.generated_backgrounds enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('car-images', 'car-images', true, 52428800, array['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
  ('backgrounds', 'backgrounds', true, 52428800, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

drop policy "customers_select_own" on public.customers;
drop policy "customers_update_own" on public.customers;
drop policy "orders_select_own" on public.orders;
drop policy "order_items_select_own" on public.order_items;
drop policy "illustrations_select_own" on public.illustrations;
drop policy "illustrations_insert_own" on public.illustrations;
drop policy "products_select_active" on public.products;

create policy "products_public_read" on public.products
  for select to anon, authenticated
  using (active = true and visibility = 'public');

create policy "products_admin_all" on public.products
  for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "customers_admin_all" on public.customers
  for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "orders_admin_all" on public.orders
  for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "order_items_admin_all" on public.order_items
  for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "illustrations_admin_all" on public.illustrations
  for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "artwork_admin_all" on public.artwork
  for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "generated_car_images_admin_all" on public.generated_car_images
  for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "generated_backgrounds_admin_all" on public.generated_backgrounds
  for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

revoke truncate, trigger, references on all tables in schema public from anon, authenticated;

drop policy "Service role upload artwork" on storage.objects;
drop policy "Public read artwork" on storage.objects;
drop policy "illustrations_public_select" on storage.objects;
