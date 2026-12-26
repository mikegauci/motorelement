-- Creator programme: applications, approved creators and their codes. Off for customers until staff turn it on.
create table public.creator_settings (
  id integer primary key default 1 check (id = 1),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by text
);
insert into public.creator_settings default values;

-- One row per application. test_mode rows come from Stripe test keys and never mix with live creators.
create table public.creators (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  email text not null check (email = lower(btrim(email))),
  country text not null check (country ~ '^[A-Z]{2}$'),
  instagram text check (instagram ~ '^[a-z0-9._]{1,30}$'),
  tiktok text check (tiktok ~ '^[a-z0-9._]{2,24}$'),
  paypal_email text not null check (paypal_email = lower(btrim(paypal_email))),
  code text not null check (code ~ '^[A-Z0-9]{4,15}$'),
  test_mode boolean not null,
  status text not null default 'applied' check (status in ('applied','approved','paused','rejected')),
  promotion_code_id text unique,
  terms_accepted_at timestamptz not null default now(),
  decided_by text,
  decided_at timestamptz,
  email_sent_at timestamptz,
  email_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint creators_handle check (instagram is not null or tiktok is not null),
  constraint creators_code_live check (status not in ('approved','paused') or promotion_code_id is not null)
);
-- A rejected person can apply again, and their code becomes free.
create unique index creators_open_email on public.creators(email, test_mode) where status <> 'rejected';
create unique index creators_open_code on public.creators(code, test_mode) where status <> 'rejected';
create index creators_latest on public.creators(created_at desc);

-- The creator whose code an order used or had saved. Commission is added later.
alter table public.orders add column creator_id uuid references public.creators(id) on delete set null;
create index orders_creator on public.orders(creator_id) where creator_id is not null;

alter table public.creator_settings enable row level security;
alter table public.creators enable row level security;
revoke all on public.creator_settings, public.creators from public, anon, authenticated, service_role;
grant select, update on public.creator_settings to service_role;
grant select, insert on public.creators to service_role;
grant update (status, promotion_code_id, decided_by, decided_at, email_sent_at, email_error, updated_at)
  on public.creators to service_role;
