-- Customer's Corner shop. The new pages stay staff only until staff turn them on.
create table public.customers_corner_settings (
  id integer primary key default 1 check (id = 1),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by text
);
insert into public.customers_corner_settings default values;

-- One listing per order item. artwork holds the paths of the reduced previews and is never public.
-- Fees and commission get their own tables in later migrations, tied to the listing id.
create table public.customers_corner_listings (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 6 and 120),
  order_item_id uuid not null unique references public.order_items(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete cascade,
  brand text not null check (brand ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(brand) <= 40 and brand <> 'images'),
  model text not null check (model ~ '\S' and char_length(model) <= 60),
  year smallint check (year between 1885 and 2100),
  first_name text not null check (first_name ~ '^\S+$' and char_length(first_name) <= 40),
  instagram text check (instagram ~ '^[a-z0-9._]{1,30}$'),
  product_types text[] not null check (
    cardinality(product_types) between 1 and 3 and product_types <@ array['apparel','poster','canvas']),
  color text,
  main_side text not null check (main_side in ('front','back')),
  two_sided boolean not null,
  landscape boolean not null,
  artwork jsonb,
  google_shopping boolean not null default false,
  listed_by text not null check (listed_by in ('owner','staff')),
  owner_agreed_at timestamptz not null,
  status text not null default 'live' check (status in ('live','taken_down')),
  taken_down_at timestamptz,
  taken_down_reason text check (taken_down_reason in ('staff','order','owner')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customers_corner_listings_state check (
    (status = 'live' and jsonb_typeof(artwork) = 'object' and taken_down_at is null and taken_down_reason is null)
    or (status = 'taken_down' and artwork is null and taken_down_at is not null and taken_down_reason is not null))
);
create index customers_corner_listings_live_idx on public.customers_corner_listings (created_at desc, id) where status = 'live';
create index customers_corner_listings_brand_idx on public.customers_corner_listings (brand, created_at desc) where status = 'live';
create index customers_corner_listings_customer_idx on public.customers_corner_listings (customer_id) where customer_id is not null;

alter table public.customers_corner_settings enable row level security;
alter table public.customers_corner_listings enable row level security;
revoke all on public.customers_corner_settings, public.customers_corner_listings from public, anon, authenticated, service_role;
grant select, update on public.customers_corner_settings to service_role;
grant select, insert, update, delete on public.customers_corner_listings to service_role;
grant select (enabled) on public.customers_corner_settings to anon, authenticated;
grant select (id, slug, brand, model, year, first_name, instagram, product_types, color, main_side, two_sided,
  landscape, status, created_at, updated_at) on public.customers_corner_listings to anon, authenticated;

create policy read_corner_switch on public.customers_corner_settings for select to anon, authenticated using (true);
create policy read_live_corner_listings on public.customers_corner_listings for select to anon, authenticated
  using (status = 'live' and (select s.enabled from public.customers_corner_settings s));

create function public.customers_corner_brands()
returns table (brand text, listings bigint)
language sql stable security invoker set search_path = '' as $$
  select l.brand, count(*) from public.customers_corner_listings l where l.status = 'live' group by l.brand order by l.brand;
$$;

-- A listing can only be live while its order is paid and its customer isn't anonymised. nowait stops a
-- restore and a refund from blocking each other: the restore fails and staff try again.
create function private.check_corner_listing() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  if new.status <> 'live' then return new; end if;
  select o.* into v_order from public.orders o join public.order_items i on i.order_id = o.id
  where i.id = new.order_item_id for share of o nowait;
  if v_order.paid_at is null or v_order.status in ('pending','cancelled','expired','refunded') then
    raise exception 'This order is not paid' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.customers c
    where c.id in (new.customer_id, v_order.customer_id) and c.anonymised_at is not null) then
    raise exception 'This customer was anonymised' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger check_corner_listing before insert or update on public.customers_corner_listings
  for each row execute function private.check_corner_listing();

-- Cancelling or fully refunding the order takes its listings down at once, whichever code did it.
create function private.take_down_corner_listings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.customers_corner_listings set status = 'taken_down', taken_down_reason = 'order',
    taken_down_at = now(), artwork = null, updated_at = now()
  where status = 'live' and order_item_id in (select id from public.order_items where order_id = new.id);
  return null;
end $$;
create trigger take_down_corner_listings after update of status on public.orders
  for each row when (new.status in ('cancelled','refunded') and old.status is distinct from new.status)
  execute function private.take_down_corner_listings();

create function private.erase_corner_listings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.customers_corner_listings where customer_id = new.id or order_item_id in (
    select i.id from public.order_items i join public.orders o on o.id = i.order_id where o.customer_id = new.id);
  return null;
end $$;
create trigger erase_corner_listings after update of anonymised_at on public.customers
  for each row when (old.anonymised_at is null and new.anonymised_at is not null)
  execute function private.erase_corner_listings();

-- Previews no live listing uses. The app deletes the files, because storage rows must not be deleted here.
create function public.orphaned_corner_previews()
returns setof text language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
  where o.bucket_id = 'customers-corner' and o.created_at < now() - interval '10 minutes'
    and not exists (select 1 from public.customers_corner_listings l
      where o.name in (l.artwork #>> '{front,path}', l.artwork #>> '{back,path}'))
  order by o.created_at limit 100;
$$;

revoke all on function private.check_corner_listing, private.take_down_corner_listings, private.erase_corner_listings
  from public, anon, authenticated;
revoke all on function public.customers_corner_brands, public.orphaned_corner_previews from public, anon, authenticated;
grant execute on function public.customers_corner_brands to anon, authenticated, service_role;
grant execute on function public.orphaned_corner_previews to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('customers-corner', 'customers-corner', false, 5242880, array['image/webp']);
