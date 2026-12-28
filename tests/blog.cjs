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

test("weekly automation saves independent drafts, retries only missing slots, then skips paid calls", async () => {
  const { fillWeek } = load("../lib/blog/weekly");
  const date = new Date("2026-12-28T08:00:00Z");
  const db = [];
  let calls = 0;
  const actions = {
    claim: async () => true,
    research: async (topic) => {
      const n = calls++;
      assert.match(topic, /2026-12-28/);
      if (n === 1) throw new Error("upstream timeout");
      return { ...seeded[0].content, title: "New article " + n };
    },
    save: async (row) => {
      assert.equal(row.publish_at, null);
      db.push({ ...row, title: row.content.title });
    },
  };
  assert.deepEqual(await fillWeek(db, date, actions), {
    created: 3,
    existing: 0,
    failed: ["2026-12-28/2"],
  });
  db[0].publish_at = "2026-12-28T14:00:00Z";
  const tuesday = new Date("2026-12-29T08:00:00Z");
  assert.deepEqual(await fillWeek(db, tuesday, actions), {
    created: 1,
    existing: 3,
    failed: [],
  });
  assert.deepEqual(await fillWeek(db, tuesday, actions), {
    created: 0,
    existing: 4,
    failed: [],
  });
  assert.equal(calls, 5);
  assert.equal(db[0].publish_at, "2026-12-28T14:00:00Z");
});
test("a busy weekly job never makes a paid request", async () => {
  const { fillWeek } = load("../lib/blog/weekly");
  let calls = 0;
  const result = await fillWeek([], new Date(), {
    claim: async () => false,
    research: async () => calls++,
    save: async () => calls++,
  });
  assert.equal(result.failed.length, 4);
  assert.equal(calls, 0);
});

const file = (n) => "00000000-0000-4000-8000-00000000000" + n + ".webp";
const cover = (n) => ({ file: file(n), alt: "Cover " + n });

test("posts from before AI images stay valid and stored files are checked", () => {
  const old = seeded[0].content;
  assert.equal(article.parse(old).image, undefined);
  article.parse({ ...old, image: file(1), options: [cover(1)] });
  assert.throws(() => article.parse({ ...old, image: "../x.webp" }));
});

test("new images are kept with the latest twelve and selected only when asked", () => {
  const { addCovers } = load("../lib/blog/model");
  const old = seeded[0].content;
  const chosen = addCovers(old, [cover(1), cover(2)], true);
  assert.equal(chosen.image, file(1));
  assert.equal(chosen.alt, "Cover 1");
  const more = addCovers(chosen, [cover(3)], false);
  assert.equal(more.image, file(1));
  assert.equal(more.options.length, 3);
  const full = addCovers(
    { ...old, options: Array.from({ length: 12 }, () => cover(1)) },
    [cover(4)],
    true,
  );
  assert.equal(full.options.length, 12);
  assert.equal(full.options.at(-1).file, file(4));
});

test("weekly images fill only this week's drafts and retry what is missing", async () => {
  const { fillCovers } = load("../lib/blog/weekly");
  const date = new Date("2026-12-28T08:00:00Z");
  const row = (n, extra = {}, content = {}) => ({
    slug: "post-" + n,
    weekly_slot: "2026-12-28/" + n,
    publish_at: null,
    updated_at: "x",
    content: { ...seeded[0].content, ...content },
    ...extra,
  });
  const rows = [
    row(1),
    row(2, {}, { options: [cover(1)], image: null }),
    row(3),
    row(4, { publish_at: "2027-01-01T00:00:00Z" }),
    row(5, { weekly_slot: "2026-12-21/1" }),
    row(6, { weekly_slot: null }),
    row(7, {}, { options: [cover(1), cover(2)] }),
    row(8, {}, { studio: file(1) }),
  ];
  const saved = {};
  const counts = [];
  const failed = await fillCovers(rows, date, {
    claim: async (slot) => slot !== "2026-12-28/3",
    create: async (_, count) => {
      counts.push(count);
      return [cover(3), cover(4)].slice(0, count);
    },
    save: async (r, content) => {
      saved[r.slug] = content;
    },
  });
  assert.deepEqual(failed, ["2026-12-28/3"]);
  assert.deepEqual(counts, [2, 1]);
  assert.deepEqual(Object.keys(saved), ["post-1", "post-2"]);
  assert.equal(saved["post-1"].image, file(3));
  assert.equal(saved["post-2"].image, null);
});

test("image requests use the top model, keep edits private and retry only when busy", async (t) => {
  const { renderScene, planScenes, IMAGE_MODEL } = load("../lib/blog/cover");
  const calls = [];
  let replies = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    const [status, body] = replies.shift();
    return Response.json(body, { status });
  });
  const image = [
    200,
    { data: [{ b64_json: Buffer.from("ok").toString("base64") }] },
  ];
  const deadline = Date.now() + 200000;
  const wait = async () => {};

  replies = [[429, { error: { code: "rate_limit_exceeded" } }], image];
  assert.equal(
    String(await renderScene("A car", undefined, deadline, wait)),
    "ok",
  );
  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /images\/generations$/);
  assert.equal(calls[0].body.model, IMAGE_MODEL);
  assert.equal(calls[0].body.quality, "high");

  replies = [image];
  await renderScene("Make it night", Buffer.from("old"), deadline, wait);
  assert.match(calls[2].url, /images\/edits$/);
  assert.equal(calls[2].body.store, false);
  assert.match(calls[2].body.images[0].image_url, /^data:image\/webp;base64,/);

  for (const code of ["moderation_blocked", "insufficient_quota"]) {
    const before = calls.length;
    replies = [
      [code === "insufficient_quota" ? 429 : 400, { error: { code } }],
    ];
    await assert.rejects(renderScene("A car", undefined, deadline, wait));
    assert.equal(calls.length, before + 1);
  }
  const before = calls.length;
  await assert.rejects(
    renderScene("A car", undefined, Date.now() + 1000, wait),
  );
  assert.equal(calls.length, before);

  replies = [
    [
      200,
      {
        output: [
          {
            type: "message",
            content: [
              { text: JSON.stringify({ scenes: [{ prompt: "p", alt: "a" }] }) },
            ],
          },
        ],
      },
    ],
  ];
  const scenes = await planScenes({
    story: { ...seeded[0].content, secret: "hidden" },
    count: 1,
    note: "at night",
    deadline,
  });
  assert.deepEqual(scenes, [{ prompt: "p", alt: "a" }]);
  const sent = JSON.parse(calls.at(-1).body.input);
  assert.equal(sent.editorRequest, "at night");
  assert.deepEqual(Object.keys(sent.article), [
    "title",
    "description",
    "category",
    "body",
  ]);
});

test("a retired model, refused key and spent limit are named to staff", () => {
  const { providerProblem } = load("../lib/blog/generate");
  assert.match(providerProblem("Image brief returned 404"), /model/);
  assert.match(providerProblem("Research provider returned 401"), /API key/);
  assert.match(providerProblem("Image model returned 429"), /credit/);
  assert.equal(providerProblem("Out of time"), null);
});
