insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('car-library', 'car-library', false, 20971520, array['image/jpeg', 'image/png', 'image/webp']);

create table public.car_library_photos (
  id uuid primary key default gen_random_uuid(),
  storage_path text not null unique,
  original_filename text check (char_length(original_filename) <= 255),
  title text not null check (char_length(title) between 1 and 120),
  make text check (char_length(make) <= 60),
  model text check (char_length(model) <= 80),
  year text check (char_length(year) <= 20),
  color text check (char_length(color) <= 40),
  angle text check (angle in ('front', 'front_three_quarter', 'side', 'rear_three_quarter', 'rear', 'detail')),
  permission text not null default 'needs_permission'
    check (permission in ('needs_permission', 'approved', 'do_not_use')),
  has_watermark boolean not null default false,
  has_visible_plate boolean not null default false,
  notes text check (char_length(notes) <= 1000),
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  bytes bigint not null check (bytes > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index car_library_photos_created_at_idx on public.car_library_photos (created_at desc);

alter table public.car_library_photos enable row level security;
revoke all on public.car_library_photos from public, anon, authenticated;
grant select, insert, update, delete on public.car_library_photos to service_role;
