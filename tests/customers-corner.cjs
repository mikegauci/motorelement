const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const sharp = require("sharp");
const { createDatabase } = require("./support/postgres.cjs");
const { handleRest } = require("./support/postgrest.cjs");
const { SHOP_SCHEMA, STORAGE_SCHEMA } = require("./support/shopSchema.cjs");
require("./support/nextStubs.cjs");
const { session: staff } = require("./support/authStub.cjs");

const DATABASE_URL = "https://db.example";
const ORIGIN = "https://shop.example";
Object.assign(process.env, {
  SITE_URL: ORIGIN,
  NEXT_PUBLIC_SUPABASE_URL: DATABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-fixture",
  SUPABASE_SERVICE_ROLE_KEY: "service-fixture",
});
for (const name of ["SUPABASE_SECRET_KEY", "NEXT_PUBLIC_SITE_URL", "NEXT_PUBLIC_POSTHOG_KEY", "VERCEL_ENV", "VERCEL", "ARTWORK_SIGNING_KEY"]) delete process.env[name];

const stubs = path.resolve(__dirname, "support/nextStubs.cjs");
const load = require("jiti")(__filename, {
  alias: {
    "next/server": path.resolve(__dirname, "support/nextServerStub.cjs"),
    "next/headers": stubs,
    "next/cache": stubs,
    "@/lib/auth/admin": path.resolve(__dirname, "support/authStub.cjs"),
    "@/lib/shop/productSlugs": path.resolve(__dirname, "../lib/shop/productSlugs.ts"),
    "@": path.resolve(__dirname, ".."),
  },
});
const listings = load("../lib/customersCorner/listings");
const actions = load("../app/(admin)/admin/customers-corner/listings/actions");
const previews = load("../app/(shop)/customers-corner/images/[slug]/[file]/route");
const { cornerAccess, cornerPromoted } = load("../lib/customersCorner/settings");
const { cornerProducts } = load("../lib/customersCorner/products");
const { listedPriceCents } = load("../lib/customersCorner/price");
const { placeArtwork } = load("../lib/customersCorner/placement");
const { sweepListingPreviews } = load("../lib/customersCorner/artwork");
const { listingDetailsSchema } = load("../lib/customersCorner/details");
const { carName } = load("../lib/customersCorner/brands");
const paths = load("../lib/customersCorner/path");
const sitemap = load("../app/sitemap").default;
const { isKnownPath } = load("../lib/seo/markdownNegotiation");

const db = createDatabase("customers_corner");
const { sql } = db;
const nativeFetch = globalThis.fetch;
const files = new Map();
const PRODUCTS = { "t-shirt": randomUUID(), hoodie: randomUUID(), poster: randomUUID(), canvas: randomUUID(), mug: randomUUID() };
const PRIVATE_COLUMNS = ["order_item_id", "customer_id", "artwork", "google_shopping", "listed_by", "owner_agreed_at", "taken_down_reason"];
const RED = { r: 220, g: 30, b: 30, alpha: 1 };
const GREEN = { r: 30, g: 200, b: 60, alpha: 1 };
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };
const TEE_FILE = { width: 790, height: 984 };
const DETAILS = { brand: "toyota", model: "Supra MK4", year: 1994, first_name: "Sam", instagram: "sams.supra", product_types: ["apparel", "poster", "canvas"] };

let clock = 0;

async function printFile(color, { width, height } = TEE_FILE, box = { left: 0.2, top: 0.25, width: 0.6, height: 0.3 }) {
  const art = await sharp({
    create: { width: Math.round(width * box.width), height: Math.round(height * box.height), channels: 4, background: color },
  }).png().toBuffer();
  const file = await sharp({ create: { width, height, channels: 4, background: CLEAR } })
    .composite([{ input: art, left: Math.round(width * box.left), top: Math.round(height * box.top) }])
    .png()
    .toBuffer();
  const name = `prints/2026-12-27/${randomUUID()}.png`;
  files.set(`artwork/${name}`, file);
  return `${DATABASE_URL}/storage/v1/object/public/artwork/${name}`;
}

