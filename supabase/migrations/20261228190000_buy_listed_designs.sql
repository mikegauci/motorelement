-- A listed design gets its print files after payment, so its order item starts without artwork.
alter table public.order_items drop constraint order_items_ai_artwork_check;
alter table public.order_items add constraint order_items_ai_artwork_check check (
  illustration_mode = 'designer'
  or front_artwork_url is not null
  or back_artwork_url is not null
  or customization #>> '{listing,id}' is not null
);
