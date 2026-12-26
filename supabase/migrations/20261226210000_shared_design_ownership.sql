-- A signed-in owner always takes precedence over a browser's checkout history.
create or replace function public.link_shared_designs(p_order_id uuid, p_ids uuid[])
returns void language sql security definer set search_path = '' as $$
  update public.shared_designs s set order_id = p_order_id
  where s.id = any(p_ids) and s.customer_id is null and s.removed_at is null
    and not exists (
      select 1 from public.orders o where o.id = s.order_id
        and (o.paid_at is not null or o.customer_id is not null));
$$;

update public.shared_designs set order_id = null
where customer_id is not null and order_id is not null;

create or replace function private.erase_shared_designs() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.shared_designs where customer_id = new.id
    or (customer_id is null and order_id in (select id from public.orders where customer_id = new.id));
  return null;
end $$;
