create table public.rate_limits (
  key text primary key,
  count integer not null default 0,
  window_start timestamptz not null default now(),
  expires_at timestamptz not null
);

create index rate_limits_expires_at_idx on public.rate_limits (expires_at);

alter table public.rate_limits enable row level security;

create policy rate_limits_admin_all on public.rate_limits
  for all
  to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

revoke all on public.rate_limits from anon;

create or replace function public.rate_limit_hit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
returns table (allowed boolean, hits integer, retry_after_seconds integer)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_count integer;
  v_expires timestamptz;
begin
  insert into public.rate_limits as r (key, count, window_start, expires_at)
  values (p_key, 1, v_now, v_now + make_interval(secs => p_window_seconds))
  on conflict (key) do update
    set count = case when r.expires_at <= v_now then 1 else r.count + 1 end,
        window_start = case when r.expires_at <= v_now then v_now else r.window_start end,
        expires_at = case
          when r.expires_at <= v_now then v_now + make_interval(secs => p_window_seconds)
          else r.expires_at
        end
  returning r.count, r.expires_at into v_count, v_expires;

  if random() < 0.01 then
    delete from public.rate_limits where expires_at < v_now - interval '1 day';
  end if;

  return query select
    v_count <= p_limit,
    v_count,
    greatest(1, ceil(extract(epoch from (v_expires - v_now))))::integer;
end;
$$;

revoke execute on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;
