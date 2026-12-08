alter table public.products
  add column description text,
  add column sort_order integer not null default 0,
  add column printify_synced_at timestamptz,
  add column updated_at timestamptz not null default now(),
  add constraint products_base_price_check check (base_price >= 0),
  add constraint products_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  printify_product_id text not null,
  printify_variant_id bigint not null,
  title text not null,
  color text,
  color_hex text,
  size text not null,
  price integer not null check (price >= 0),
  cost integer check (cost >= 0),
  enabled boolean not null default false,
  available boolean not null default true,
  printify_removed boolean not null default false,
  sort_order integer not null default 0,
  synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_variants_printify_unique unique (product_id, printify_product_id, printify_variant_id),
  constraint product_variants_color_hex_format check (color_hex is null or color_hex ~ '^#[0-9a-fA-F]{6}$')
);

create unique index product_variants_option_unique
  on public.product_variants (product_id, lower(coalesce(color, '')), lower(size));
create index product_variants_product_sort on public.product_variants (product_id, sort_order);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  url text not null,
  storage_path text,
  alt text not null default '',
  color text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index product_images_product_sort on public.product_images (product_id, sort_order);

create table public.print_areas (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  position text not null check (position in ('front', 'back')),
  color text,
  x numeric(6, 4) not null default 0.5 check (x between 0 and 1),
  y numeric(6, 4) not null default 0.5 check (y between 0 and 1),
  scale numeric(6, 4) not null default 1 check (scale > 0 and scale <= 2),
  angle numeric(6, 2) not null default 0 check (angle between -360 and 360),
  updated_at timestamptz not null default now()
);

create unique index print_areas_placement_unique
  on public.print_areas (product_id, position, lower(coalesce(color, '')));

create or replace function public.refresh_product_base_price()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  target uuid := coalesce(new.product_id, old.product_id);
  lowest integer;
begin
  select min(price) into lowest
  from public.product_variants
  where product_id = target and enabled and available and not printify_removed;
  if lowest is not null then
    update public.products set base_price = lowest where id = target and base_price <> lowest;
  end if;
  return null;
end;
$$;


create trigger product_variants_refresh_base_price
  after insert or update or delete on public.product_variants
  for each row execute function public.refresh_product_base_price();

alter table public.product_variants enable row level security;
alter table public.product_images enable row level security;
alter table public.print_areas enable row level security;

create policy "product_variants_public_read" on public.product_variants
  for select to anon, authenticated
  using (
    enabled and available and not printify_removed
    and exists (
      select 1 from public.products p
      where p.id = product_id and p.active and p.visibility = 'public'
    )
  );

create policy "product_variants_admin_all" on public.product_variants
  for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "product_images_public_read" on public.product_images
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.active and p.visibility = 'public'
    )
  );

create policy "product_images_admin_all" on public.product_images
  for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "print_areas_admin_all" on public.print_areas
  for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "product_images_bucket_admin_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'product-images'
    and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "product_images_bucket_admin_update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'product-images'
    and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "product_images_bucket_admin_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'product-images'
    and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

insert into public.product_variants
  (product_id, printify_product_id, printify_variant_id, color, color_hex, size, price, cost, sort_order, title, enabled, available)
select p.id, v.printify_product_id, v.printify_variant_id, v.color, v.color_hex, v.size, v.price, v.cost, v.sort_order,
       v.color || ' / ' || v.size, true, true
