alter table public.orders
  add column if not exists external_order_id text;

create unique index if not exists orders_channel_external_order_id_key
  on public.orders (channel, external_order_id)
  where external_order_id is not null;

insert into public.products (slug, name, type, base_price, printify_blueprint_id, active, visibility)
values ('internal-tee', 'Classic Tee (Internal)', 't-shirt', 3500, '6a4d1b5c6c67e7b25505eece', true, 'internal')
on conflict (slug) do nothing;
