const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const load = require("jiti")(__filename, {
  alias: {
    "@/lib/shop/productSlugs": path.resolve(
      __dirname,
      "../lib/shop/productSlugs.ts",
    ),
    "@": path.resolve(__dirname, ".."),
  },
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

const version = (n, extra = {}) => ({
  ...cover(n),
  width: 1600,
  height: 1067,
  ...extra,
});
const figure = (n, section) => ({
  id: "00000000-0000-4000-8000-00000000000" + n,
  section,
  file: file(n),
  versions: [version(n)],
});
test("photo downloads cancel oversized declared and streamed bodies", async (t) => {
  const { downloadPhoto } = load("../lib/blog/commons");
  const url = "https://upload.wikimedia.org/photo.jpg";
  let cancelled = 0;
  let pulls = 0;
  const chunk = new Uint8Array(1_000_000);
  t.mock.method(globalThis, "fetch", async () =>
    new Response(new ReadableStream({
      pull(controller) {
        if (++pulls > 30) return controller.close();
        controller.enqueue(chunk);
      },
      cancel() { cancelled++; },
    }, { highWaterMark: 0 }), {
      headers: cancelled ? {} : { "Content-Length": "25000001" },
    }),
  );
  await assert.rejects(downloadPhoto(url), /too large/);
  assert.deepEqual([cancelled, pulls], [1, 0]);
  await assert.rejects(downloadPhoto(url), /too large/);
  assert.deepEqual([cancelled, pulls], [2, 26]);
});

const commonsPage = (meta = {}, info = {}) => ({
  title: "File:1991 Honda NSX (NA1) Coupe.jpg",
  index: 1,
  imageinfo: [
    {
      url: "https://upload.wikimedia.org/wikipedia/commons/e/eb/NSX.jpg",
      thumburl:
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/eb/NSX.jpg/960px-NSX.jpg",
      descriptionurl:
        "https://commons.wikimedia.org/wiki/File:1991_Honda_NSX_(NA1)_Coupe.jpg",
      width: 6016,
      height: 4016,
      mime: "image/jpeg",
      ...info,
      extmetadata: {
        License: { value: "cc-by-4.0" },
        LicenseShortName: { value: "CC BY 4.0" },
        LicenseUrl: { value: "http://creativecommons.org/licenses/by/4.0" },
        Artist: { value: '<a href="//x">Tom &amp; Ann</a>' },
        Restrictions: { value: "" },
        ...meta,
      },
    },
  ],
});

test("only freely licensed photos with a full credit are used", () => {
  const { readPhoto, searchTerms } = load("../lib/blog/commons");
  assert.equal(
    searchTerms('McLaren MP4/4 -insource:"x"'),
    'McLaren "MP4/4" insource x',
  );
  const good = readPhoto(commonsPage());
  assert.deepEqual(good.credit, {
    title: "1991 Honda NSX (NA1) Coupe",
    author: "Tom & Ann",
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:1991_Honda_NSX_(NA1)_Coupe.jpg",
  });
  assert.match(good.full, /\/1920px-NSX\.jpg$/);
  assert.match(
    readPhoto(commonsPage({}, { width: 1600, height: 1000 })).full,
    /^https:\/\/upload/,
  );
  for (const [meta, info] of [
    [{ License: { value: "cc-by-nc-4.0" } }],
    [{ License: { value: "cc-by-nd-4.0" } }],
    [{ License: { value: "gfdl" } }],
    [{ License: undefined }],
    [{ LicenseUrl: undefined }],
    [{ Artist: undefined }],
    [{ NonFree: { value: "true" } }],
    [{ Restrictions: { value: "personality" } }],
    [{}, { width: 800, height: 500 }],
    [{}, { width: 2000, height: 3000 }],
    [{}, { mime: "image/svg+xml" }],
    [{}, { url: "https://example.com/x.jpg" }],
  ])
    assert.equal(readPhoto(commonsPage(meta, info)), null);
});

test("article images sit in their section and stay visible when headings go", () => {
  const { placeFigures, sectionNames, figuresWanted, addVersion } =
    load("../lib/blog/model");
  const body = "Intro\n\n## One\n\nA\n\nB\n\n## Two\n\nC";
  assert.deepEqual(sectionNames(body), ["Introduction", "One", "Two"]);
  const at = (text, ...sections) =>
    [
      ...placeFigures(
        text,
        sections.map((s, i) => figure(i + 1, s)),
      ),
    ].map(([block, items]) => [block, items.length]);
  assert.deepEqual(at(body, 0, 1, 2), [
    [0, 1],
    [2, 1],
    [5, 1],
  ]);
  assert.deepEqual(at(body, 1, 1, 1), [
    [2, 1],
    [3, 2],
  ]);
  assert.deepEqual(at("## One\n\nA", 0), [[-1, 1]]);
  assert.deepEqual(at("Only text", 7), [[0, 1]]);
  assert.equal(figuresWanted("word ".repeat(599)), 2);
  assert.equal(figuresWanted("word ".repeat(600)), 3);
  let item = figure(1, 0);
  for (let i = 0; i < 9; i++) item = addVersion(item, version(2));
  article.parse({ ...seeded[0].content, figures: [item] });
  assert.throws(() =>
    article.parse({
      ...seeded[0].content,
      figures: [{ ...figure(1, 0), file: file(9) }],
    }),
  );
});

test("weekly article images run once per draft and leave removed images alone", async () => {
  const { fillFigures } = load("../lib/blog/weekly");
  const row = (n, content = {}, extra = {}) => ({
    slug: "post-" + n,
    weekly_slot: "2026-12-28/" + n,
    publish_at: null,
    updated_at: "x",
    content: { ...seeded[0].content, body: "Short text", ...content },
    ...extra,
  });
  const saved = [];
  const failed = await fillFigures(
    [
      row(1),
      row(2, { figures: [] }),
      row(3, {}, { publish_at: "2027-01-01T00:00:00Z" }),
      row(4, { body: "word ".repeat(700) }),
    ],
    new Date("2026-12-28T08:10:00Z"),
    {
      claim: async () => true,
      create: async (_, count) => [figure(1, 0), figure(2, 0)].slice(0, count),
      save: async (r, content) => saved.push([r.slug, content.figures.length]),
    },
  );
  assert.deepEqual(saved, [
    ["post-1", 2],
    ["post-4", 2],
  ]);
  assert.deepEqual(failed, ["2026-12-28/4"]);
});

test("a real photo is tried first and an AI image is drawn when none fits", async (t) => {
  const storage = load("../lib/supabase/storage");
  const { createFigures } = load("../lib/blog/figures");
  const sharp = require("sharp");
  const picture = await sharp({
    create: { width: 1920, height: 1280, channels: 3, background: "#844" },
  })
    .jpeg()
    .toBuffer();
  process.env.NEXT_PUBLIC_SUPABASE_URL ||= "https://db.example.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY ||= "test-key";
  assert.ok(storage.requireServiceClient);
  const plan = {
    images: [
      {
        section: 1,
        search: "Honda NSX NA1",
        widerSearch: "Honda NSX",
        prompt: "A red car",
        alt: "A red Honda NSX",
      },
    ],
  };
  const answer = (value) =>
    Response.json({
      output: [{ type: "message", content: [{ text: JSON.stringify(value) }] }],
    });
  let choice = 0;
  let calls = [];
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = String(input.url ?? input);
    calls.push(url);
    if (url.includes("commons.wikimedia.org/w/api.php"))
      return Response.json({ query: { pages: [commonsPage()] } });
    if (url.includes("wikimedia.org")) return new Response(picture);
    if (url.endsWith("/responses"))
      return answer(
        JSON.parse(init.body).input.includes?.("sections")
          ? plan
          : { choice, alt: "A red Honda NSX in a museum" },
      );
    if (url.endsWith("/images/generations"))
      return Response.json({
        data: [{ b64_json: picture.toString("base64") }],
      });
    if (url.includes("/storage/v1/object/blog-studio/"))
      return Response.json({ Key: "ok", Id: "1" });
    throw new Error("Unexpected request " + url);
  });
  const ask = (mode, usedSources = []) =>
    createFigures({
      story: { ...seeded[0].content, body: "Intro\n\n## One\n\nText" },
      count: 1,
      mode,
      usedSources,
      deadline: Date.now() + 280000,
    });

  const [real] = await ask("auto");
  assert.equal(real.section, 1);
  assert.equal(real.versions[0].credit.author, "Tom & Ann");
  assert.deepEqual(
    [real.versions[0].width, real.versions[0].height],
    [1600, 1067],
  );
  assert.ok(!calls.some((u) => u.includes("/images/")));

  choice = -1;
  const [drawn] = await ask("auto");
  assert.equal(drawn.versions[0].credit, undefined);
  await assert.rejects(ask("photo"), /no_photo/);

  choice = 0;
  await assert.rejects(
    ask("photo", [real.versions[0].credit.sourceUrl]),
    /no_photo/,
  );
  calls = [];
  await ask("ai");
  assert.ok(!calls.some((u) => u.includes("wikimedia")));
});

