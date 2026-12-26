-- Sharing after an order. source says where a link was made. order_item_id lets a second share of the
-- same item reuse its live link.
alter table public.shared_designs
  add column source text not null default 'product' check (source in ('product','order','account','email')),
  add column order_item_id uuid references public.order_items(id) on delete set null;
create unique index shared_designs_order_item_idx on public.shared_designs (order_item_id)
  where order_item_id is not null and removed_at is null;

-- Links made from an order are cleaned up like the others when nobody shares or opens them.
create or replace function public.clean_shared_designs()
returns void language sql security definer set search_path = '' as $$
  delete from public.shared_designs where shares = 0 and visits = 0 and opened_at is null
    and (order_id is null or order_item_id is not null)
    and removed_at is null and created_at < now() - interval '7 days';
$$;

-- The admin list, now with where each link was made. A new column needs the function to be made again.
drop function public.list_shared_designs(text, integer, integer);
create function public.list_shared_designs(p_token text, p_limit integer, p_offset integer)
returns table (id uuid, token text, product_name text, source text, shares integer, visits integer, make_yours integer,
  orders bigint, created_at timestamptz, removed_at timestamptz, removed_by text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.token, p.name, s.source, s.shares, s.visits, s.make_yours,
    (select count(*) from public.orders o where o.shared_design_id = s.id and o.paid_at is not null
      and o.status not in ('cancelled','refunded') and coalesce(o.stripe_session_id, '') not like 'cs_test_%'),
    s.created_at, s.removed_at, s.removed_by
  from public.shared_designs s left join public.products p on p.id = s.product_id
  where p_token is null or s.token = p_token
  order by s.created_at desc, s.id
  limit least(p_limit, 100) offset p_offset;
$$;

-- The same totals as shared_design_totals, for each place a link can be made. links counts removed ones too.
create function public.shared_design_sources()
returns table (source text, links bigint, shares bigint, visits bigint, make_yours bigint, orders bigint)
language sql stable security definer set search_path = '' as $$
  select s.source, count(*), sum(s.shares), sum(s.visits), sum(s.make_yours),
    (select count(*) from public.orders o join public.shared_designs d on d.id = o.shared_design_id
      where d.source = s.source and o.paid_at is not null and o.status not in ('cancelled','refunded')
        and coalesce(o.stripe_session_id, '') not like 'cs_test_%')
  from public.shared_designs s group by s.source;
$$;

revoke all on function public.list_shared_designs, public.shared_design_sources from public, anon, authenticated;
grant execute on function public.list_shared_designs, public.shared_design_sources to service_role;
