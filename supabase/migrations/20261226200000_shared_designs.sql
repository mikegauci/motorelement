-- Share my artwork. The button stays staff only until staff turn it on. Links already made keep working.
create table public.shared_design_settings (
  id integer primary key default 1 check (id = 1),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by text
);
insert into public.shared_design_settings default values;

-- One row per link. Only the finished, reduced picture is stored, never the artwork it came from.
-- remove_key_hash proves which browser made the link. customer_id and order_id are only used to find
-- a person's links when they are anonymised.
create table public.shared_designs (
  id uuid primary key default gen_random_uuid(),
  token text not null unique check (token ~ '^[A-Za-z0-9]{12}$'),
  remove_key_hash text not null check (remove_key_hash ~ '^[0-9a-f]{64}$'),
  product_id uuid references public.products(id) on delete set null,
  picture_path text unique,
  theme text not null check (theme in ('dark','light')),
  customer_id uuid references public.customers(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  shares integer not null default 0 check (shares >= 0),
  visits integer not null default 0 check (visits >= 0),
  make_yours integer not null default 0 check (make_yours >= 0),
  opened_at timestamptz,
  removed_at timestamptz,
  removed_by text check (removed_by in ('customer','staff')),
  created_at timestamptz not null default now(),
  constraint shared_designs_removed check (
    (removed_at is null and removed_by is null and picture_path is not null)
    or (removed_at is not null and removed_by is not null and picture_path is null))
);
create index shared_designs_created_idx on public.shared_designs (created_at desc);
create index shared_designs_customer_idx on public.shared_designs (customer_id) where customer_id is not null;
create index shared_designs_order_idx on public.shared_designs (order_id) where order_id is not null;

-- The shared page a buyer came from in the same visit. Never shown to the person who shared it.
alter table public.orders add column shared_design_id uuid references public.shared_designs(id) on delete set null;
create index orders_shared_design_idx on public.orders (shared_design_id) where shared_design_id is not null;

alter table public.shared_design_settings enable row level security;
alter table public.shared_designs enable row level security;
revoke all on public.shared_design_settings, public.shared_designs from public, anon, authenticated, service_role;
grant select, update on public.shared_design_settings to service_role;
grant select, insert, delete on public.shared_designs to service_role;
grant update (picture_path, opened_at, removed_at, removed_by) on public.shared_designs to service_role;

-- Totals only. Nothing about who shared, visited or clicked is stored.
create function public.count_shared_design(p_token text, p_event text)
returns void language sql security definer set search_path = '' as $$
  update public.shared_designs set
    shares = shares + (p_event = 'share')::integer,
    visits = visits + (p_event = 'visit')::integer,
    make_yours = make_yours + (p_event = 'make_yours')::integer
  where token = p_token and removed_at is null and p_event in ('share','visit','make_yours');
$$;

-- Ties links made in the buyer's own browser to their order. A link tied to a paid order stays with it.
create function public.link_shared_designs(p_order_id uuid, p_ids uuid[])
returns void language sql security definer set search_path = '' as $$
  update public.shared_designs s set order_id = p_order_id
  where s.id = any(p_ids) and not exists (
    select 1 from public.orders o where o.id = s.order_id and o.paid_at is not null);
$$;

-- Admin list with paid orders that came from each link. Stripe test orders and cancelled orders don't count.
create function public.list_shared_designs(p_token text, p_limit integer, p_offset integer)
returns table (id uuid, token text, product_name text, shares integer, visits integer, make_yours integer,
  orders bigint, created_at timestamptz, removed_at timestamptz, removed_by text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.token, p.name, s.shares, s.visits, s.make_yours,
    (select count(*) from public.orders o where o.shared_design_id = s.id and o.paid_at is not null
      and o.status not in ('cancelled','refunded') and coalesce(o.stripe_session_id, '') not like 'cs_test_%'),
    s.created_at, s.removed_at, s.removed_by
  from public.shared_designs s left join public.products p on p.id = s.product_id
  where p_token is null or s.token = p_token
  order by s.created_at desc, s.id
  limit least(p_limit, 100) offset p_offset;
$$;

create function public.shared_design_totals()
returns table (links bigint, shares bigint, visits bigint, make_yours bigint, orders bigint)
language sql stable security definer set search_path = '' as $$
  select count(*) filter (where removed_at is null), coalesce(sum(shares), 0), coalesce(sum(visits), 0),
    coalesce(sum(make_yours), 0),
    (select count(*) from public.orders o where o.shared_design_id is not null and o.paid_at is not null
      and o.status not in ('cancelled','refunded') and coalesce(o.stripe_session_id, '') not like 'cs_test_%')
  from public.shared_designs;
$$;

-- Links that were made but never shared or opened are deleted after 7 days.
create function public.clean_shared_designs()
returns void language sql security definer set search_path = '' as $$
  delete from public.shared_designs where shares = 0 and visits = 0 and opened_at is null and order_id is null
    and removed_at is null and created_at < now() - interval '7 days';
$$;

-- Pictures with no link left. The app deletes the files, because storage rows must not be deleted here.
create function public.orphaned_shared_pictures()
returns setof text language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
  where o.bucket_id = 'shared-designs' and o.created_at < now() - interval '1 hour'
    and not exists (select 1 from public.shared_designs s where s.picture_path = o.name)
  order by o.created_at limit 100;
$$;

-- Anonymising a customer deletes their links, so the pages stop at once.
create function private.erase_shared_designs() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.shared_designs where customer_id = new.id
    or order_id in (select id from public.orders where customer_id = new.id);
  return null;
end $$;
create trigger erase_shared_designs after update of anonymised_at on public.customers
  for each row when (old.anonymised_at is null and new.anonymised_at is not null)
  execute function private.erase_shared_designs();

revoke all on function private.erase_shared_designs from public, anon, authenticated;
revoke all on function public.count_shared_design, public.link_shared_designs, public.list_shared_designs,
  public.shared_design_totals, public.clean_shared_designs, public.orphaned_shared_pictures
  from public, anon, authenticated;
grant execute on function public.count_shared_design, public.link_shared_designs, public.list_shared_designs,
  public.shared_design_totals, public.clean_shared_designs, public.orphaned_shared_pictures to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shared-designs', 'shared-designs', false, 2097152, array['image/jpeg']);
