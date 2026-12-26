-- Gift date reminders. Sign-ups stay staff only and nothing is sent until staff turn them on.
create table public.gift_reminder_settings (
  id integer primary key default 1 check (id = 1),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by text
);
insert into public.gift_reminder_settings default values;

-- One row per email address. Stopping reminders deletes it, along with its dates and emails.
create table public.gift_reminder_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(btrim(email)) and length(email) between 3 and 254),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Yearly dates. Holidays have no month or day, because the app works out their date each year.
-- confirmed_at is null until the owner of the address confirms. It restarts when the date is changed,
-- so a reminder that was due before then is never sent.
create table public.gift_reminder_dates (
  id uuid primary key default gen_random_uuid(),
  subscriber_id uuid not null references public.gift_reminder_subscribers(id) on delete cascade,
  occasion text not null check (occasion in ('birthday','anniversary','other','fathers_day','mothers_day',
    'christmas','valentines_day','st_patricks_day','july_4th','black_friday')),
  month smallint,
  day smallint,
  label text check (length(label) between 1 and 40),
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint gift_reminder_dates_day check (case when occasion in ('birthday','anniversary','other')
    then month is not null and day is not null and month between 1 and 12
      and day between 1 and (array[31,29,31,30,31,30,31,31,30,31,30,31])[month]
    else month is null and day is null end),
  unique nulls not distinct (subscriber_id, occasion, month, day, label)
);
create index gift_reminder_dates_due on public.gift_reminder_dates(occasion, month, day) where confirmed_at is not null;

-- One row per reminder. The unique key stops a second email for the same date, year and timing.
create table public.gift_reminder_emails (
  id uuid primary key default gen_random_uuid(),
  date_id uuid not null references public.gift_reminder_dates(id) on delete cascade,
  occurs_on date not null,
  days_before smallint not null check (days_before in (21, 10)),
  status text not null default 'scheduled' check (status in ('scheduled','sending','sent','failed','cancelled')),
  attempts integer not null default 0,
  send_after timestamptz not null default now(),
  error text,
  resend_id text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (date_id, occurs_on, days_before)
);
create index gift_reminder_emails_due on public.gift_reminder_emails(send_after) where status in ('scheduled','sending');

alter table public.gift_reminder_settings enable row level security;
alter table public.gift_reminder_subscribers enable row level security;
alter table public.gift_reminder_dates enable row level security;
alter table public.gift_reminder_emails enable row level security;
revoke all on public.gift_reminder_settings, public.gift_reminder_subscribers, public.gift_reminder_dates,
  public.gift_reminder_emails from public, anon, authenticated, service_role;
grant select, update on public.gift_reminder_settings to service_role;
grant select, delete on public.gift_reminder_subscribers to service_role;
grant select on public.gift_reminder_dates to service_role;
grant select, insert, update on public.gift_reminder_emails to service_role;

