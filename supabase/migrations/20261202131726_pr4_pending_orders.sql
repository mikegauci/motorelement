alter table public.orders
  alter column customer_id drop not null;

alter table public.order_items
  add column color text,
  add column printify_product_id text,
  add column printify_variant_id integer,
  add column illustration_mode text not null default 'ai',
  add column front_artwork_url text,
  add column back_artwork_url text,
  add column download_artwork boolean not null default false,
  add column include_source_files boolean not null default false,
  add column designer_priority boolean not null default false,
  add column addons_total integer not null default 0,
  add column line_total integer generated always as (price * quantity + addons_total) stored,
  add column customization jsonb not null default '{}'::jsonb,
  add constraint order_items_illustration_mode_check check (illustration_mode in ('ai', 'designer')),
  add constraint order_items_price_check check (price >= 0),
  add constraint order_items_addons_total_check check (addons_total >= 0),
  add constraint order_items_ai_artwork_check check (
    illustration_mode = 'designer'
    or front_artwork_url is not null
    or back_artwork_url is not null
  );

create index orders_status_created_at_idx on public.orders (status, created_at desc);