const literal = (value) => (value === null ? "null" : `'${String(value).replaceAll("'", "''")}'`);
const insert = (table, fields) =>
  sql(`insert into public.${table}(${Object.keys(fields)}) values(${Object.values(fields).map(literal)}) returning id`, "postgres");

async function paidItem({ order = {}, item = {}, type = "t-shirt", customization = {}, front, back } = {}) {
  clock += 1;
  const customer = await insert("customers", { email: `owner${clock}@example.com`, name: "Sam Secret" });
  const orderId = await insert("orders", {
    total: 4600, status: "paid", paid_at: new Date().toISOString(), customer_id: customer, customer_email: `owner${clock}@example.com`,
    shipping_address: JSON.stringify({ name: "Sam Secret", line1: "1 Hidden Road" }), ...order,
  });
  const itemId = await insert("order_items", {
    order_id: orderId, product_id: PRODUCTS[type], quantity: 1, size: "L", color: "Navy", price: 3800, addons_total: 0, illustration_mode: "ai",
    front_artwork_url: front === undefined ? await printFile(RED) : front, back_artwork_url: back ?? null,
    customization: JSON.stringify(customization), ...item,
  });
  return { customer, orderId, itemId };
}

async function listed(options, details = {}) {
  const owner = await paidItem(options);
  const listing = await listings.createListing(owner.itemId, { ...DETAILS, ...details }, { listedBy: "staff" });
  return { ...owner, ...listing };
}

const row = async (id) => JSON.parse((await sql(`select row_to_json(l) from public.customers_corner_listings l where id='${id}'`)) || "null");
const stored = () => [...files.keys()].filter((name) => name.startsWith("customers-corner/"));
const switchShop = (enabled) => sql(`update public.customers_corner_settings set enabled=${enabled}`, "postgres");
const preview = (slug, file, query = "") =>
  previews.GET(new Request(`${ORIGIN}/customers-corner/images/${slug}/${file}${query}`), { params: Promise.resolve({ slug, file }) });
const signIn = () => Object.assign(staff, { user: { id: randomUUID(), email: "staff@example.com" }, staff: true });

