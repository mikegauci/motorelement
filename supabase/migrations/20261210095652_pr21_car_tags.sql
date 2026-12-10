alter table public.generated_car_images
  add column if not exists tags jsonb,
  add column if not exists tagged_at timestamptz;

alter table public.generation_jobs
  drop constraint if exists generation_jobs_kind_check;

alter table public.generation_jobs
  add constraint generation_jobs_kind_check
  check (kind = any (array['car', 'car_tweak', 'background_text', 'background_image', 'background_tweak', 'car_tags']));
