alter table public.order_items
  add column if not exists artwork_approved_at timestamptz,
  add column if not exists artwork_approved_by text;

create index if not exists order_items_designer_order_id_idx
  on public.order_items (order_id)
  where illustration_mode = 'designer';

create index if not exists orders_status_created_at_idx
  on public.orders (status, created_at desc);
