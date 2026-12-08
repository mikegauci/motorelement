drop table public.illustrations;

alter table public.order_items
  add column generated_car_image_id uuid
    references public.generated_car_images (id) on delete set null;

create index order_items_generated_car_image_id_idx
  on public.order_items (generated_car_image_id)
  where generated_car_image_id is not null;

create table public.customers_corner_builds (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null unique
    references public.order_items (id) on delete cascade,
  status text not null check (status in ('approved', 'rejected')),
  featured boolean not null default false,
  first_name text,
  car_label text,
  photo_url text,
  mockup_url text,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint customers_corner_builds_approved_complete check (
    status <> 'approved'
    or (first_name is not null and car_label is not null
        and photo_url is not null and mockup_url is not null)
  ),
  constraint customers_corner_builds_featured_approved check (
    not featured or status = 'approved'
  )
);

create index customers_corner_builds_public_idx
  on public.customers_corner_builds (featured desc, reviewed_at desc)
  where status = 'approved';

alter table public.customers_corner_builds enable row level security;

create policy "customers_corner_builds_admin_all" on public.customers_corner_builds
  for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "customers_corner_builds_public_read" on public.customers_corner_builds
  for select to anon
  using (status = 'approved');

revoke all on public.customers_corner_builds from anon;
grant select (id, featured, first_name, car_label, photo_url, mockup_url, reviewed_at)
  on public.customers_corner_builds to anon;
revoke truncate, trigger, references on public.customers_corner_builds from authenticated;