const design = (extra = {}) => ({
  product: "classic-tee",
  layout: "back-badge",
  color: "black",
  background: "racetrack",
  title: "Honda NSX",
  subtitle: "1991",
  font: "molot",
  ...extra,
});
const printed = (extra = {}) => ({
  source: cover(1),
  car: { name: "Honda NSX", make: "honda" },
  cutout: file(2),
  design: design(),
  artwork: cover(3),
  mockup: cover(4),
  ...extra,
});

test("the print section is optional and only its public pictures are served", () => {
  const { publicFiles, showcaseSources, article: schema } = load(
    "../lib/blog/model",
  );
  const old = seeded[0].content;
  assert.equal(schema.parse(old).showcase, undefined);
  schema.parse({ ...old, showcase: null });
  const full = schema.parse({ ...old, showcase: printed() });
  assert.deepEqual(publicFiles(full), [file(1), file(3), file(4)]);
  assert.throws(() =>
    schema.parse({
      ...old,
      showcase: printed({ design: design({ title: "<b>NSX</b>" }) }),
    }),
  );
  const credit = (license) => ({
    title: "NSX",
    author: "Ann",
    license,
    licenseUrl: null,
    sourceUrl: "https://commons.wikimedia.org/wiki/File:NSX.jpg",
  });
  const shared = figure(5, 0);
  shared.versions[0].credit = credit("CC BY-SA 4.0");
  const open = figure(6, 0);
  open.versions[0].credit = credit("CC BY 4.0");
  assert.deepEqual(
    showcaseSources({
      ...old,
      image: file(1),
      figures: [shared, open],
    }).map((s) => s.file),
    [file(1), open.file],
  );
});

