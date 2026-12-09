create table public.site_content (
  key text primary key check (key in (
    'hero', 'how_it_works', 'trust_strip', 'cta_banner', 'about', 'announcement',
    'policy_shipping', 'policy_returns', 'policy_privacy', 'policy_terms'
  )),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create table public.faq_groups (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{1,40}$'),
  title text not null check (char_length(title) between 1 and 80),
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.faq_items (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.faq_groups(id) on delete restrict,
  question text not null check (char_length(question) between 1 and 300),
  answer text not null check (char_length(answer) between 1 and 4000),
  position integer not null default 0,
  home_position integer,
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index faq_items_group_position_idx on public.faq_items (group_id, position);
create index faq_items_home_position_idx on public.faq_items (home_position) where home_position is not null;

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  author_name text not null check (char_length(author_name) between 1 and 80),
  rating smallint not null check (rating between 1 and 5),
  body text not null check (char_length(body) between 1 and 1000),
  date_label text not null default '' check (char_length(date_label) <= 40),
  verified boolean not null default false,
  published boolean not null default true,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index reviews_position_idx on public.reviews (position);

alter table public.site_content enable row level security;
alter table public.faq_groups enable row level security;
alter table public.faq_items enable row level security;
alter table public.reviews enable row level security;

create policy "site_content_public_read" on public.site_content
  for select to anon, authenticated
  using (true);

create policy "site_content_admin_all" on public.site_content
  for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "faq_groups_public_read" on public.faq_groups
  for select to anon, authenticated
  using (true);

create policy "faq_groups_admin_all" on public.faq_groups
  for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "faq_items_public_read" on public.faq_items
  for select to anon, authenticated
  using (published or (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "faq_items_admin_all" on public.faq_items
  for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "reviews_public_read" on public.reviews
  for select to anon, authenticated
  using (published or (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "reviews_admin_all" on public.reviews
  for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-content', 'site-content', true, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "site_content_bucket_admin_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'site-content'
    and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "site_content_bucket_admin_update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'site-content'
    and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "site_content_bucket_admin_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'site-content'
    and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );
