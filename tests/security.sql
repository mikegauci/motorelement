-- Disposable empty Postgres only. All fixtures and role changes roll back.
\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create schema storage;
create table auth.users(id uuid primary key, raw_app_meta_data jsonb);
create table auth.sessions(id uuid primary key, user_id uuid);
create function auth.jwt() returns jsonb language sql as $$select current_setting('request.jwt.claims')::jsonb$$;
create function auth.uid() returns uuid language sql as $$select (auth.jwt()->>'sub')::uuid$$;
grant usage on schema auth,storage to authenticated, service_role;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text,created_at timestamptz);
create table public.orders(id uuid primary key);
create table public.contact_messages(id uuid primary key, email text);
create table public.saved_designs(snapshot jsonb, expires_at timestamptz);
create table public.order_items(front_artwork_url text);
alter table public.order_items enable row level security;
create policy orders_admin_all on public.order_items for all to authenticated
 using ((select auth.jwt()->'app_metadata'->>'role')='admin')
 with check ((select auth.jwt()->'app_metadata'->>'role')='admin');
grant select on public.order_items to authenticated,service_role;
grant select on public.saved_designs, storage.objects to service_role;
\ir ../supabase/migrations/20261218120000_security.sql
\ir ../supabase/migrations/20261202125445_pr3_rate_limits.sql
\ir ../supabase/migrations/20261223180000_admin_improvements.sql
grant select,insert,update,delete on public.rate_limits to service_role;
insert into auth.users values ('11111111-1111-1111-1111-111111111111','{"role":"admin"}');
insert into auth.sessions values ('22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111');
insert into public.order_items values ('?path=prints%2F2026-01-01%2F33333333-3333-3333-3333-333333333333.png');
insert into storage.objects values
 ('private-artwork','prints/2026-01-01/33333333-3333-3333-3333-333333333333.png',now()-interval '50 days'),
 ('private-artwork','prints/2026-01-01/44444444-4444-4444-4444-444444444444.png',now()-interval '50 days'),
 ('private-artwork','prints/2026-01-01/55555555-5555-5555-5555-555555555555.png',now());
set local role service_role;
do $$begin
 assert (select count(*)=1 and min(path) like '%44444444%' from public.abandoned_artwork());
 assert (select allowed from public.rate_limit_hit('test',1,60));
 assert not (select allowed from public.rate_limit_hit('test',1,60));
 assert not public.open_staff_session('22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111',now()-interval '1 hour','test');
 assert public.open_staff_session('22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111',now(),'test');
 assert not public.open_staff_session('22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111',now(),'test');
end$$;
set local role authenticated;
set local request.jwt.claims='{"sub":"11111111-1111-1111-1111-111111111111","session_id":"22222222-2222-2222-2222-222222222222","aal":"aal1","app_metadata":{"role":"admin"}}';
do $$begin
 assert not exists(select from public.order_items);
 assert not has_table_privilege('authenticated','public.security_events','insert');
 assert not has_function_privilege('authenticated','public.open_staff_session(uuid,uuid,timestamptz,text)','execute');
end$$;
set local request.jwt.claims='{"sub":"11111111-1111-1111-1111-111111111111","session_id":"22222222-2222-2222-2222-222222222222","aal":"aal2","app_metadata":{"role":"admin"}}';
do $$begin assert exists(select from public.order_items); end$$;
reset role;
update public.staff_sessions set last_seen=now()-interval '12 hours 1 minute';
set local role authenticated;
do $$begin assert not exists(select from public.order_items); end$$;
reset role;
update public.staff_sessions set last_seen=now();
update auth.users set raw_app_meta_data='{}';
do $$begin assert exists(select from public.staff_sessions where revoked_at is not null); end$$;
set local role authenticated;
do $$begin assert not exists(select from public.order_items); end$$;
reset role;
insert into public.contact_messages values ('44444444-4444-4444-4444-444444444444','buyer@example.com');
insert into public.contact_replies(message_id,body,sent_by) values ('44444444-4444-4444-4444-444444444444','Hi','admin');
do $$ begin
  if has_table_privilege('authenticated','public.contact_replies','select') or has_table_privilege('anon','public.saved_replies','select')
    then raise exception 'replies are readable by customers'; end if;
end $$;
update public.contact_messages set email='redacted@invalid';
do $$ begin
  if exists(select 1 from public.contact_replies) then raise exception 'reply kept after anonymising'; end if;
end $$;
rollback;
