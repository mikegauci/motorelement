create or replace view public.customer_summaries
with (security_invoker = true) as
select
  c.id,
  c.email,
  c.name,
  c.created_at,
  c.tags,
  c.marketing_consent,
  c.marketing_consent_at,
  c.marketing_consent_source,
  c.anonymised_at,
  coalesce(s.order_count, 0) as order_count,
  coalesce(s.gross_cents, 0) as gross_cents,
  coalesce(s.refunded_cents, 0) as refunded_cents,
  coalesce(s.gross_cents, 0) - coalesce(s.refunded_cents, 0) as ltv_cents,
  s.first_order_at,
  s.last_order_at,
  coalesce(s.channels, '{}') as channels
from public.customers c
left join lateral (
  select
    count(*)::integer as order_count,
    sum(o.total - o.amount_discount)::integer as gross_cents,
    sum(o.amount_refunded)::integer as refunded_cents,
    min(coalesce(o.paid_at, o.created_at)) as first_order_at,
    max(coalesce(o.paid_at, o.created_at)) as last_order_at,
    array_agg(distinct o.channel order by o.channel) as channels
  from public.orders o
  where o.customer_id = c.id
    and o.status not in ('pending', 'expired')
    and not (o.channel = 'web' and o.paid_at is null)
) s on true;