async function painted(response, matches) {
  const { data, info } = await sharp(Buffer.from(await response.arrayBuffer())).raw().toBuffer({ resolveWithObject: true });
  const box = { left: 1, top: 1, right: 0, bottom: 0, pixels: 0 };
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * info.channels;
      if (!matches(data[i], data[i + 1], data[i + 2])) continue;
      box.pixels += 1;
      box.left = Math.min(box.left, x / info.width);
      box.right = Math.max(box.right, (x + 1) / info.width);
      box.top = Math.min(box.top, y / info.height);
      box.bottom = Math.max(box.bottom, (y + 1) / info.height);
    }
  }
  return box;
}
const isRed = (r, g, b) => r > 170 && g < 90 && b < 90;
const isGreen = (r, g, b) => g > 150 && r < 110 && b < 120;
const near = (actual, expected, tolerance = 0.01) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not near ${expected}`);

async function storage(url, method, init) {
  const [, bucket, name] = /\/object\/(?:public\/)?([^/]+)\/?(.*)$/.exec(decodeURIComponent(url.pathname));
  if (method === "DELETE") {
    for (const file of JSON.parse(init.body).prefixes) {
      files.delete(`${bucket}/${file}`);
      await sql(`delete from storage.objects where name='${file}'`, "postgres");
    }
    return Response.json([]);
  }
  if (method === "POST") {
    files.set(`${bucket}/${name}`, Buffer.from(await new Response(init.body).arrayBuffer()));
    await sql(`insert into storage.objects(bucket_id,name) values('${bucket}','${name}')`, "postgres");
    return Response.json({ Id: randomUUID(), Key: name });
  }
  const file = files.get(`${bucket}/${name}`);
  return file ? new Response(file) : Response.json({ message: "Object not found" }, { status: 400 });
}

test.before(async () => {
  const variants = [
    ...["t-shirt", "hoodie"].flatMap((type) => ["Black", "White", "Navy"].flatMap((color) => ["M", "L", "2XL"].map((size) => [type, size, color, type === "hoodie" ? 4500 : size === "2XL" ? 4100 : 3800]))),
    ...["12×18", "18×12"].flatMap((size) => ["Black", "White"].map((color) => ["poster", size, color, 2800])),
    ...["12×16", "16×12"].map((size) => ["canvas", size, "Black", 4000]),
  ];
  await db.setup(`${SHOP_SCHEMA}${STORAGE_SCHEMA}
    create table public.blog_posts(slug text, publish_at timestamptz);
    create table public.site_content(key text, updated_at timestamptz);
    create table public.customers_corner_builds(reviewed_at timestamptz);
    alter table public.products add column updated_at timestamptz default now();
    create table public.generated_car_images(id uuid primary key default gen_random_uuid(), tags jsonb);
    ${Object.entries(PRODUCTS).map(([type, id]) => `insert into public.products(id,slug,name,type) values('${id}','${type}','${type}','${type}');`).join("")}
    ${variants.map(([type, size, color, price]) => `insert into public.product_variants(product_id,size,color,color_hex,price,title) values('${PRODUCTS[type]}','${size}','${color}','#000000',${price},'x');`).join("")}`);
  db.migrate("20261227190000_customers_corner_listings.sql");
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : (input.url ?? input));
    assert.equal(url.origin, DATABASE_URL);
    const method = init.method ?? "GET";
    if (url.pathname.startsWith("/storage/v1/")) return storage(url, method, init);
    const headers = Object.fromEntries(new Headers(init.headers));
    const role = headers.apikey === "anon-fixture" ? "anon" : "service_role";
    const result = await handleRest((query) => sql(query, role), { method, url: url.href, headers, body: init.body ? JSON.parse(init.body) : null });
    return new Response(result.body === null || result.status === 204 ? null : JSON.stringify(result.body), {
      status: result.status,
      headers: { "content-type": "application/json", ...result.headers },
    });
  };
});

test.beforeEach(async () => {
  Object.assign(staff, { user: null, staff: false });
  delete process.env.VERCEL_ENV;
  files.clear();
  await sql(`truncate public.customers_corner_listings, public.order_items, public.orders, public.customers, storage.objects cascade;
    update public.customers_corner_settings set enabled=false`, "postgres");
});

test.after(() => {
  globalThis.fetch = nativeFetch;
  db.drop();
});

test("the shop is off by default, staff see it, and previews are always staff only", async () => {
  assert.equal(await cornerAccess(), "closed");
  assert.equal(await cornerPromoted(), false);
  signIn();
  assert.equal(await cornerAccess(), "staff");
  await switchShop(true);
  Object.assign(staff, { user: null, staff: false });
  assert.equal(await cornerAccess(), "open");
  assert.equal(await cornerPromoted(), true);
  process.env.VERCEL_ENV = "preview";
  assert.equal(await cornerAccess(), "closed");
  assert.equal(await cornerPromoted(), false);
});

test("the public can only read live listings and safe columns, and only while the shop is on", async () => {
  const live = await listed();
  const down = await listed();
  await listings.takeDownListing(down.id, "staff");
  const visible = () => sql("select id from public.customers_corner_listings", "anon");
  assert.equal(await visible(), "");
  assert.equal(await sql("select count(*) from public.customers_corner_brands()", "anon"), "0");
  await switchShop(true);
  for (const role of ["anon", "authenticated"]) {
    assert.equal(await sql("select id from public.customers_corner_listings", role), live.id);
    for (const column of PRIVATE_COLUMNS) {
      await assert.rejects(sql(`select ${column} from public.customers_corner_listings`, role), /42501/, column);
    }
    await assert.rejects(sql("select * from public.customers_corner_listings", role), /42501/);
    await assert.rejects(sql("update public.customers_corner_listings set model='x'", role), /42501/);
    await assert.rejects(sql("delete from public.customers_corner_listings", role), /42501/);
    await assert.rejects(sql("update public.customers_corner_settings set enabled=false", role), /42501/);
    await assert.rejects(sql("select updated_by from public.customers_corner_settings", role), /42501/);
    await assert.rejects(sql("select public.orphaned_corner_previews()", role), /42501/);
  }
  const listing = await listings.cornerListing("open", live.slug);
  const text = JSON.stringify(listing);
  for (const secret of [live.orderId, live.itemId, live.customer, "Secret", "example.com", "prints/", ".webp"]) assert.ok(!text.includes(secret), secret);
  assert.equal(await listings.cornerListing("open", down.slug), null);
  assert.equal(await listings.cornerListing("staff", down.slug), null);
});

test("listings are browsed by brand, newest first", async () => {
  const supra = await listed();
  const civic = await listed({}, { brand: "honda", model: "Civic EK9", year: null });
  await switchShop(true);
  assert.deepEqual((await listings.cornerListings("open")).listings.map(({ id }) => id), [civic.id, supra.id]);
  const honda = await listings.cornerListings("open", { brand: "honda" });
  assert.deepEqual([honda.total, honda.listings[0].id], [1, civic.id]);
  assert.deepEqual(await listings.cornerBrands("open"), [{ brand: "honda", listings: 1 }, { brand: "toyota", listings: 1 }]);
  assert.equal((await listings.sitemapListings()).length, 2);
  assert.match(supra.slug, /^1994-toyota-supra-mk4-[a-z0-9]{5}$/);
  assert.match(civic.slug, /^honda-civic-ek9-[a-z0-9]{5}$/);
  assert.equal(carName({ brand: "other", model: "DeLorean DMC-12", year: 1981 }), "1981 DeLorean DMC-12");
  assert.ok(isKnownPath(`/customers-corner/toyota/${supra.slug}`));
});

test("the sitemap lists designs and brands only while the shop is on", async () => {
  const { slug } = await listed();
  const down = await listed({}, { brand: "honda" });
  await listings.takeDownListing(down.id, "staff");
  const found = async () => (await sitemap()).map(({ url }) => url).filter((url) => url.includes("/customers-corner"));
  assert.deepEqual(await found(), [`${ORIGIN}/customers-corner`]);
  await switchShop(true);
  assert.deepEqual(await found(), [`${ORIGIN}/customers-corner`, `${ORIGIN}/customers-corner/toyota`, `${ORIGIN}/customers-corner/toyota/${slug}`]);
});

test("only finished designs from paid orders can be listed, once each", async () => {
  const refused = [
    { order: { status: "pending", paid_at: null } },
    { order: { status: "cancelled" } },
    { order: { status: "refunded" } },
    { order: { offer_parent_id: randomUUID() } },
    { customization: { lineKind: "brand" } },
    { customization: { lineKind: "bundle" } },
    { item: { illustration_mode: "designer" } },
    { front: null },
  ];
  for (const options of refused) {
    const { itemId } = await paidItem(options);
    await assert.rejects(listings.createListing(itemId, DETAILS, { listedBy: "staff" }), listings.ListingError, JSON.stringify(options));
  }
  await assert.rejects(listings.createListing(randomUUID(), DETAILS, { listedBy: "staff" }), listings.ListingError);
  assert.deepEqual(stored(), []);

  const allowed = [
    { item: { illustration_mode: "designer", artwork_approved_at: new Date().toISOString() } },
    { type: "mug" },
    { order: { channel: "etsy" } },
    { customization: { dropBackgroundUrl: "/x.png" } },
  ];
  for (const options of allowed) assert.ok((await listed(options)).slug);
  const { itemId } = await listed();
  await assert.rejects(listings.createListing(itemId, DETAILS, { listedBy: "staff" }), /already listed/);
});

test("the database refuses a live listing without a paid order, whichever code asks", async () => {
  const { itemId, orderId } = await paidItem({ order: { status: "refunded" } });
  const insertLive = () =>
    sql(`insert into public.customers_corner_listings(slug,order_item_id,brand,model,first_name,product_types,main_side,two_sided,landscape,artwork,listed_by,owner_agreed_at)
      values('toyota-supra-abcde','${itemId}','toyota','Supra','Sam','{poster}','front',false,true,'{}','staff',now())`);
  await assert.rejects(insertLive(), /23514/);
  await sql(`update public.orders set status='paid' where id='${orderId}'`, "postgres");
  await insertLive();
  await assert.rejects(sql("update public.customers_corner_listings set status='taken_down'"), /23514/);
  await assert.rejects(sql("update public.customers_corner_listings set product_types='{mug}'"), /23514/);
});

test("cancelling or fully refunding the order takes the listing down, and a part refund doesn't", async () => {
  for (const status of ["refunded", "cancelled"]) {
    const { id, slug, orderId } = await listed({ order: { status: "delivered" } });
    await switchShop(true);
    await sql(`update public.orders set amount_refunded=500 where id='${orderId}'`, "postgres");
    assert.equal((await preview(slug, "t-shirt_navy_front.jpg")).status, 200);
    await sql(`update public.orders set status='${status}' where id='${orderId}'`, "postgres");
    const saved = await row(id);
    assert.deepEqual([saved.status, saved.taken_down_reason, saved.artwork], ["taken_down", "order", null]);
    assert.equal(await listings.cornerListing("open", slug), null);
    assert.equal((await preview(slug, "t-shirt_navy_front.jpg")).status, 404);
    await assert.rejects(listings.restoreListing(id), listings.ListingError);
    await sql("update storage.objects set created_at=now() - interval '1 hour'", "postgres");
    assert.deepEqual(await sweepListingPreviews(), { previewsDeleted: 1 });
    assert.deepEqual(stored(), []);
  }
});

test("anonymising a customer deletes their listings and pictures", async () => {
  const own = await listed();
  const other = await listed();
  await switchShop(true);
  await sql(`update public.customers set anonymised_at=now() where id='${own.customer}'`, "postgres");
  assert.equal(await row(own.id), null);
  assert.equal((await preview(own.slug, "t-shirt_navy_front.jpg")).status, 404);
  assert.equal((await row(other.id)).status, "live");
  await sql("update storage.objects set created_at=now() - interval '1 hour'", "postgres");
  await sweepListingPreviews();
  assert.deepEqual(stored(), [`customers-corner/${(await row(other.id)).artwork.front.path}`]);
  await assert.rejects(listings.createListing(own.itemId, DETAILS, { listedBy: "staff" }), listings.ListingError);
});

test("staff can take a design down and restore it at the same address", async () => {
  const { id, slug } = await listed();
  assert.equal(stored().length, 1);
  assert.equal(await listings.takeDownListing(id, "staff"), true);
  assert.equal(await listings.takeDownListing(id, "staff"), false);
  assert.deepEqual(stored(), []);
  await listings.restoreListing(id);
  assert.equal(stored().length, 1);
  assert.deepEqual([(await row(id)).status, (await row(id)).slug], ["live", slug]);
  await assert.rejects(listings.restoreListing(id), /already live/);
});

test("pictures follow the switch, and never give away the artwork file", async () => {
  const { slug } = await listed();
  assert.equal((await preview(slug, "t-shirt_navy_front.jpg")).status, 404);
  signIn();
  const forStaff = await preview(slug, "t-shirt_navy_front.jpg");
  assert.deepEqual([forStaff.status, forStaff.headers.get("cache-control")], [200, "private, no-store"]);
  Object.assign(staff, { user: null, staff: false });
  await switchShop(true);
  const response = await preview(slug, "t-shirt_navy_front.jpg", "?w=600");
  assert.equal(response.headers.get("cache-control"), "public, max-age=300, s-maxage=300");
  const image = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
  assert.deepEqual([image.format, image.width, image.height, image.hasAlpha], ["jpeg", 600, 600, false]);
  for (const file of ["t-shirt_navy_back.jpg", "t-shirt_pink_front.jpg", "mug_white_front.jpg", "poster_navy_12x18.jpg", "poster_black_99x99.jpg", "poster_black_front.jpg", "hoodie_navy_12x18.jpg", "x.jpg"]) {
    assert.equal((await preview(slug, file)).status, 404, file);
  }
});

test("a preview puts the artwork where the original order printed it", async () => {
  const { slug } = await listed();
  signIn();
  const zone = { x: 0.35, y: 0.29, w: 0.3, h: 0.3 * (4919 / 3951) };
  const box = await painted(await preview(slug, "t-shirt_navy_front.jpg"), isRed);
  near(box.left, zone.x + 0.2 * zone.w);
  near(box.right, zone.x + 0.8 * zone.w);
  near(box.top, zone.y + 0.25 * zone.h);
  near(box.bottom, zone.y + 0.55 * zone.h);
});

test("each side keeps its own print, and wall art gets the main one", async () => {
  const { id, slug } = await listed({ back: await printFile(GREEN), customization: { oppositeSide: "front" } });
  const saved = await row(id);
  assert.deepEqual([saved.main_side, saved.two_sided, saved.landscape], ["back", true, true]);
  signIn();
  for (const type of ["t-shirt", "hoodie"]) {
    assert.ok((await painted(await preview(slug, `${type}_black_front.jpg`), isRed)).pixels > 1000);
    assert.ok((await painted(await preview(slug, `${type}_black_back.jpg`), isGreen)).pixels > 1000);
  }
  for (const file of ["poster_black_18x12.jpg", "canvas_white_12x16.jpg"]) {
    const response = await preview(slug, file);
    assert.ok((await painted(response.clone(), isGreen)).pixels > 1000, file);
    assert.equal((await painted(response, isRed)).pixels, 0, file);
  }
});

test("artwork keeps its shape on every product and stays inside the print area", async () => {
  const source = { type: "t-shirt", side: "front", fileRatio: 3951 / 4919, content: { x: 0.2, y: 0.25, w: 0.6, h: 0.3 } };
  for (const target of [{ type: "hoodie", side: "back", size: null }, { type: "hoodie", side: "front", size: null }, { type: "poster", side: "front", size: "12×18" }, { type: "canvas", side: "front", size: "16×12" }]) {
    const rect = placeArtwork(source, target);
    assert.ok(rect.x >= 0 && rect.y >= 0 && rect.x + rect.w <= 1.0001 && rect.y + rect.h <= 1.0001, JSON.stringify(rect));
  }
  const large = { type: "hoodie", side: "front", fileRatio: 2609 / 2872, content: { x: 0, y: 0, w: 1, h: 0.5 } };
  const onTee = placeArtwork(large, { type: "t-shirt", side: "front", size: null });
  assert.ok(onTee.x >= -0.0001 && onTee.x + onTee.w <= 1.0001 && onTee.y >= -0.0001, JSON.stringify(onTee));
  const square = placeArtwork({ ...source, fileRatio: 1, content: { x: 0, y: 0, w: 1, h: 1 } }, { type: "t-shirt", side: "front", size: null });
  near((square.w * (3951 / 4919)) / square.h, 1);
  const poster = { type: "poster", side: "front", fileRatio: 2 / 3, content: { x: 0, y: 0, w: 1, h: 1 } };
  const sameShape = placeArtwork(poster, { type: "poster", side: "front", size: "24×36" });
  assert.ok(sameShape.w > 0.98 && sameShape.h > 0.98);
  const { slug } = await listed({ type: "mug" });
  signIn();
  assert.ok((await painted(await preview(slug, "hoodie_white_front.jpg"), isRed)).pixels > 1000);
});

test("prices are $3 below the custom item, with $8 for a second side on apparel only", async () => {
  assert.equal(listedPriceCents(3800, "t-shirt", false), 3500);
  assert.equal(listedPriceCents(3800, "t-shirt", true), 4300);
  assert.equal(listedPriceCents(2800, "poster", true), 2500);
  const products = await cornerProducts({ product_types: ["apparel", "poster"], two_sided: true });
  assert.deepEqual(products.map(({ type }) => type), ["t-shirt", "hoodie", "poster"]);
  assert.deepEqual(products[0].colors.map(({ name }) => name).sort(), ["Black", "Navy", "White"]);
  assert.equal(products[0].variants.find(({ size, color }) => size === "2XL" && color === "Black").price, 4600);
  assert.equal(products[1].variants[0].price, 5000);
  assert.ok(products[2].variants.every(({ price }) => price === 2500));
});

test("what the owner types is cleaned and checked", () => {
  const form = { brand: "toyota", model: " Supra ", year: "1994", first_name: "Sam Secret", instagram: "", product_types: ["poster"] };
  const parsed = listingDetailsSchema.parse(form);
  assert.deepEqual([parsed.model, parsed.year, parsed.first_name, parsed.instagram], ["Supra", 1994, "Sam", null]);
  assert.equal(listingDetailsSchema.parse({ ...form, year: "" }).year, null);
  for (const value of ["@Sams.Supra", "https://www.instagram.com/sams.supra/?hl=en", "instagram.com/sams.supra"]) {
    assert.equal(listingDetailsSchema.parse({ ...form, instagram: value }).instagram, "sams.supra");
  }
  for (const wrong of [{ brand: "spaceship" }, { model: " " }, { year: "94" }, { year: "3000" }, { first_name: "" }, { instagram: "sam's car" }, { product_types: [] }, { product_types: ["mug"] }]) {
    assert.equal(listingDetailsSchema.safeParse({ ...form, ...wrong }).success, false, JSON.stringify(wrong));
  }
});

test("listing actions are for staff only", async () => {
  const { itemId, orderId } = await paidItem();
  const form = (values) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(values)) for (const entry of [value].flat()) data.append(key, entry);
    return data;
  };
  const details = { ...DETAILS, year: "1994" };
  const create = (extra = {}) => actions.createListingAction(null, form({ ...details, item_id: itemId, owner_agreed: "on", ...extra }));
  assert.equal((await create()).ok, false);
  assert.equal((await actions.setCustomersCornerAction(null, form({ enabled: "true" }))).ok, false);
  signIn();
  assert.ok((await create({ owner_agreed: "" })).fieldErrors.owner_agreed);
  await assert.rejects(create(), (error) => /NEXT_REDIRECT/.test(`${error.digest ?? error.message}`));
  const id = await sql("select id from public.customers_corner_listings");
  assert.equal((await actions.updateListingAction(null, form({ ...details, id, brand: "lexus", product_types: ["poster"] }))).ok, true);
  assert.equal((await actions.setGoogleShoppingAction({ id, enabled: true })).ok, true);
  const saved = await row(id);
  assert.deepEqual([saved.brand, saved.product_types, saved.google_shopping, saved.listed_by], ["lexus", ["poster"], true, "staff"]);
  assert.equal((await actions.takeDownListingAction({ id })).ok, true);
  assert.equal((await actions.takeDownListingAction({ id })).ok, false);
  assert.equal((await actions.restoreListingAction({ id })).ok, true);
  assert.equal((await actions.setCustomersCornerAction(null, form({ enabled: "true" }))).ok, true);
  assert.equal(await sql("select enabled from public.customers_corner_settings"), "t");
  await sql(`update public.orders set status='refunded' where id='${orderId}'`, "postgres");
  assert.match((await actions.restoreListingAction({ id })).error, /paid orders/);
  Object.assign(staff, { user: null, staff: false });
  assert.equal((await actions.takeDownListingAction({ id })).ok, false);
});

test("preview addresses can be read back", () => {
  for (const options of [
    { type: "t-shirt", color: "sport grey", side: "back", size: null },
    { type: "poster", color: "black", side: "front", size: "18×12" },
  ]) {
    const address = paths.previewPath("slug-abcde", options, paths.PAGE_IMAGE_WIDTH);
    assert.deepEqual(paths.parsePreviewFile(address.split("/").pop()), options);
  }
});