test("weekly prints mix products, layouts and text", () => {
  const { slotTurn } = load("../lib/blog/weekly");
  const { designMix, firstDesign, showcaseAlts } = load("../lib/blog/showcase");
  const { usableDesign } = load("../lib/blog/artwork");
  assert.equal(slotTurn("2026-12-28/1"), 0);
  assert.equal(slotTurn("2027-01-04/2"), 5);
  const combos = new Set();
  const phrases = new Set();
  for (let turn = 0; turn < 60; turn++) {
    const mix = designMix(turn);
    if (turn % 5 < 2) combos.add((turn % 5) + mix.layout);
    phrases.add((turn % 5) + String(mix.phrase));
  }
  assert.equal(combos.size, 6);
  assert.equal(phrases.size, 10);
  const answer = {
    choice: 0,
    carName: "Honda NSX",
    make: "honda",
    year: "1991",
    background: "made-up",
    phrase: "Night run!",
    font: "made-up",
  };
  const named = firstDesign(answer, "classic-tee", 0);
  assert.deepEqual([named.title, named.subtitle], ["Honda NSX", "1991"]);
  assert.equal(named.background, "retrowave");
  assert.equal(firstDesign(answer, "classic-tee", 1).title, "Night run");
  assert.equal(usableDesign(design(), "mclaren").layout, "back-car");
  assert.equal(
    usableDesign(design({ product: "ceramic-mug", color: "navy" }), null).color,
    "black",
  );
  const alts = showcaseAlts(printed());
  assert.equal(
    alts.mockup,
    "Custom Honda NSX T-shirt in black with the car artwork on the back and a Honda badge on the chest",
  );
  assert.match(alts.artwork, /^Honda NSX illustration with a .+ background/);
});