-- A sign-up from the public form. Its dates wait for confirmation, even when the address already has
-- confirmed ones, because anyone can type any address. Asking again restarts the 7 days.
create function public.request_gift_reminders(p_email text, p_dates jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.gift_reminder_subscribers(email) values (lower(btrim(p_email)))
    on conflict (email) do update set updated_at = now() returning id into v_id;
  insert into public.gift_reminder_dates as d (subscriber_id, occasion, month, day, label)
    select distinct v_id, r.occasion, r.month, r.day, r.label
    from jsonb_to_recordset(p_dates) as r(occasion text, month smallint, day smallint, label text)
    on conflict (subscriber_id, occasion, month, day, label) do update set created_at = now()
      where d.confirmed_at is null;
  delete from public.gift_reminder_dates where subscriber_id = v_id and confirmed_at is null and id not in (
    select id from public.gift_reminder_dates where subscriber_id = v_id and confirmed_at is null
      order by created_at desc, id limit 20);
  return jsonb_build_object('id', v_id, 'pending', (select count(*) from public.gift_reminder_dates
    where subscriber_id = v_id and confirmed_at is null));
end $$;

-- Confirms every waiting date. Returns how many there were.
create function public.confirm_gift_reminders(p_subscriber_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  update public.gift_reminder_subscribers set updated_at = now() where id = p_subscriber_id;
  if not found then raise exception 'not_found'; end if;
  if (select count(*) from public.gift_reminder_dates where subscriber_id = p_subscriber_id) > 20 then
    raise exception 'too_many_dates';
  end if;
  update public.gift_reminder_dates set confirmed_at = now()
    where subscriber_id = p_subscriber_id and confirmed_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- Adds or changes a date from the signed link, which already proves who owns the address.
create function public.save_gift_reminder(p_subscriber_id uuid, p_id uuid, p_occasion text, p_month smallint,
  p_day smallint, p_label text)
returns void language plpgsql security definer set search_path = '' as $$
declare d public.gift_reminder_dates;
begin
  update public.gift_reminder_subscribers set updated_at = now() where id = p_subscriber_id;
  if not found then raise exception 'not_found'; end if;

  if p_id is null then
    if (select count(*) from public.gift_reminder_dates where subscriber_id = p_subscriber_id) >= 20 then
      raise exception 'too_many_dates';
    end if;
    insert into public.gift_reminder_dates as x (subscriber_id, occasion, month, day, label, confirmed_at)
      values (p_subscriber_id, p_occasion, p_month, p_day, p_label, now())
      on conflict (subscriber_id, occasion, month, day, label) do update
        set confirmed_at = coalesce(x.confirmed_at, now());
    return;
  end if;

  select * into d from public.gift_reminder_dates
    where id = p_id and subscriber_id = p_subscriber_id and confirmed_at is not null for update;
  if d.id is null then raise exception 'not_found'; end if;
  if (d.occasion, d.month, d.day) is distinct from (p_occasion, p_month, p_day) then
    delete from public.gift_reminder_emails where date_id = d.id and status in ('scheduled','failed');
    d.confirmed_at := now();
  end if;
  update public.gift_reminder_dates set occasion = p_occasion, month = p_month, day = p_day, label = p_label,
    confirmed_at = d.confirmed_at where id = d.id;
end $$;

-- Removes one date. The address is kept for a day, so another date can still be added from the same link.
create function public.remove_gift_reminder(p_subscriber_id uuid, p_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.gift_reminder_subscribers set updated_at = now() where id = p_subscriber_id;
  delete from public.gift_reminder_dates where id = p_id and subscriber_id = p_subscriber_id;
$$;

-- Deletes dates that nobody confirmed within 7 days, addresses with no dates left, and email records after a year.
create function public.clean_gift_reminders()
returns void language sql security definer set search_path = '' as $$
  delete from public.gift_reminder_dates where confirmed_at is null and created_at < now() - interval '7 days';
  delete from public.gift_reminder_subscribers s where updated_at < now() - interval '1 day'
    and not exists (select 1 from public.gift_reminder_dates d where d.subscriber_id = s.id);
  delete from public.gift_reminder_emails where occurs_on < current_date - 365;
$$;

-- Erases reminders when a customer is anonymised, however the same inbox was written.
create function private.erase_gift_reminders() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.gift_reminder_subscribers where private.email_key(email) = private.email_key(old.email);
  return null;
end $$;
create trigger erase_gift_reminders after update of anonymised_at on public.customers
  for each row when (old.anonymised_at is null and new.anonymised_at is not null)
  execute function private.erase_gift_reminders();

revoke all on function private.erase_gift_reminders from public, anon, authenticated;
revoke all on function public.request_gift_reminders, public.confirm_gift_reminders, public.save_gift_reminder,
  public.remove_gift_reminder, public.clean_gift_reminders from public, anon, authenticated;
grant execute on function public.request_gift_reminders, public.confirm_gift_reminders, public.save_gift_reminder,
  public.remove_gift_reminder, public.clean_gift_reminders to service_role;