from (values
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 12102, 'White', '#ffffff', 'S', 3500, 2944, 0),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 12102, 'White', '#ffffff', 'S', 3500, 2944, 0),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 12101, 'White', '#ffffff', 'M', 3500, 2944, 1),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 12101, 'White', '#ffffff', 'M', 3500, 2944, 1),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 12100, 'White', '#ffffff', 'L', 3500, 2944, 2),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 12100, 'White', '#ffffff', 'L', 3500, 2944, 2),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 12103, 'White', '#ffffff', 'XL', 3500, 2944, 3),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 12103, 'White', '#ffffff', 'XL', 3500, 2944, 3),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 12104, 'White', '#ffffff', '2XL', 3800, 3151, 4),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 12104, 'White', '#ffffff', '2XL', 3800, 3151, 4),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 12105, 'White', '#ffffff', '3XL', 4000, 3249, 5),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 12105, 'White', '#ffffff', '3XL', 4000, 3249, 5),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 24031, 'White', '#ffffff', '4XL', 4200, 3299, 6),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 24031, 'White', '#ffffff', '4XL', 4200, 3299, 6),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 24164, 'White', '#ffffff', '5XL', 4200, 3312, 7),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 24164, 'White', '#ffffff', '5XL', 4200, 3312, 7),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 12126, 'Black', '#000000', 'S', 3500, 2944, 100),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 12126, 'Black', '#000000', 'S', 3500, 2944, 100),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 12125, 'Black', '#000000', 'M', 3500, 2944, 101),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 12125, 'Black', '#000000', 'M', 3500, 2944, 101),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 12124, 'Black', '#000000', 'L', 3500, 2944, 102),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 12124, 'Black', '#000000', 'L', 3500, 2944, 102),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 12127, 'Black', '#000000', 'XL', 3500, 2944, 103),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 12127, 'Black', '#000000', 'XL', 3500, 2944, 103),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 12128, 'Black', '#000000', '2XL', 3800, 3151, 104),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 12128, 'Black', '#000000', '2XL', 3800, 3151, 104),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 12129, 'Black', '#000000', '3XL', 4000, 3249, 105),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 12129, 'Black', '#000000', '3XL', 4000, 3249, 105),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 24039, 'Black', '#000000', '4XL', 4200, 3299, 106),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 24039, 'Black', '#000000', '4XL', 4200, 3299, 106),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 24171, 'Black', '#000000', '5XL', 4200, 3312, 107),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 24171, 'Black', '#000000', '5XL', 4200, 3312, 107),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 12072, 'Sport Grey', '#CACACA', 'S', 3500, 2944, 200),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 12072, 'Sport Grey', '#CACACA', 'S', 3500, 2944, 200),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 12071, 'Sport Grey', '#CACACA', 'M', 3500, 2944, 201),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 12071, 'Sport Grey', '#CACACA', 'M', 3500, 2944, 201),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 12070, 'Sport Grey', '#CACACA', 'L', 3500, 2944, 202),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 12070, 'Sport Grey', '#CACACA', 'L', 3500, 2944, 202),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 12073, 'Sport Grey', '#CACACA', 'XL', 3500, 2944, 203),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 12073, 'Sport Grey', '#CACACA', 'XL', 3500, 2944, 203),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 12074, 'Sport Grey', '#CACACA', '2XL', 3800, 3151, 204),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 12074, 'Sport Grey', '#CACACA', '2XL', 3800, 3151, 204),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 12075, 'Sport Grey', '#CACACA', '3XL', 4000, 3249, 205),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 12075, 'Sport Grey', '#CACACA', '3XL', 4000, 3249, 205),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 24021, 'Sport Grey', '#CACACA', '4XL', 4200, 3299, 206),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 24021, 'Sport Grey', '#CACACA', '4XL', 4200, 3299, 206),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 24153, 'Sport Grey', '#CACACA', '5XL', 4200, 3312, 207),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 24153, 'Sport Grey', '#CACACA', '5XL', 4200, 3312, 207),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 11988, 'Navy', '#1a2237', 'S', 3500, 2944, 300),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 11988, 'Navy', '#1a2237', 'S', 3500, 2944, 300),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 11987, 'Navy', '#1a2237', 'M', 3500, 2944, 301),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 11987, 'Navy', '#1a2237', 'M', 3500, 2944, 301),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 11986, 'Navy', '#1a2237', 'L', 3500, 2944, 302),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 11986, 'Navy', '#1a2237', 'L', 3500, 2944, 302),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 11989, 'Navy', '#1a2237', 'XL', 3500, 2944, 303),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 11989, 'Navy', '#1a2237', 'XL', 3500, 2944, 303),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 11990, 'Navy', '#1a2237', '2XL', 3800, 3151, 304),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 11990, 'Navy', '#1a2237', '2XL', 3800, 3151, 304),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 11991, 'Navy', '#1a2237', '3XL', 4000, 3249, 305),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 11991, 'Navy', '#1a2237', '3XL', 4000, 3249, 305),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 23993, 'Navy', '#1a2237', '4XL', 4200, 3299, 306),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 23993, 'Navy', '#1a2237', '4XL', 4200, 3299, 306),
  ('classic-tee', '6a4d1b5c6c67e7b25505eece', 24126, 'Navy', '#1a2237', '5XL', 4200, 3312, 307),
  ('internal-tee', '6a4d1b5c6c67e7b25505eece', 24126, 'Navy', '#1a2237', '5XL', 4200, 3312, 307),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32910, 'White', '#ffffff', 'S', 4500, 2355, 0),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32911, 'White', '#ffffff', 'M', 4500, 2355, 1),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32912, 'White', '#ffffff', 'L', 4500, 2355, 2),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32913, 'White', '#ffffff', 'XL', 4500, 2355, 3),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32914, 'White', '#ffffff', '2XL', 4500, 2580, 4),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32915, 'White', '#ffffff', '3XL', 4500, 2709, 5),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32916, 'White', '#ffffff', '4XL', 4500, 2764, 6),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32917, 'White', '#ffffff', '5XL', 4500, 2764, 7),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32918, 'Black', '#000000', 'S', 4500, 2355, 100),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32919, 'Black', '#000000', 'M', 4500, 2355, 101),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32920, 'Black', '#000000', 'L', 4500, 2355, 102),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32921, 'Black', '#000000', 'XL', 4500, 2355, 103),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32922, 'Black', '#000000', '2XL', 4500, 2580, 104),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32923, 'Black', '#000000', '3XL', 4500, 2709, 105),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32924, 'Black', '#000000', '4XL', 4500, 2764, 106),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32925, 'Black', '#000000', '5XL', 4500, 2764, 107),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32878, 'Dark Heather', '#454545', 'S', 4500, 2355, 200),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32879, 'Dark Heather', '#454545', 'M', 4500, 2355, 201),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32880, 'Dark Heather', '#454545', 'L', 4500, 2355, 202),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32881, 'Dark Heather', '#454545', 'XL', 4500, 2355, 203),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32882, 'Dark Heather', '#454545', '2XL', 4500, 2580, 204),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32883, 'Dark Heather', '#454545', '3XL', 4500, 2709, 205),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32884, 'Dark Heather', '#454545', '4XL', 4500, 2764, 206),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32885, 'Dark Heather', '#454545', '5XL', 4500, 2764, 207),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32894, 'Navy', '#1a2237', 'S', 4500, 2355, 300),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32895, 'Navy', '#1a2237', 'M', 4500, 2355, 301),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32896, 'Navy', '#1a2237', 'L', 4500, 2355, 302),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32897, 'Navy', '#1a2237', 'XL', 4500, 2355, 303),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32898, 'Navy', '#1a2237', '2XL', 4500, 2580, 304),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32899, 'Navy', '#1a2237', '3XL', 4500, 2709, 305),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32900, 'Navy', '#1a2237', '4XL', 4500, 2764, 306),
  ('heavyweight-hoodie', '69d8c3476246f29b190f7d9e', 32901, 'Navy', '#1a2237', '5XL', 4500, 2764, 307),
  ('ceramic-mug', '6a76ffbd53b99ebb73054a0e', 65216, 'White', '#ffffff', '11oz', 1199, 503, 0),
  ('ceramic-mug', '6a76ffbd53b99ebb73054a0e', 104692, 'White', '#ffffff', '15oz', 1399, 613, 1),
  ('ceramic-mug', '6a770b5ff9e2ca7b670f0f9d', 65217, 'Black', '#000000', '11oz', 1299, 711, 100),
  ('ceramic-mug', '6a770b5ff9e2ca7b670f0f9d', 104470, 'Black', '#000000', '15oz', 1499, 829, 101)
) as v (slug, printify_product_id, printify_variant_id, color, color_hex, size, price, cost, sort_order)
join public.products p on p.slug = v.slug;

insert into public.print_areas (product_id, position, color, x, y, scale, angle)
select p.id, 'front', v.color, v.x, v.y, 1, 0
from (values
  (null::text, 0.80, 0.50),
  ('Black', 0.74, 0.48)
) as v (color, x, y)
join public.products p on p.slug = 'ceramic-mug';

insert into public.product_images (product_id, url, alt, sort_order)
select p.id, v.url, v.alt, v.sort_order
from (values
  ('/images/gallery/t-shirt/lifestyle-golf.png', 'Custom car illustration tee, lifestyle shot', 0),
  ('/images/gallery/t-shirt/lifestyle-nsx.jpg', 'Custom NSX illustration tee, lifestyle shot', 1)
) as v (url, alt, sort_order)
join public.products p on p.slug = 'classic-tee';

update public.products set sort_order = case slug
  when 'classic-tee' then 0
  when 'heavyweight-hoodie' then 1
  when 'ceramic-mug' then 2
  else 10
end;