test("weekly prints draw first, add the mockup next and respect removals", async () => {
  const { fillShowcases } = load("../lib/blog/weekly");
  const row = (n, content = {}, extra = {}) => ({
    slug: "post-" + n,
    weekly_slot: "2026-12-28/" + n,
    publish_at: null,
    updated_at: "x",
    content: { ...seeded[0].content, image: file(1), ...content },
    ...extra,
  });
  const steps = [];
  const failed = await fillShowcases(
    [
      row(1),
      row(2, { showcase: printed({ mockup: null }) }),
      row(3, { showcase: null }),
      row(4, { showcase: printed() }),
      row(5, { image: undefined }),
      row(6, {}, { publish_at: "2027-01-01T00:00:00Z" }),
    ],
    new Date("2026-12-28T08:20:00Z"),
    {
      claim: async (key) => steps.push(key),
      draw: async () => {
        throw new Error("busy");
      },
      finish: async (current) => ({ ...current, mockup: cover(4) }),
      save: async (r, content) =>
        steps.push(r.slug + ":" + content.showcase.mockup.file),
    },
  );
  assert.deepEqual(failed, ["2026-12-28/1"]);
  assert.deepEqual(steps, [
    "2026-12-28/1/artwork",
    "2026-12-28/2/mockup",
    "post-2:" + file(4),
  ]);
});

test("every product gets artwork and a flat mockup, and two-sided apparel gets two", async () => {
  const sharp = require("sharp");
  const { artworkPicture, composeArtwork, flatMockups } = load(
    "../lib/blog/artwork",
  );
  const { showcaseFonts, showcaseProducts } = load("../lib/blog/model");
  const cutout = await sharp({
    create: { width: 900, height: 500, channels: 4, background: "#c22" },
  })
    .png()
    .toBuffer();
  for (const [, name] of Object.values(showcaseFonts))
    assert.ok(
      fs.existsSync(path.resolve(__dirname, "../public/fonts", name)),
    );
  for (const [product, { colors }] of Object.entries(showcaseProducts)) {
    const chosen = design({ product, color: colors.at(-1) });
    const artwork = await composeArtwork(cutout, chosen);
    const flat = await flatMockups(artwork, cutout, {
      design: chosen,
      car: { name: "Honda NSX", make: "honda" },
    });
    assert.equal(flat.length, /tee|hoodie/.test(product) ? 2 : 1);
    const { width, height } = await sharp(
      await artworkPicture(artwork, chosen.color),
    ).metadata();
    assert.deepEqual([width, height], [1200, 1200]);
  }
});

test("a mockup request sends the flat pictures and saves the photo", async (t) => {
  const sharp = require("sharp");
  const { finishShowcase } = load("../lib/blog/showcase");
  process.env.NEXT_PUBLIC_SUPABASE_URL ||= "https://db.example.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY ||= "test-key";
  process.env.OPENAI_API_KEY ||= "test-key";
  const cutout = await sharp({
    create: { width: 900, height: 500, channels: 4, background: "#c22" },
  })
    .webp({ lossless: true })
    .toBuffer();
  let sent;
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = String(input.url ?? input);
    if (url.endsWith("/images/edits")) {
      sent = JSON.parse(init.body);
      return Response.json({ data: [{ b64_json: cutout.toString("base64") }] });
    }
    if (url.includes("/storage/v1/object/blog-studio"))
      return init?.method === "POST"
        ? Response.json({ Key: "ok", Id: "1" })
        : new Response(cutout);
    throw new Error("Unexpected request " + url);
  });
  const done = await finishShowcase({
    current: printed({ mockup: null }),
    note: "at sunset",
    deadline: Date.now() + 280000,
  });
  assert.equal(sent.images.length, 2);
  assert.equal(sent.store, false);
  assert.match(sent.prompt, /at sunset/);
  assert.ok(done.mockup.file);
  assert.notEqual(done.artwork.file, file(3));
  assert.equal(done.cutout, file(2));
});

test("AI costs follow the usage OpenAI reports", () => {
  const { textCost, imageCost } = load("../lib/blog/costs");
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + " vs " + b);
  near(
    textCost({
      usage: {
        input_tokens: 100000,
        input_tokens_details: { cached_tokens: 20000 },
        output_tokens: 10000,
      },
      output: [{ type: "web_search_call" }, { type: "message" }],
    }),
    0.08 + 0.001 + 0.05 + 0.01,
  );
  near(
    textCost({ usage: { input_tokens: 300000, output_tokens: 1000 } }),
    0.6 + 0.0075,
  );
  near(
    imageCost({
      usage: {
        input_tokens: 1100,
        input_tokens_details: { image_tokens: 1000, text_tokens: 100 },
        output_tokens: 5000,
      },
    }),
    0.008 + 0.0005 + 0.15,
  );
  assert.throws(() => imageCost({ data: [] }));
});

