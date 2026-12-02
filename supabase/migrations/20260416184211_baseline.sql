create table public.customers (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  name text not null,
  created_at timestamptz not null default now(),
  constraint customers_email_key unique (email)
);

alter table public.customers enable row level security;

create policy "customers_select_own" on public.customers
  for select using (auth.uid() = id);

create policy "customers_update_own" on public.customers
  for update using (auth.uid() = id);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text not null,
  base_price integer not null,
  printify_blueprint_id text not null,
  active boolean not null default true,
  slug text not null,
  thumbnail_url text,
  constraint products_type_check check (type = any (array['t-shirt', 'hoodie', 'poster', 'canvas', 'mug'])),
  constraint products_slug_unique unique (slug)
);

alter table public.products enable row level security;

create policy "products_select_active" on public.products
  for select using (active = true);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete restrict,
  status text not null default 'pending',
  stripe_payment_id text,
  printify_order_id text,
  total integer not null,
  created_at timestamptz not null default now(),
  constraint orders_status_check check (status = any (array['pending', 'paid', 'fulfilled', 'shipped', 'cancelled']))
);

alter table public.orders enable row level security;

create policy "orders_select_own" on public.orders
  for select using (auth.uid() = customer_id);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  quantity integer not null,
  size text not null,
  price integer not null,
  constraint order_items_quantity_check check (quantity > 0)
);

alter table public.order_items enable row level security;

create policy "order_items_select_own" on public.order_items
  for select using (
    exists (
      select 1 from public.orders
      where orders.id = order_items.order_id
        and orders.customer_id = auth.uid()
    )
  );

create table public.illustrations (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  original_image_url text not null,
  generated_image_url text,
  car_make text not null,
  car_model text not null,
  car_year integer not null,
  notes text,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  constraint illustrations_status_check check (status = any (array['pending', 'processing', 'complete', 'failed']))
);

alter table public.illustrations enable row level security;

create policy "illustrations_select_own" on public.illustrations
  for select using (auth.uid() = customer_id);

create policy "illustrations_insert_own" on public.illustrations
  for insert with check (auth.uid() = customer_id);

create table public.artwork (
  id uuid primary key default gen_random_uuid(),
  storage_path text not null,
  content_type text not null default 'image/png',
  bytes integer not null default 0,
  metadata jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.artwork enable row level security;

insert into storage.buckets (id, name, public)
values
  ('car-uploads', 'car-uploads', false),
  ('illustrations', 'illustrations', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('artwork', 'artwork', true, 52428800, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "car_uploads_insert_own" on storage.objects
  for insert with check (
    bucket_id = 'car-uploads'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "car_uploads_select_own" on storage.objects
  for select using (
    bucket_id = 'car-uploads'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "illustrations_public_select" on storage.objects
  for select using (bucket_id = 'illustrations');

create policy "Public read artwork" on storage.objects
  for select using (bucket_id = 'artwork');

create policy "Service role upload artwork" on storage.objects
  for insert with check (bucket_id = 'artwork');
