create table public.product_drops (
  product_id uuid primary key references public.products(id) on delete cascade,
  source_product_id uuid references public.products(id) on delete set null,
  available_from timestamptz not null,
  available_until timestamptz not null,
  stock_cap integer check (stock_cap is null or stock_cap > 0),
  background_url text not null check (char_length(background_url) between 1 and 1000),
  background_label text not null default '' check (char_length(background_label) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (available_until > available_from)
);

create index product_drops_window_idx
  on public.product_drops (available_from, available_until);

alter table public.product_drops enable row level security;

create policy "product_drops_public_read" on public.product_drops
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.active and p.visibility = 'public'
    )
  );

create policy "product_drops_admin_all" on public.product_drops
  for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create or replace function public.drop_units_taken(
  p_product_ids uuid[],
  p_include_pending boolean default true
)
returns table (product_id uuid, taken bigint)
language sql
stable
security definer
set search_path = public
as $$
  select oi.product_id, coalesce(sum(oi.quantity), 0)::bigint
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  join public.product_drops d on d.product_id = oi.product_id
  where oi.product_id = any(p_product_ids)
    and (
      o.status in ('paid', 'awaiting_artwork', 'in_production', 'shipped', 'delivered', 'fulfillment_failed')
      or (
        p_include_pending
        and o.status = 'pending'
        and o.created_at > now() - interval '35 minutes'
      )
    )
  group by oi.product_id
$$;

revoke execute on function public.drop_units_taken(uuid[], boolean) from public;
grant execute on function public.drop_units_taken(uuid[], boolean) to anon, authenticated, service_role;

create or replace function public.claim_drop_stock(p_order_id uuid)
returns table (product_id uuid, stock_cap integer, taken bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
  ids uuid[];
begin
  select array_agg(distinct oi.product_id) into ids
  from public.order_items oi
  where oi.order_id = p_order_id;

  if ids is null then
    return;
  end if;

  perform 1
  from public.product_drops d
  where d.product_id = any(ids) and d.stock_cap is not null
  order by d.product_id
  for update;

  return query
    select d.product_id, d.stock_cap, t.taken
    from public.product_drops d
    join public.drop_units_taken(ids, true) t on t.product_id = d.product_id
    where d.stock_cap is not null and t.taken > d.stock_cap;
end
$$;

revoke execute on function public.claim_drop_stock(uuid) from public, anon, authenticated;
grant execute on function public.claim_drop_stock(uuid) to service_role;
