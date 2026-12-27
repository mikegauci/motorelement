const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const sharp = require("sharp");
const { createDatabase } = require("./support/postgres.cjs");
const { handleRest } = require("./support/postgrest.cjs");
require("./support/nextStubs.cjs");
const { session: staff } = require("./support/authStub.cjs");

const DATABASE_URL = "https://db.example";
Object.assign(process.env, {
  SITE_URL: "https://shop.example",
  NEXT_PUBLIC_SUPABASE_URL: DATABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-fixture",
  SUPABASE_SERVICE_ROLE_KEY: "service-fixture",
});
for (const name of ["SUPABASE_SECRET_KEY", "NEXT_PUBLIC_SITE_URL", "NEXT_PUBLIC_POSTHOG_KEY"]) delete process.env[name];

const stubs = path.resolve(__dirname, "support/nextStubs.cjs");
const load = require("jiti")(__filename, {
  alias: {
    "next/headers": stubs,
    "next/cache": stubs,
    "@/lib/auth/admin": path.resolve(__dirname, "support/authStub.cjs"),
    "@/lib/shop/productSlugs": path.resolve(__dirname, "../lib/shop/productSlugs.ts"),
    "@": path.resolve(__dirname, ".."),
  },
});
const { carSlugSchema, publishProblems, slugFromName, withArticle } = load("../lib/cars/model");
const { listAdminCars, publishedCar, publishedCars } = load("../lib/cars/queries");
const { orderCarProducts, otherCars, formatPrice } = load("../lib/cars/page");
const { prepareCarImage } = load("../lib/cars/storage");
const { isKnownPath } = load("../lib/seo/markdownNegotiation");
const actions = load("../app/(admin)/admin/cars/actions");
const publicImage = load("../app/(shop)/cars/[slug]/images/[file]/route");

const db = createDatabase("cars");
const { sql } = db;
const nativeFetch = globalThis.fetch;
const files = new Map();

const image = (alt = "A car", src = "/images/gallery/builds/supra-after.jpg") => ({ src, alt, width: 800, height: 600 });
const draft = (changes = {}) => ({
  slug: "toyota-supra",
  name: "Toyota Supra",
  short_name: "Supra",
  intro: "Intro",
  seo_title: "Title",
  seo_description: "Description",
  gift_copy: "Gift advice",
  generations: [{ name: "A80", tip: "Rear corner" }],
  images: { before: image("Before"), after: image("After"), products: {} },
  ...changes,
});
const anonRows = async (where = "true") => Number(await sql(`select count(*) from public.car_pages where ${where}`, "anon"));
const row = async (id) => JSON.parse(await sql(`select row_to_json(c) from public.car_pages c where id='${id}'`));
const uploaded = () => {
  const src = `${randomUUID()}.webp`;
  files.set(src, "image bytes");
  return src;
};

async function create(changes) {
  const result = await actions.createCarAction(draft(changes));
  assert.ok(result.ok, JSON.stringify(result));
  return result.data;
}

const save = (saved, changes, published) =>
  actions.saveCarAction({ ...draft(changes), id: saved.id, version: saved.updated_at, published });

async function storage(url, method, body) {
  const file = decodeURIComponent(url.pathname.split("/car-pages")[1] ?? "").replace(/^\//, "");
  if (method === "DELETE") {
    for (const name of JSON.parse(body).prefixes) files.delete(name);
    return Response.json([]);
  }
  if (files.has(file)) return new Response(files.get(file));
  return Response.json({ message: "Object not found" }, { status: 400 });
}

test.before(async () => {
  await db.setup(`create schema storage;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);`);
  db.migrate("20261226131237_car_pages.sql");
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : (input.url ?? input));
    assert.equal(url.origin, DATABASE_URL);
    const method = init.method ?? "GET";
    if (url.pathname.startsWith("/storage/v1/")) return storage(url, method, init.body);
    const headers = Object.fromEntries(new Headers(init.headers));
    const role = headers.apikey === "service-fixture" ? "service_role" : "anon";
    const result = await handleRest((query) => sql(query, role), {
      method,
      url: url.href,
      headers,
      body: init.body ? JSON.parse(init.body) : null,
    });
    return new Response(result.body === null || result.status === 204 ? null : JSON.stringify(result.body), {
      status: result.status,
      headers: { "content-type": "application/json", ...result.headers },
    });
  };
});

