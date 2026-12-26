const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const load = require("jiti")(__filename, {
  alias: { "@": path.resolve(__dirname, "..") },
});
const {
  article,
  slugSchema,
  productUrl,
  photos,
  publicationTime,
  status,
  modified,
} = load("../lib/blog/model");
const { readResearch } = load("../lib/blog/generate");
const migration = fs.readFileSync(
  path.resolve(
    __dirname,
    "../supabase/migrations/20261226113323_blog_with_private_starter_drafts.sql",
  ),
  "utf8",
);
const seeded = [
  ...migration.matchAll(/\('([^']+)', \$post\$(.*?)\$post\$/g),
].map(([, slug, json]) => ({ slug, content: JSON.parse(json) }));
test("starter stories have valid links, local images and safe unique slugs", () => {
  assert.equal(migration.match(/\$post\$, null\)/g)?.length, 4);
  assert.equal(new Set(seeded.map((s) => s.slug)).size, 4);
  for (const { slug, content } of seeded) {
    slugSchema.parse(slug);
    article.parse(content);
    assert.match(productUrl(content.product), /^\/product\/custom-car-/);
    assert.ok(
      fs.existsSync(
        path.resolve(__dirname, "../public" + photos[content.photo][0]),
      ),
    );
  }
});
test("schedule respects offsets, release boundary, cancellation and live updates", () => {
  const now = Date.parse("2027-01-02T10:00:00Z");
  const at = publicationTime(
    "schedule",
    "2027-01-02T12:00:00+01:00",
    null,
    now,
  );
  assert.equal(status(at, now), "Scheduled");
  assert.equal(status(at, now + 3600000), "Published");
  assert.equal(status(publicationTime("draft", "", at, now)), "Draft");
  assert.equal(publicationTime("publish", "", at, now + 4000000), at);
  assert.equal(
    publicationTime("publish", "", at, now),
    new Date(now).toISOString(),
  );
  assert.equal(
    +modified({ updated_at: new Date(now).toISOString(), publish_at: at }),
    Date.parse(at),
  );
  for (const time of ["", "invalid", at])
    assert.throws(() =>
      publicationTime("schedule", time, null, Date.parse(at)),
    );
});
test("research uses search results, ignores invented links and requires valid catalogue choices", () => {
  const fields = {
    ...seeded[0].content,
    sources: [{ url: "https://fake.example", title: "ignore" }],
  };
  const output = [
    {
      type: "web_search_call",
      action: {
        sources: [
          { url: "https://global.honda/en/" },
          { url: "javascript:alert(1)" },
        ],
      },
    },
    { type: "message", content: [{ text: JSON.stringify(fields) }] },
  ];
  const story = readResearch({ output });
  assert.deepEqual(story.sources, [
    { url: "https://global.honda/en/", title: "global.honda" },
  ]);
  assert.throws(() => readResearch({ output: output.slice(1) }));
  assert.throws(() => article.parse({ ...story, product: "not-listed" }));
  assert.throws(() => article.parse({ ...story, studio: "../other.webp" }));
  assert.throws(() =>
    article.parse({
      ...story,
      sources: [{ url: "javascript:alert(1)", title: "bad" }],
    }),
  );
});

test("partial copy can be saved but cannot pass publication validation", () => {
  const { workingDraft } = load("../lib/blog/model");
  const partial = { ...seeded[0].content, body: "", pitch: "" };
  workingDraft.parse(partial);
  assert.throws(() => article.parse(partial));
});

test("weekly import accepts four distinct articles and always writes drafts", () => {
  const { weekOf, weeklyDrafts } = load("../lib/blog/weekly");
  const date = new Date("2027-01-03T23:30:00Z");
  assert.equal(weekOf(date), "2027-01-04");
  assert.equal(weekOf(new Date("2027-06-06T22:30:00Z")), "2027-06-07");
  const input = seeded.map(({ slug, content }) => ({
    slug,
    publish_at: "2020-01-01",
    content: { ...content, sources: seeded[0].content.sources },
  }));
  const rows = weeklyDrafts(input, date);
  assert.deepEqual(
    rows.map((r) => r.weekly_slot),
    [1, 2, 3, 4].map((i) => "2027-01-04/" + i),
  );
  assert.ok(rows.every((r) => r.publish_at === null));
  assert.throws(() => weeklyDrafts(input.slice(1)));
  assert.throws(() => weeklyDrafts([input[0], ...input.slice(0, 3)]));
  assert.throws(() => weeklyDrafts(seeded));
});
