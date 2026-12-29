alter table public.blog_posts
  add column cost_ref uuid not null default gen_random_uuid() unique;

alter table public.generation_jobs
  add column provider text not null default 'fal'
    check (provider in ('fal', 'openai')),
  add column blog_ref uuid;

create index generation_jobs_blog_ref_idx
  on public.generation_jobs (blog_ref) where blog_ref is not null;

alter table public.generation_jobs
  drop constraint generation_jobs_kind_check,
  add constraint generation_jobs_kind_check check (kind in (
    'car', 'car_tweak', 'background_text', 'background_image',
    'background_tweak', 'car_tags',
    'blog_text', 'blog_plan', 'blog_image', 'blog_mockup'));

create table public.blog_jobs (
  id uuid primary key default gen_random_uuid(),
  topic text not null check (length(topic) between 3 and 500),
  cost_ref uuid not null default gen_random_uuid(),
  slug text references public.blog_posts (slug) on delete set null,
  step text not null default 'article' check (step in
    ('article', 'cover', 'figures', 'artwork', 'mockup', 'done')),
  status text not null default 'running'
    check (status in ('running', 'done', 'failed')),
  problem text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.blog_jobs enable row level security;
revoke all on public.blog_jobs from public, anon, authenticated;
grant select, insert, update, delete on public.blog_jobs to service_role;