test.beforeEach(async () => {
  Object.assign(staff, { user: { id: randomUUID() }, staff: true });
  files.clear();
  await sql("delete from public.car_pages");
});

test.after(() => {
  globalThis.fetch = nativeFetch;
  db.drop();
});

test("drafts can't be read by the public until they are published, and disappear again when unpublished", async () => {
  const src = uploaded();
  const images = { ...draft().images, after: image("After", src) };
  const saved = await create({ images });
  const show = (slug, file) => publicImage.GET(new Request("https://shop.example"), { params: Promise.resolve({ slug, file }) });

  assert.equal(await anonRows(), 0);
  assert.equal(await publishedCar("toyota-supra"), null);
  assert.deepEqual(await publishedCars(), []);
  assert.equal((await show("toyota-supra", src)).status, 404);
  assert.equal((await listAdminCars()).data.length, 1);

  const published = await save(saved, { images }, true);
  assert.ok(published.ok, JSON.stringify(published));
  assert.equal(await anonRows(), 1);
  assert.equal((await publishedCar("toyota-supra")).name, "Toyota Supra");
  assert.equal((await show("toyota-supra", src)).status, 200);
  assert.equal((await show("toyota-supra", uploaded())).status, 404);

  assert.ok((await save(published.data, { images }, false)).ok);
  assert.equal(await anonRows(), 0);
  assert.equal(await publishedCar("toyota-supra"), null);
  assert.equal((await show("toyota-supra", src)).status, 404);
});

test("the public can't write cars or reorder them, and the image bucket is private", async () => {
  const saved = await create();
  for (const role of ["anon", "authenticated"]) {
    await assert.rejects(sql("insert into public.car_pages(slug,name,short_name) values('x-car','X','X')", role), /42501/);
    await assert.rejects(sql("update public.car_pages set published_at=now()", role), /42501/);
    await assert.rejects(sql("delete from public.car_pages", role), /42501/);
    await assert.rejects(sql(`select public.reorder_car_pages('{${saved.id}}')`, role), /42501/);
  }
  assert.equal(await sql("select public from storage.buckets where id='car-pages'", "postgres"), "f");
});

