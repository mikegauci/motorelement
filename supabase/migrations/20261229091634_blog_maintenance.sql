alter table public.blog_jobs add column recovered boolean not null default false;
alter table public.blog_posts add column figures_pending smallint not null default 0
  check (figures_pending between 0 and 3);

-- Only retire generated filenames after 30 days unreferenced. Keep a tombstone
-- across Storage API retries so a late editor save cannot adopt a retired file.
create table private.blog_unused_files (
  name text primary key,
  unused_since timestamptz not null default now(),
  retired boolean not null default false
);
revoke all on private.blog_unused_files from public, anon, authenticated, service_role;

create function private.keep_blog_files() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select from private.blog_unused_files where retired and strpos(new.content::text, name) > 0) then
    raise exception 'Please upload the expired blog image again' using errcode = '23514';
  end if;
  delete from private.blog_unused_files where not retired and strpos(new.content::text, name) > 0;
  return new;
end $$;
create trigger keep_blog_files before insert or update of content on public.blog_posts
for each row execute function private.keep_blog_files();

create function public.retire_unused_blog_files()
returns setof text language plpgsql security definer set search_path = '' as $$
begin
  -- Serialize selection with saves, including drafts and historical image versions.
  lock table public.blog_posts in share row exclusive mode;
  insert into private.blog_unused_files (name)
    select o.name from storage.objects o
    where o.bucket_id = 'blog-studio'
      and o.name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.webp$'
      and not exists (select from private.blog_unused_files u where u.name = o.name)
      and not exists (select from public.blog_posts p where strpos(p.content::text, o.name) > 0)
    limit 500 on conflict do nothing;
  return query
    update private.blog_unused_files u set retired = true
    where u.name in (
      select f.name from private.blog_unused_files f
      join storage.objects o on o.bucket_id = 'blog-studio' and o.name = f.name
      where f.unused_since < now() - interval '30 days'
        and not exists (select from public.blog_posts p where strpos(p.content::text, f.name) > 0)
      order by f.unused_since, f.name limit 50
    ) returning u.name;
end $$;
revoke all on function public.retire_unused_blog_files() from public, anon, authenticated;
grant execute on function public.retire_unused_blog_files() to service_role;
