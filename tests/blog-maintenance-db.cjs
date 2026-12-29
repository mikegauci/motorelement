const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { createDatabase } = require("./support/postgres.cjs");
const { STORAGE_SCHEMA } = require("./support/shopSchema.cjs");

test("blog retirement protects drafts, old versions, other buckets and concurrent saves", async (t) => {
  const db = createDatabase("blog_cleanup");
  t.after(() => db.drop());
  await db.setup(STORAGE_SCHEMA + "create table public.blog_jobs(id uuid);");
  db.migrate("20261226113323_blog_with_private_starter_drafts.sql");
  db.migrate("20261229091634_blog_maintenance.sql");
  const [used, unused, adopted, other] = Array.from({ length: 4 }, () => randomUUID() + ".webp");
  const retire = "select public.retire_unused_blog_files()";
  const age = "update private.blog_unused_files set unused_since = now() - interval '31 days'";
  await db.sql(`insert into storage.objects (bucket_id, name) values
    ('blog-studio','${used}'), ('blog-studio','${unused}'), ('blog-studio','${adopted}'),
    ('blog-studio','manual.webp'), ('artwork','${other}')`, "postgres");
  await db.sql(`insert into blog_posts(slug,content) values ('draft','{"figures":[{"versions":[{"file":"${used}"}]}]}')`);
  for (const role of ["anon", "authenticated"]) await assert.rejects(db.sql(retire, role), /42501/);
  assert.equal(await db.sql(retire), "");
  await db.sql(age, "postgres");
  await db.sql(`update blog_posts set content=content || '{"studio":"${adopted}"}' where slug='draft'`);
  assert.equal(await db.sql(retire), unused);
  assert.equal(await db.sql(retire), unused, "storage failure can retry");
  await assert.rejects(db.sql(`update blog_posts set content='{"image":"${unused}"}' where slug='draft'`), /23514/);
  await db.sql(`delete from storage.objects where name='${unused}'`, "postgres");
  assert.equal(await db.sql(retire), "");
});
