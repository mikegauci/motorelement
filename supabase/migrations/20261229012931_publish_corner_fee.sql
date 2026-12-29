-- Artwork is prepared outside the transaction. Recheck the fee under lock
-- before exposing either a new listing or extra products on an existing one.
create function public.publish_corner_fee(p_fee_id uuid, p_attempt integer, p_listing jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  f public.customers_corner_fees;
  l public.customers_corner_listings;
  published uuid;
begin
  select * into f from public.customers_corner_fees where id = p_fee_id for update;
  if not found or f.status <> 'paid' or f.attempts <> p_attempt or f.amount_refunded >= f.amount then
    raise exception 'Listing fee changed' using errcode = 'P0001';
  end if;
  if f.test_mode and (select enabled from public.customers_corner_settings where id = 1) then
    raise exception 'Test payment in live shop' using errcode = 'P0001';
  end if;

  -- Both paths also run check_corner_listing, which locks and checks the order.
  l := jsonb_populate_record(null::public.customers_corner_listings, p_listing);
  if l.id is null then
    insert into public.customers_corner_listings
      (slug, order_item_id, customer_id, brand, model, year, first_name, instagram, product_types,
       color, main_side, two_sided, landscape, artwork, listed_by, owner_agreed_at)
    values (l.slug, f.order_item_id, f.customer_id, f.brand, f.model, f.year, f.first_name, f.instagram,
            f.product_types, l.color, l.main_side, l.two_sided, l.landscape, l.artwork, 'owner', f.owner_agreed_at)
    returning id into published;
  else
    update public.customers_corner_listings as current_listing
    set product_types = array(
      select unnest_type from unnest(array['apparel','poster','canvas']) with ordinality t(unnest_type, n)
      where unnest_type = any(current_listing.product_types || f.product_types) order by n
    ), updated_at = now()
    where id = l.id and order_item_id = f.order_item_id and status = 'live'
    returning id into published;
    if not found then raise exception 'Listing changed' using errcode = 'P0001'; end if;
  end if;
  update public.customers_corner_fees set status = 'live', reason = null, updated_at = now() where id = f.id;
  return published;
end $$;
revoke all on function public.publish_corner_fee(uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.publish_corner_fee(uuid, integer, jsonb) to service_role;