test("costs are split by use, provider, month and post", () => {
  const { summarizeCosts } = load("../lib/supabase/queries/aiCosts");
  const row = (kind, cost, extra = {}) => ({
    kind,
    provider: "fal",
    admin: true,
    est_cost_usd: cost,
    blog_ref: null,
    created_at: "2026-12-30T10:00:00Z",
    ...extra,
  });
  const { months, posts } = summarizeCosts([
    row("car", "0.0610", { blog_ref: "a" }),
    row("blog_image", 0.2, { provider: "openai", blog_ref: "a" }),
    row("blog_text", 0.1, { provider: "openai" }),
    row("car", 0.061),
    row("car", 0.061, { admin: false, created_at: "2026-11-30T10:00:00Z" }),
  ]);
  assert.deepEqual(months.map(([m]) => m), ["2026-12", "2026-11"]);
  const [, december] = months[0];
  assert.equal(december.blog.toFixed(3), "0.361");
  assert.equal(december.studio.toFixed(3), "0.061");
  assert.equal(december.openai.toFixed(3), "0.300");
  assert.equal(december.total.toFixed(3), "0.422");
  assert.equal(months[1][1].customers, 0.061);
  assert.equal(posts.a.total.toFixed(3), "0.261");
  assert.equal(posts.a.kinds[0].kind, "blog_image");
});

test("progress only moves forward and reaches 100 when the post is ready", () => {
  const { blogSteps, jobProgress, nextStep } = load("../lib/blog/progress");
  let last = -1;
  let step = "article";
  while (step !== "done") {
    for (const elapsed of [0, 30000, 120000, 600000]) {
      const { percent } = jobProgress({ step, status: "running", elapsed });
      assert.ok(percent >= last && percent < 100, step + " " + percent);
      last = percent;
    }
    assert.ok(last < blogSteps[step].end);
    step = nextStep(step);
  }
  assert.equal(
    jobProgress({ step: "done", status: "done", elapsed: 0 }).percent,
    100,
  );
});

