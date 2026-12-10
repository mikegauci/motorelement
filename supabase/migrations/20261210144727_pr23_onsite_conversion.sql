alter table public.site_content drop constraint site_content_key_check;

alter table public.site_content add constraint site_content_key_check check (key in (
  'hero',
  'how_it_works',
  'trust_strip',
  'cta_banner',
  'about',
  'announcement',
  'policy_shipping',
  'policy_returns',
  'policy_privacy',
  'policy_terms',
  'conversion'
));

create table public.first_order_signups (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email) and char_length(email) between 3 and 254),
  customer_id uuid references public.customers(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'ineligible')),
  promotion_code_id text,
  promotion_code text,
  expires_at timestamptz,
  resend_contact_id text,
  resend_email_id text,
  error text,
  attempts integer not null default 1,
  ip_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index first_order_signups_created_at_idx on public.first_order_signups (created_at desc);

alter table public.first_order_signups enable row level security;

create policy "first_order_signups_admin_all" on public.first_order_signups
  for all
  to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

revoke all on public.first_order_signups from anon;
