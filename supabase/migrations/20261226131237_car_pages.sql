create table public.car_pages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 2 and 80 and slug <> 'preview'),
  name text not null check (name ~ '\S' and char_length(name) <= 60),
  short_name text not null check (short_name ~ '\S' and char_length(short_name) <= 40),
  intro text not null default '' check (char_length(intro) <= 400),
  seo_title text not null default '' check (char_length(seo_title) <= 80),
  seo_description text not null default '' check (char_length(seo_description) <= 200),
  gift_copy text not null default '' check (char_length(gift_copy) <= 400),
  generations jsonb not null default '[]' check (jsonb_typeof(generations) = 'array'),
  images jsonb not null default '{}' check (jsonb_typeof(images) = 'object'),
  sort_order integer not null default 0,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint car_pages_ready_to_publish check (
    published_at is null or (
      intro ~ '\S' and seo_title ~ '\S' and seo_description ~ '\S' and gift_copy ~ '\S'
      and coalesce(images #>> '{before,src}', '') ~ '\S'
      and coalesce(images #>> '{before,alt}', '') ~ '\S'
      and coalesce(images #>> '{after,src}', '') ~ '\S'
      and coalesce(images #>> '{after,alt}', '') ~ '\S'
      and jsonb_array_length(generations) > 0
      and not jsonb_path_exists(generations, '$[*] ? (!(@.name.type() == "string" && @.name like_regex "[^ ]") || !(@.tip.type() == "string" && @.tip like_regex "[^ ]"))')
    )
  )
);

create index car_pages_order_idx on public.car_pages (sort_order, name);

alter table public.car_pages enable row level security;
revoke all on public.car_pages from public, anon, authenticated;
grant select on public.car_pages to anon, authenticated;
grant select, insert, update, delete on public.car_pages to service_role;

create policy read_published_cars on public.car_pages for select to anon, authenticated
  using (published_at is not null);

create function public.reorder_car_pages(p_ids uuid[]) returns void
language sql security invoker set search_path = '' as $$
  update public.car_pages c set sort_order = o.position
  from unnest(p_ids) with ordinality as o(id, position)
  where c.id = o.id;
$$;
revoke execute on function public.reorder_car_pages(uuid[]) from public, anon, authenticated;
grant execute on function public.reorder_car_pages(uuid[]) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('car-pages', 'car-pages', false, 20971520, array['image/jpeg', 'image/png', 'image/webp']);
