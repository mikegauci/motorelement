drop index if exists public.orders_channel_external_order_id_key;

create unique index orders_channel_external_order_id_key
  on public.orders (channel, external_order_id)
  where external_order_id is not null and status <> 'cancelled';
