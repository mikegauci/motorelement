create index if not exists order_events_drop_claimed_idx
  on public.order_events (order_id)
  where type = 'drop_stock_claimed';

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
        and exists (
          select 1 from public.order_events e
          where e.order_id = o.id and e.type = 'drop_stock_claimed'
        )
      )
    )
  group by oi.product_id
$$;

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
    with mine as (
      select oi.product_id, sum(oi.quantity)::bigint as qty
      from public.order_items oi
      where oi.order_id = p_order_id
      group by oi.product_id
    )
    select d.product_id, d.stock_cap, coalesce(t.taken, 0) + m.qty
    from public.product_drops d
    join mine m on m.product_id = d.product_id
    left join public.drop_units_taken(ids, true) t on t.product_id = d.product_id
    where d.stock_cap is not null and coalesce(t.taken, 0) + m.qty > d.stock_cap;

  if not found then
    insert into public.order_events (order_id, type, message, data)
    values (p_order_id, 'drop_stock_claimed', 'Limited drop units held for checkout', jsonb_build_object('productIds', ids));
  end if;
end
$$;

revoke execute on function public.claim_drop_stock(uuid) from public, anon, authenticated;
grant execute on function public.claim_drop_stock(uuid) to service_role;
