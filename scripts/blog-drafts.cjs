// Run from the repository root. No argument lists the queue, a file validates
// a proposed batch, and --insert explicitly adds all four drafts atomically.
const { readFileSync } = require("node:fs");
const { loadEnvConfig } = require("@next/env");
const { createClient } = require("@supabase/supabase-js");
const { weekOf, weeklyDrafts } =
  require("jiti")(__filename)("../lib/blog/weekly");

async function main() {
  const [file, mode] = process.argv.slice(2);
  const now = new Date();
  const week = weekOf(now);
  const rows = file
    ? weeklyDrafts(JSON.parse(readFileSync(file, "utf8")), now)
    : null;
  if (rows && mode !== "--insert") {
    console.log(
      "Validated drafts",
      rows.map((r) => r.slug),
    );
    return;
  }
  loadEnvConfig(process.cwd());
  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const existing = await db
    .from("blog_posts")
    .select("slug, title:content->>title, weekly_slot")
    .order("updated_at", { ascending: false });
  if (existing.error) throw existing.error;
  const slots = existing.data.filter((p) =>
    p.weekly_slot?.startsWith(week + "/"),
  );
  if (!rows) {
    console.log(
      JSON.stringify(
        { week, filled: slots.length, posts: existing.data },
        null,
        2,
      ),
    );
    return;
  }
  if (slots.length)
    throw new Error("This week already has a batch. No changes made.");
  if (
    rows.some((r) =>
      existing.data.some(
        (p) =>
          p.slug === r.slug ||
          p.title.toLowerCase() === r.content.title.toLowerCase(),
      ),
    )
  )
    throw new Error("Existing story found. Choose another topic.");
  const { data, error } = await db
    .from("blog_posts")
    .insert(rows)
    .select("slug, publish_at, weekly_slot");
  if (error) throw error;
  if (data.length !== 4 || data.some((p) => p.publish_at !== null))
    throw new Error("Verify the batch in admin.");
  console.log("Saved drafts", data);
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
