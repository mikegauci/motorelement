alter table public.order_items
  add column customers_corner_opt_in boolean not null default false;

create index order_items_customers_corner_opt_in_idx
  on public.order_items (order_id)
  where customers_corner_opt_in;
