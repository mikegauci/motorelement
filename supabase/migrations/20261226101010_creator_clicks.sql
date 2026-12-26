-- Clicks on creator links: one number per creator and day (UTC). Nothing about the visitor is stored.
create table public.creator_clicks (
  creator_id uuid not null references public.creators(id) on delete cascade,
  day date not null,
  clicks integer not null check (clicks > 0),
  primary key (creator_id, day)
);

-- The day counting began, shown to creators. Earlier clicks were never recorded.
alter table public.creator_settings add column clicks_since date not null default (now() at time zone 'utc')::date;

alter table public.creator_clicks enable row level security;
revoke all on public.creator_clicks from public, anon, authenticated, service_role;
grant select on public.creator_clicks to service_role;

-- Only active creators' links count.
create function public.record_creator_click(p_creator_id uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.creator_clicks as c (creator_id, day, clicks)
    select id, (now() at time zone 'utc')::date, 1 from public.creators where id = p_creator_id and status = 'approved'
  on conflict (creator_id, day) do update set clicks = c.clicks + 1;
$$;

create function public.creator_click_totals(p_creator_id uuid)
returns table (recent integer, total integer) language sql stable security definer set search_path = '' as $$
  select coalesce(sum(clicks) filter (where day > (now() at time zone 'utc')::date - 30), 0)::integer,
    coalesce(sum(clicks), 0)::integer
  from public.creator_clicks where creator_id = p_creator_id;
$$;

-- Erasing a creator also removes their click counts.
create function private.delete_erased_creator_clicks() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.creator_clicks where creator_id = new.id;
  return null;
end $$;
create trigger delete_erased_creator_clicks after update of status on public.creators
  for each row when (new.status = 'erased') execute function private.delete_erased_creator_clicks();

revoke all on function private.delete_erased_creator_clicks from public, anon, authenticated;
revoke all on function public.record_creator_click, public.creator_click_totals from public, anon, authenticated;
grant execute on function public.record_creator_click, public.creator_click_totals to service_role;