test("a car can't be published without its photos and words, in the app or in the database", async () => {
  const { before, after } = draft().images;
  const incomplete = {
    before: { images: { after, products: {} } },
    after: { images: { before, products: {} } },
    "before description": { images: { before: image(""), after, products: {} } },
    "after description": { images: { before, after: image(" "), products: {} } },
    intro: { intro: " " },
    "gift advice": { gift_copy: "" },
    "search title": { seo_title: "" },
    "search description": { seo_description: "" },
    generations: { generations: [] },
    "photo tip": { generations: [{ name: "A80", tip: "" }] },
    "generation name": { generations: [{ name: "A80", tip: "Tip" }, { name: "", tip: "Tip" }] },
  };
  for (const [missing, changes] of Object.entries(incomplete)) {
    const saved = await create(changes);
    const result = await save(saved, changes, true);
    assert.equal(result.ok, false, missing);
    assert.match(result.error, /isn't ready/, missing);
    await assert.rejects(
      sql(`update public.car_pages set published_at=now() where id='${saved.id}'`),
      /car_pages_ready_to_publish/,
      missing
    );
    await sql("delete from public.car_pages");
  }
  assert.deepEqual(publishProblems(draft()), []);
});

test("a published car stays complete, keeps its address and keeps its first published date", async () => {
  const published = await save(await create(), {}, true);
  const incomplete = await save(published.data, { intro: "" }, true);
  assert.match(incomplete.error, /Write the introduction/);
  const moved = await save(published.data, { slug: "supra" }, true);
  assert.match(moved.error, /Unpublish this car/);
  const edited = await save(published.data, { intro: "New intro" }, true);
  assert.ok(edited.ok, JSON.stringify(edited));
  assert.equal(edited.data.published_at, published.data.published_at);
  assert.equal((await publishedCar("toyota-supra")).intro, "New intro");
  assert.equal((await actions.deleteCarAction({ id: published.data.id })).ok, false);
  assert.equal(await anonRows(), 1);
});

test("an old tab can't overwrite newer changes", async () => {
  const saved = await create();
  assert.ok((await save(saved, { intro: "First" }, false)).ok);
  assert.match((await save(saved, { intro: "Second" }, false)).error, /changed in another tab/);
  assert.equal((await row(saved.id)).intro, "First");
});

test("only verified staff can use the car actions", async () => {
  const saved = await create();
  staff.staff = false;
  const attempts = {
    createCarAction: draft({ slug: "other-car" }),
    saveCarAction: { ...draft({ intro: "Changed" }), id: saved.id, version: saved.updated_at, published: true },
    deleteCarAction: { id: saved.id },
    reorderCarsAction: { ids: [saved.id] },
    createCarPageUploadAction: { extension: "jpg" },
    saveCarPageUploadAction: { uploadPath: `incoming/${randomUUID()}.jpg`, cutout: false },
    copyCarLibraryPhotoAction: { photoId: randomUUID() },
  };
  assert.deepEqual(Object.keys(attempts).sort(), Object.keys(actions).filter((name) => name.endsWith("Action")).sort());
  for (const [name, input] of Object.entries(attempts)) {
    assert.deepEqual(await actions[name](input), { ok: false, error: "You are not allowed to do that." }, name);
  }
  assert.equal(await sql("select count(*) from public.car_pages"), "1");
  assert.equal((await row(saved.id)).intro, "Intro");
});

test("page addresses are clean, unique and not reserved", async () => {
  for (const slug of ["toyota-supra", "bmw-3-series", "mr2"]) assert.ok(carSlugSchema.safeParse(slug).success, slug);
  for (const slug of ["", "a", "Toyota-Supra", "toyota--supra", "-supra", "supra-", "toyota/supra", "preview", "süpra", "a".repeat(81)]) {
    assert.equal(carSlugSchema.safeParse(slug).success, false, slug);
    await assert.rejects(sql(`insert into public.car_pages(slug,name,short_name) values('${slug}','X','X')`), /23514/, slug);
  }
  assert.equal(slugFromName("  Citroën DS / ID  "), "citroen-ds-id");
  assert.equal(slugFromName("Subaru WRX/STI"), "subaru-wrx-sti");
  await create();
  assert.match((await actions.createCarAction(draft())).error, /already uses this address/);
  assert.equal(isKnownPath("/cars"), true);
  assert.equal(isKnownPath("/cars/toyota-supra"), true);
});

test("images must come from the uploads or the site's own car folders", async () => {
  for (const src of ["https://evil.example/a.jpg", "/images/../secret.jpg", "/images/logo.png", "incoming/a.jpg", "javascript:alert(1)"]) {
    const result = await actions.createCarAction(draft({ images: { before: image("Before", src), products: {} } }));
    assert.equal(result.ok, false, src);
  }
});

test("replaced images and deleted drafts leave no files behind", async () => {
  const [first, second] = [uploaded(), uploaded()];
  const images = (src) => ({ before: image("Before", src), products: {} });
  const saved = await create({ images: images(first) });
  const replaced = await save(saved, { images: images(second) }, false);
  assert.deepEqual([...files.keys()], [second]);
  assert.ok((await actions.deleteCarAction({ id: replaced.data.id })).ok);
  assert.equal(files.size, 0);
});

test("cars keep the order staff choose, and new ones go last", async () => {
  const ids = [];
  for (const slug of ["car-one", "car-two", "car-three"]) ids.push((await create({ slug, name: slug })).id);
  const order = async () => (await listAdminCars()).data.map(({ slug }) => slug);
  assert.deepEqual(await order(), ["car-one", "car-two", "car-three"]);
  assert.ok((await actions.reorderCarsAction({ ids: [ids[2], ids[0], ids[1]] })).ok);
  assert.deepEqual(await order(), ["car-three", "car-one", "car-two"]);
});

test("uploads are checked, resized and stripped, and a cut-out needs a transparent background", async () => {
  const canvas = (options) => sharp({ create: { width: 3000, height: 1500, channels: 4, background: "#ff000000", ...options } });
  const photo = await canvas({ channels: 3, background: "#336699" }).withExif({ IFD0: { Copyright: "Someone" } }).jpeg().toBuffer();
  const { data, info } = await prepareCarImage(photo, false);
  assert.deepEqual([info.format, info.width, info.height], ["webp", 2400, 1200]);
  assert.equal((await sharp(data).metadata()).exif, undefined);

  await assert.rejects(prepareCarImage(photo, true), /transparent background/);
  await assert.rejects(prepareCarImage(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg' width='9' height='9'/>"), false), /JPG, PNG or WebP/);
  await assert.rejects(prepareCarImage(Buffer.from("not an image"), false), /JPG, PNG or WebP/);
  await assert.rejects(prepareCarImage(Buffer.alloc(20 * 1024 * 1024 + 1), false), /20 MB/);

  const artwork = await sharp({ create: { width: 400, height: 200, channels: 3, background: "#c00" } }).png().toBuffer();
  const cutout = await canvas().composite([{ input: artwork }]).png().toBuffer();
  assert.deepEqual([(await prepareCarImage(cutout, true)).info.width, (await prepareCarImage(cutout, true)).info.height], [400, 200]);
});

test("products, prices and other cars are laid out from real data", () => {
  const products = ["canvas", "mug", "t-shirt"].map((type) => ({ id: type, type }));
  const photo = (width, height) => ({ ...image(), width, height });
  const types = (result) => result.ordered.map(({ type }) => type);
  const plain = orderCarProducts(products, { mug: photo(600, 600) });
  assert.deepEqual([types(plain), plain.hasLead], [["t-shirt", "mug", "canvas"], false]);
  const wide = orderCarProducts(products, { canvas: photo(900, 600) });
  assert.deepEqual([types(wide), wide.hasLead], [["canvas", "t-shirt", "mug"], true]);
  assert.deepEqual([formatPrice(3500), formatPrice(3550)], ["$35", "$35.50"]);
  const cars = ["a", "b", "c"].map((id) => ({ id }));
  assert.deepEqual(otherCars(cars, { id: "b" }).map(({ id }) => id), ["c", "a"]);
  assert.deepEqual(otherCars(cars, { id: "draft" }).map(({ id }) => id), ["a", "b", "c"]);
});

test("headings use the right article", () => {
  const expected = { Supra: "a Supra", Mustang: "a Mustang", NSX: "an NSX", MR2: "an MR2", "Land Cruiser": "a Land Cruiser", "911": "a 911", WRX: "a WRX", "3 Series": "a 3 Series", Impreza: "an Impreza", "86": "an 86" };
  for (const [name, phrase] of Object.entries(expected)) assert.equal(withArticle(name), phrase);
});

test("the car library make filter includes makes beyond the first thousand photos", async () => {
  const { listCarMakes } = load("../lib/supabase/queries/carLibrary");
  await sql(`
    create table public.car_library_photos(id integer primary key, make text);
    insert into public.car_library_photos select i,'Ford' from generate_series(1,1001) i;
    insert into public.car_library_photos values(1002,'Toyota'),(1003,null);
  `, "postgres");
  assert.deepEqual(await listCarMakes(), ["Ford", "Toyota"]);
});
