-- Staff sessions stay open for 12 hours without activity.
create or replace function private.active_staff() returns boolean language sql stable security definer set search_path = '' as $$
  select (auth.jwt()->>'aal')='aal2' and exists(
    select 1 from public.staff_sessions s
      join auth.sessions a on s.id=a.id and s.user_id=a.user_id
      join auth.users u on u.id=s.user_id
    where s.user_id=auth.uid() and s.id::text=auth.jwt()->>'session_id'
      and u.raw_app_meta_data->>'role'='admin'
      and s.revoked_at is null and s.last_seen > now()-interval '12 hours'
  );
$$;

-- Actual costs per order, in US cents.
alter table public.orders
  add column payment_fee integer check (payment_fee >= 0),
  add column printify_cost integer check (printify_cost >= 0),
  add column printify_shipping integer check (printify_shipping >= 0),
  add column channel_revenue integer check (channel_revenue >= 0),
  add column channel_fees integer check (channel_fees >= 0),
  add column costs_synced_at timestamptz;

-- Replies sent to contact form messages.
create table public.contact_replies (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.contact_messages(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 5000),
  sent_by text not null,
  status text not null default 'sending' check (status in ('sending','sent','failed')),
  error text,
  created_at timestamptz not null default now()
);
create index contact_replies_message on public.contact_replies(message_id, created_at);

create table public.saved_replies (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 80),
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);

alter table public.contact_replies enable row level security;
alter table public.saved_replies enable row level security;
revoke all on public.contact_replies, public.saved_replies from public, anon, authenticated;
grant select, insert, update, delete on public.contact_replies, public.saved_replies to service_role;

-- Anonymising a customer also removes what was written back to them.
create function private.remove_redacted_replies() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.contact_replies where message_id = new.id;
  return new;
end $$;
revoke all on function private.remove_redacted_replies from public, anon, authenticated;
create trigger remove_redacted_replies after update of email on public.contact_messages
for each row when (new.email = 'redacted@invalid' and old.email is distinct from new.email)
execute function private.remove_redacted_replies();

insert into public.saved_replies(title, body) values
  ('Where is my order?', E'Hi {name},\n\nThanks for getting in touch. I''ve checked order {order} and '),
  ('Change my address or size', E'Hi {name},\n\nThanks for letting us know. I can still change order {order} before it goes to print. Please reply with '),
  ('Problem with my order', E'Hi {name},\n\nI''m sorry about the problem with order {order}. Please reply with a photo of it so we can put it right.');
