alter table public.customers
  add column tags text[] not null default '{}',
  add column marketing_consent boolean not null default false,
  add column marketing_consent_at timestamptz,
  add column marketing_consent_source text
    check (marketing_consent_source in ('checkout', 'admin', 'newsletter')),
  add column anonymised_at timestamptz;

create index customers_tags_idx on public.customers using gin (tags);
create index customers_marketing_consent_idx on public.customers (marketing_consent)
  where marketing_consent;

alter table public.orders
  add column amount_refunded integer not null default 0 check (amount_refunded >= 0),
  add column marketing_opt_in boolean not null default false;

create index orders_customer_email_lower_idx on public.orders (lower(customer_email));

alter table public.contact_messages
  add column status_changed_at timestamptz,
  add column status_changed_by text;

create index contact_messages_email_lower_idx on public.contact_messages (lower(email));
create index contact_messages_status_created_at_idx
  on public.contact_messages (status, created_at desc);

create table public.customer_events (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  type text not null,
  message text check (char_length(message) <= 5000),
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index customer_events_customer_id_created_at_idx
  on public.customer_events (customer_id, created_at desc);

alter table public.customer_events enable row level security;

create policy "customer_events_admin_all" on public.customer_events
  for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

revoke all on public.customer_events from anon;

update public.orders o
set amount_refunded = least(o.total, coalesce(r.refunded, 0))
from (
  select
    e.order_id,
    max(greatest(
      coalesce((e.data ->> 'amountRefunded')::integer, 0),
      coalesce((e.data ->> 'totalRefunded')::integer, 0)
    )) as refunded
  from public.order_events e
  where e.type in ('refunded', 'partially_refunded', 'refund_issued', 'order_cancelled')
  group by e.order_id
) r
where r.order_id = o.id;

insert into public.customers (email, name)
select distinct on (lower(o.customer_email))
  lower(o.customer_email),
  coalesce(nullif(trim(o.shipping_address ->> 'name'), ''), '')
from public.orders o
where o.customer_email is not null
  and lower(o.customer_email) <> 'info@motorelement.com'
  and o.status not in ('pending', 'expired')
order by lower(o.customer_email), o.created_at
on conflict (email) do nothing;

update public.orders o
set customer_id = c.id
from public.customers c
where o.customer_id is null
  and o.customer_email is not null
  and lower(o.customer_email) = c.email
  and o.status not in ('pending', 'expired');

create view public.customer_summaries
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
    sum(o.total)::integer as gross_cents,
    sum(o.amount_refunded)::integer as refunded_cents,
    min(coalesce(o.paid_at, o.created_at)) as first_order_at,
    max(coalesce(o.paid_at, o.created_at)) as last_order_at,
    array_agg(distinct o.channel order by o.channel) as channels
  from public.orders o
  where o.customer_id = c.id
    and o.status not in ('pending', 'expired')
    and not (o.channel = 'web' and o.paid_at is null)
) s on true;

revoke all on public.customer_summaries from anon;

create view public.customer_tag_counts
with (security_invoker = true) as
select tag, count(*)::integer as customers
from public.customers, unnest(tags) as tag
group by tag;

revoke all on public.customer_tag_counts from anon;

create function public.anonymise_customer(p_customer_id uuid, p_admin text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  select email into v_email
  from public.customers
  where id = p_customer_id and anonymised_at is null
  for update;

  if v_email is null then
    raise exception 'Customer not found or already anonymised';
  end if;

  update public.order_items
  set customization = customization - 'customerNotes' - 'customerPhotoUrl' - 'requestedText'
  where customization is not null
    and order_id in (
      select id from public.orders
      where customer_id = p_customer_id or lower(customer_email) = v_email
    );

  update public.order_emails
  set recipient = 'redacted'
  where order_id in (
    select id from public.orders
    where customer_id = p_customer_id or lower(customer_email) = v_email
  );

  update public.orders
  set customer_email = null,
      customer_id = p_customer_id,
      shipping_address = case
        when shipping_address ? 'country'
          then jsonb_build_object('country', shipping_address -> 'country')
        else null
      end
  where customer_id = p_customer_id or lower(customer_email) = v_email;

  update public.contact_messages
  set name = 'Anonymised',
      email = 'redacted@invalid',
      subject = null,
      order_number = null,
      message = '[removed]',
      ip_hash = null,
      user_agent = null
  where lower(email) = v_email;

  delete from public.customer_events where customer_id = p_customer_id;

  update public.customers
  set email = 'anonymised+' || p_customer_id::text || '@invalid',
      name = '',
      tags = '{}',
      marketing_consent = false,
      marketing_consent_at = now(),
      marketing_consent_source = 'admin',
      anonymised_at = now()
  where id = p_customer_id;

  insert into public.customer_events (customer_id, type, message, data)
  values (p_customer_id, 'anonymised', 'Personal data erased', jsonb_build_object('admin', p_admin));
end;
$$;

revoke all on function public.anonymise_customer(uuid, text) from public, anon, authenticated;
grant execute on function public.anonymise_customer(uuid, text) to service_role;
