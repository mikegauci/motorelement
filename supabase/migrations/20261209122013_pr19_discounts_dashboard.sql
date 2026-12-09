alter table public.orders
  add column amount_discount integer not null default 0 check (amount_discount >= 0),
  add column discount_code text;

alter table public.order_items
  add column unit_cost integer check (unit_cost >= 0);

create or replace function public.set_order_item_unit_cost()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.unit_cost is null and new.printify_variant_id is not null then
    select v.cost into new.unit_cost
    from public.product_variants v
    where v.printify_variant_id = new.printify_variant_id
      and v.printify_product_id = new.printify_product_id
    limit 1;
  end if;
  return new;
end;
$$;

revoke execute on function public.set_order_item_unit_cost() from public, anon, authenticated;

create trigger order_items_set_unit_cost
  before insert on public.order_items
  for each row execute function public.set_order_item_unit_cost();

update public.order_items oi
set unit_cost = v.cost
from public.product_variants v
where oi.unit_cost is null
  and v.printify_variant_id = oi.printify_variant_id
  and v.printify_product_id = oi.printify_product_id;

create table public.generation_jobs (
  id uuid primary key default gen_random_uuid(),
  fal_request_id text not null unique,
  endpoint_id text not null,
  kind text not null check (kind in ('car', 'car_tweak', 'background_text', 'background_image', 'background_tweak')),
  status text not null default 'queued' check (status in ('queued', 'completed', 'failed', 'cancelled')),
  est_cost_usd numeric(10, 4) not null default 0 check (est_cost_usd >= 0),
  admin boolean not null default false,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create index generation_jobs_created_at_idx on public.generation_jobs (created_at);

alter table public.generation_jobs enable row level security;

create policy "generation_jobs_admin_read" on public.generation_jobs
  for select to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
