begin;

delete from supabase_migrations.schema_migrations
where version in (
  '20260409060440',
  '20260409060448',
  '20260409060456',
  '20260409060504',
  '20260409060513',
  '20260409060522',
  '20260409060530',
  '20260409090630',
  '20260409114920',
  '20260416184211'
);

insert into supabase_migrations.schema_migrations (version, name, statements)
values
  ('20260416184211', 'baseline', array[]::text[]),
  ('20261202120000', 'pr1_rls_and_order_model', array[]::text[]);

commit;
