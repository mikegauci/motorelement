-- More background colors for shared pictures, and changing the color of a link that already exists.
alter table public.shared_designs drop constraint shared_designs_theme_check;
alter table public.shared_designs add constraint shared_designs_theme_check
  check (theme in ('dark','light','white','red','blue'));
grant update (theme) on public.shared_designs to service_role;
