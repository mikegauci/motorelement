create table public.marketing_suppressions (
  email text primary key check (email = lower(email) and char_length(email) between 3 and 254),
  reason text not null default 'unsubscribed' check (reason in ('unsubscribed', 'admin', 'bounced', 'complained')),
  source text,
  created_at timestamptz not null default now()
);

alter table public.marketing_suppressions enable row level security;

create policy "marketing_suppressions_admin_all" on public.marketing_suppressions
  for all
  to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

revoke all on public.marketing_suppressions from anon;

create table public.saved_designs (
  id uuid primary key default gen_random_uuid(),
  token text not null unique check (char_length(token) between 20 and 64),
  email text not null check (email = lower(email) and char_length(email) between 3 and 254),
  customer_id uuid references public.customers(id) on delete set null,
  product_id uuid references public.products(id) on delete set null,
  product_slug text not null,
  color_title text,
  size_title text,
  snapshot jsonb not null,
  mockup_url text,
  expires_at timestamptz not null,
  purchased_at timestamptz,
  ip_hash text,
  created_at timestamptz not null default now()
);

create index saved_designs_email_idx on public.saved_designs (email, created_at desc);

alter table public.saved_designs enable row level security;

create policy "saved_designs_admin_all" on public.saved_designs
  for all
  to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

revoke all on public.saved_designs from anon;

create table public.marketing_emails (
  id uuid primary key default gen_random_uuid(),
  flow text not null check (flow in ('checkout_recovery', 'saved_design')),
  step smallint not null check (step between 1 and 5),
  email text not null,
  order_id uuid references public.orders(id) on delete cascade,
  saved_design_id uuid references public.saved_designs(id) on delete cascade,
  recovery_url text,
  status text not null default 'scheduled' check (status in ('scheduled', 'sending', 'sent', 'skipped', 'failed', 'cancelled')),
  send_after timestamptz not null,
  attempts integer not null default 0,
  skip_reason text,
  resend_id text,
  promotion_code_id text,
  promotion_code text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  check ((flow = 'checkout_recovery' and order_id is not null) or (flow = 'saved_design' and saved_design_id is not null)),
  unique (order_id, step),
  unique (saved_design_id, step)
);

create index marketing_emails_due_idx on public.marketing_emails (send_after) where status in ('scheduled', 'sending', 'failed');
create index marketing_emails_email_idx on public.marketing_emails (email);

alter table public.marketing_emails enable row level security;

create policy "marketing_emails_admin_all" on public.marketing_emails
  for all
  to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

revoke all on public.marketing_emails from anon;

create or replace function public.anonymise_customer(p_customer_id uuid, p_admin text)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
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

  update public.marketing_emails
  set email = 'redacted',
      recovery_url = null,
      status = case when status in ('scheduled', 'sending', 'failed') then 'cancelled' else status end,
      skip_reason = case when status in ('scheduled', 'sending', 'failed') then 'anonymised' else skip_reason end,
      updated_at = now()
  where email = v_email;

  delete from public.saved_designs where email = v_email or customer_id = p_customer_id;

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
$function$;