test("a post job hands over each step once, stops on a problem and continues", async (t) => {
  const http = require("node:http");
  const tables = { blog_jobs: [], blog_posts: [], generation_jobs: [] };
  const server = http.createServer((request, response) => {
    let body = "";
    request.on("data", (c) => (body += c));
    request.on("end", () => {
      const url = new URL(request.url, "http://x");
      const name = url.pathname.split("/").pop();
      const matches = (row) =>
        [...url.searchParams].every(([key, value]) => {
          if (["select", "order", "limit", "offset", "columns"].includes(key))
            return true;
          if (value.startsWith("lt.")) return row[key] < value.slice(3);
          if (value === "is.null") return row[key] == null;
          return value.startsWith("eq.") && String(row[key]) === value.slice(3);
        });
      let rows = tables[name].filter(matches);
      if (request.method === "POST") {
        const row = {
          id: crypto.randomUUID(),
          cost_ref: crypto.randomUUID(),
          slug: null,
          step: "article",
          recovered: false,
          status: "running",
          problem: null,
          updated_at: new Date().toISOString(),
          ...JSON.parse(body),
        };
        tables[name].push(row);
        rows = [row];
      }
      if (request.method === "PATCH")
        rows.forEach((row) => Object.assign(row, JSON.parse(body)));
      if (request.method === "DELETE")
        tables[name] = tables[name].filter((row) => !rows.includes(row));
      const single = /pgrst\.object/.test(request.headers.accept ?? "");
      response.setHeader("Content-Type", "application/json");
      response.statusCode = single && rows.length !== 1 ? 406 : 200;
      response.end(
        JSON.stringify(
          single
            ? (rows[0] ?? { code: "PGRST116", details: "0 rows", message: "" })
            : rows,
        ),
      );
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const saved = { ...process.env };
  t.after(() => {
    server.close();
    process.env = saved;
  });
  process.env.NEXT_PUBLIC_SUPABASE_URL =
    "http://127.0.0.1:" + server.address().port;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test";
  process.env.CRON_SECRET = "secret";
  delete process.env.VERCEL_ENV;
  const real = globalThis.fetch;
  const handed = [];
  let online = true;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (String(url).startsWith("http://127.0.0.1")) return real(url, init);
    if (String(url).endsWith("/api/cron/blog-post")) {
      assert.equal(init.headers.Authorization, "Bearer secret");
      handed.push(JSON.parse(init.body));
      return new Response(null, { status: online ? 202 : 401 });
    }
    return Response.json({ error: {} }, { status: 429 });
  });
  const later = Date.now() + 200000;
  const jobs = load("../lib/blog/jobs");
  const origin = "https://preview.example";
  const job = () => tables.blog_jobs[0];

  await jobs.startJob("What made the AE86 famous?", origin);
  assert.equal(handed.length, 1);
  const first = await jobs.claimTurn(handed[0]);
  assert.equal(first.step, "article");
  assert.equal(await jobs.claimTurn(handed[0]), null);

  await jobs.runTurn(first, origin, later);
  assert.equal(job().status, "failed");
  assert.match(job().problem, /limit was reached/);
  assert.equal(tables.blog_posts.length, 0);

  tables.blog_posts.push({
    slug: "ae86",
    cost_ref: job().cost_ref,
    publish_at: null,
    updated_at: "2026-12-29T10:00:00.000Z",
    content: {
      ...seeded[0].content,
      image: file(1),
      options: [cover(1), cover(2)],
      figures: [],
      showcase: null,
    },
  });
  assert.equal(await jobs.resumeJob(job().id, origin), true);
  assert.equal(await jobs.resumeJob(job().id, origin), false);
  assert.equal(await jobs.dismissJob(job().id), false);
  const steps = [];
  while (job().status === "running") {
    const turn = await jobs.claimTurn(handed.at(-1));
    steps.push(turn.step);
    await jobs.runTurn(turn, origin, later);
  }
  assert.deepEqual(steps, ["article", "cover", "figures", "artwork", "mockup"]);
  assert.equal(job().status, "done");
  assert.equal(job().slug, "ae86");
  assert.equal(tables.blog_posts.length, 1);
  const post = tables.blog_posts[0];
  const covers = load("../lib/blog/cover");
  post.content.options = [];
  const original = post.content;
  const generate = t.mock.method(covers, "createCovers", async () => {
    post.content = { ...original, options: [cover(3)], image: file(3) };
    post.updated_at = new Date().toISOString();
    return [cover(1), cover(2)];
  });
  const rerun = async (step) => {
    Object.assign(job(), { step, status: "running", problem: null });
    await jobs.runTurn({ ...job() }, origin, later);
    assert.equal(job().status, "failed");
  };
  await rerun("cover");
  assert.match(job().problem, /draft changed/i);
  assert.equal(post.content.image, file(3));
  assert.deepEqual(post.content.options, [cover(3)]);

  post.content.options = [];
  generate.mock.mockImplementation(async () => [cover(1)]);
  await rerun("cover");
  assert.match(job().problem, /missing/);
  assert.deepEqual(post.content.options, [cover(1)]);
  delete post.content.figures;
  const figures = load("../lib/blog/figures");
  const create = t.mock.method(figures, "createFigures", async () => [figure(1, 0)]);
  await rerun("figures");
  assert.match(job().problem, /Saved 1 of/);
  assert.equal(post.content.figures.length, 1);
  assert.equal(post.figures_pending, 1);
  create.mock.mockImplementation(async ({ count }) => {
    assert.equal(count, 1);
    return [figure(2, 1)];
  });
  assert.equal(await jobs.resumeJob(job().id, origin), true);
  await jobs.runTurn(await jobs.claimTurn(handed.at(-1)), origin, later);
  assert.equal(post.figures_pending, 0);
  assert.deepEqual(post.content.figures, [figure(1, 0), figure(2, 1)]);
  assert.equal(job().step, "artwork");
  const stale = "2026-01-01T00:00:00.000Z";
  assert.equal(await jobs.recoverStalledJobs(origin), 0);
  job().updated_at = stale;
  const before = handed.length;
  await Promise.all([jobs.recoverStalledJobs(origin), jobs.recoverStalledJobs(origin)]);
  assert.equal(handed.length, before + 1);
  assert.equal(job().recovered, true);
  job().updated_at = stale;
  assert.equal(await jobs.recoverStalledJobs(origin), 0);
  job().status = "failed";
  assert.equal(await jobs.recoverStalledJobs(origin), 0);
  assert.equal(await jobs.dismissJob(job().id), true);

  online = false;
  await jobs.startJob("Another topic", origin);
  assert.equal(job().status, "failed");
  assert.match(job().problem, /could not start/);
});
