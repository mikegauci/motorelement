const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const sharp = require("sharp");
const { createDatabase } = require("./support/postgres.cjs");
const { handleRest } = require("./support/postgrest.cjs");
const { ARTWORK_RULE, SHOP_SCHEMA, STORAGE_SCHEMA } = require("./support/shopSchema.cjs");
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
const { priceCheckoutItems, CheckoutValidationError } = load("../lib/checkout/pricing");
const { prepareListedPrints } = load("../lib/customersCorner/prints");
const { fulfillOrder } = load("../lib/orders/fulfillOrder");
const { createPendingOrder, getOrderById } = load("../lib/supabase/queries/orders");
const { offerSource } = load("../lib/offers/rules");
const { shareableItemIds } = load("../lib/sharedDesigns/orderDesigns");
const { toCheckoutItem } = load("../lib/checkout/cartItem");
const { cartItemKey, designRef } = load("../lib/shop/upsells");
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
  if (method === "POST" && bucket === "sign") return Response.json({ signedURL: `/object/sign/${name}?token=t` });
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
  await db.setup(`${SHOP_SCHEMA}${STORAGE_SCHEMA}${ARTWORK_RULE}
    create table public.blog_posts(slug text, publish_at timestamptz);
    create table public.site_content(key text, updated_at timestamptz);
    create table public.customers_corner_builds(reviewed_at timestamptz);
    alter table public.products add column updated_at timestamptz default now();
    create table public.generated_car_images(id uuid primary key default gen_random_uuid(), tags jsonb);
    ${Object.entries(PRODUCTS).map(([type, id]) => `insert into public.products(id,slug,name,type) values('${id}','${type}','${type}','${type}');`).join("")}
    ${variants.map(([type, size, color, price]) => `insert into public.product_variants(product_id,size,color,color_hex,price,title) values('${PRODUCTS[type]}','${size}','${color}','#000000',${price},'x');`).join("")}
    update public.product_variants set printify_variant_id=33750 where size='12×18';`);
  db.migrate("20261227190000_customers_corner_listings.sql");
  db.migrate("20261228120000_customers_corner_fees.sql");
  db.migrate("20261228190000_buy_listed_designs.sql");
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : (input.url ?? input));
    if (url.origin === "https://api.printify.com") {
      return Response.json({ blueprint_id: 1, print_provider_id: 2, variants: [{ id: 33750, placeholders: [{ position: "front", width: 3600, height: 5400 }] }] });
    }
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
    { front: null, item: { illustration_mode: "designer", artwork_approved_at: new Date().toISOString() } },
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
  const zone = { x: 0.34, y: 0.285, w: 0.32, h: 0.32 * (4919 / 3951) };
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

const wanted = (slug, type, options = {}) => ({
  listing: slug, productId: PRODUCTS[type], size: type === "poster" ? "12×18" : "L", color: "Black", quantity: 1, ...options,
});

async function bought(slug, type, options) {
  const lines = await priceCheckoutItems([wanted(slug, type, options)]);
  const { data } = await createPendingOrder({ total: lines[0].order.price, channel: "web", shippingMethod: "standard", amountShipping: 0, items: lines.map((line) => line.order) });
  await sql(`update public.orders set status='paid', paid_at=now(), customer_email='buyer@example.com', shipping_address='{"name":"Bea Buyer","line1":"2 Road","city":"X","postalCode":"1","country":"US"}' where id='${data.id}'`, "postgres");
  return (await getOrderById(data.id)).data;
}

const storedFile = (url) => {
  const parsed = new URL(url);
  const name = parsed.searchParams.get("path");
  return files.get(name ? `private-artwork/${name}` : parsed.pathname.split("/object/public/")[1]);
};

async function printed(url) {
  const file = storedFile(url);
  const { width, height } = await sharp(file).metadata();
  const { data, info } = await sharp(file).resize(400, null).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const box = { left: 1, top: 1, right: 0, bottom: 0, width, height, color: null };
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * 4;
      if (data[i + 3] < 128) continue;
      box.color = isRed(data[i], data[i + 1], data[i + 2]) ? "red" : "green";
      box.left = Math.min(box.left, x / info.width);
      box.right = Math.max(box.right, (x + 1) / info.width);
      box.top = Math.min(box.top, y / info.height);
      box.bottom = Math.max(box.bottom, (y + 1) / info.height);
    }
  }
  return box;
}

test("the server sets the price and ignores what the browser sends", async () => {
  const { slug, id } = await listed({ back: await printFile(GREEN) });
  await switchShop(true);
  const sent = { price: 1, artwork: { front: "https://evil.example/x.png" }, addons: { downloadArtwork: true }, customersCornerOptIn: true, kind: "bundle", bundleSourceRef: "x" };
  const [tee, poster] = await priceCheckoutItems([wanted(slug, "t-shirt", sent), wanted(slug, "poster", { quantity: 2 })]);
  assert.deepEqual([tee.order.price, poster.order.price, poster.order.quantity], [4300, 2500, 2]);
  assert.deepEqual([tee.order.frontArtworkUrl, tee.order.backArtworkUrl, tee.order.downloadArtwork, tee.order.customersCornerOptIn], [null, null, false, false]);
  assert.deepEqual([tee.order.customization.listing.id, tee.order.customization.listing.name], [id, "1994 Toyota Supra MK4 T-Shirt"]);
  assert.equal(tee.order.customization.lineKind, undefined);
});

test("only live designs can be bought, on the listed products, while the buyer can see the shop", async () => {
  const live = await listed({}, { product_types: ["poster"] });
  const down = await listed();
  await listings.takeDownListing(down.id, "staff");
  const refused = (item) => assert.rejects(priceCheckoutItems([item]), CheckoutValidationError, JSON.stringify(item));
  await refused(wanted(live.slug, "poster"));
  signIn();
  assert.equal((await priceCheckoutItems([wanted(live.slug, "poster")])).length, 1);
  Object.assign(staff, { user: null, staff: false });
  await switchShop(true);
  for (const item of [
    wanted(live.slug, "t-shirt"), wanted(live.slug, "mug", { size: "L" }), wanted(live.slug, "poster", { size: "99×99" }), wanted(live.slug, "poster", { color: "Pink" }),
    wanted("no-such-design", "poster"), wanted(null, "poster"), wanted("", "poster"), wanted({ slug: live.slug }, "poster"),
  ]) await refused(item);
  await assert.rejects(priceCheckoutItems([wanted(down.slug, "t-shirt")]), /1994 Toyota Supra MK4 design is no longer for sale/);
  await sql(`update public.orders set status='refunded' where id='${live.orderId}'`, "postgres");
  await refused(wanted(live.slug, "poster"));
});

test("a buyer's print file puts the artwork where the preview showed it", async () => {
  const { slug } = await listed({ back: await printFile(GREEN), customization: { oppositeSide: "front" } });
  await switchShop(true);
  const zones = { front: { x: 0.37, y: 0.33, w: 0.24, scale: 0.63, ratio: 2609 / 2872 }, back: { x: 0.3415, y: 0.295, w: 0.34, scale: 1, ratio: 4200 / 4800 } };
  const [hoodie] = await prepareListedPrints((await bought(slug, "hoodie")).items);
  for (const [side, color, matches] of [["front", "red", isRed], ["back", "green", isGreen]]) {
    const print = await printed(side === "front" ? hoodie.frontArtworkUrl : hoodie.backArtworkUrl);
    assert.equal(print.color, color);
    const shown = await painted(await preview(slug, `hoodie_black_${side}.jpg`), matches);
    const zone = zones[side];
    const width = zone.w / zone.scale;
    const height = width / zone.ratio;
    const left = zone.x - (width - zone.w) / 2;
    const top = zone.y - (height - zone.w / zone.ratio) / 2;
    near(left + print.left * width, shown.left);
    near(left + print.right * width, shown.right);
    near(top + print.top * height, shown.top);
    near(top + print.bottom * height, shown.bottom);
  }
  const [poster] = await prepareListedPrints((await bought(slug, "poster")).items);
  const print = await printed(poster.frontArtworkUrl);
  assert.deepEqual([print.color, poster.backArtworkUrl, print.height], ["green", null, 4096]);
  assert.match(poster.customization.thumbnailUrl, /\/public\/artwork\/mockups\//);
  near((print.left + print.right) / 2, 0.5);
  near((print.top + print.bottom) / 2, 0.5);
});

test("the same product reuses the original file, and preparing twice changes nothing", async () => {
  const front = await printFile(RED);
  const { slug } = await listed({ front });
  await switchShop(true);
  const order = await bought(slug, "t-shirt");
  assert.deepEqual([order.items[0].frontArtworkUrl, order.items[0].customization.listing.source.front], [null, front]);
  const [item] = await prepareListedPrints(order.items);
  assert.equal(item.frontArtworkUrl, front);
  assert.match(item.customization.thumbnailUrl, /\/public\/artwork\/mockups\//);
  assert.equal((await sharp(storedFile(item.customization.thumbnailUrl)).metadata()).format, "jpeg");
  const before = files.size;
  const saved = (await getOrderById(order.id)).data.items;
  assert.equal(saved[0].frontArtworkUrl, front);
  assert.deepEqual(await prepareListedPrints(saved), saved);
  assert.equal(files.size, before);
});

test("a paid design is printed even if it was taken down or its owner was anonymised", async () => {
  process.env.PRINTIFY_DRY_RUN = "true";
  process.env.PRINTIFY_API_KEY = "fixture";
  process.env.PRINTIFY_SHOP_ID = "1";
  const owner = await listed();
  await switchShop(true);
  const order = await bought(owner.slug, "poster");
  await sql(`update public.customers set anonymised_at=now() where id='${owner.customer}'`, "postgres");
  assert.equal(await row(owner.id), null);
  assert.equal(await fulfillOrder(order), "dry_run");
  const [item] = (await getOrderById(order.id)).data.items;
  assert.ok(storedFile(item.frontArtworkUrl));
  assert.equal(item.customization.listing.id, owner.id);
});

test("an order whose print file can't be made stops for staff and can be retried", async () => {
  process.env.PRINTIFY_DRY_RUN = "true";
  const { slug } = await listed();
  await switchShop(true);
  const order = await bought(slug, "poster");
  const kept = new Map(files);
  files.clear();
  assert.equal(await fulfillOrder(order), "failed");
  assert.equal(await sql(`select status from public.orders where id='${order.id}'`), "fulfillment_failed");
  for (const [name, file] of kept) files.set(name, file);
  assert.equal(await fulfillOrder((await getOrderById(order.id)).data), "dry_run");
});

test("a bought design is not the buyer's to list, share or get set offers for", async () => {
  const { slug } = await listed();
  await switchShop(true);
  const order = await bought(slug, "t-shirt");
  order.items = await prepareListedPrints(order.items);
  assert.equal(listings.isListable(order, order.items[0]), false);
  assert.equal((await shareableItemIds([order])).size, 0);
  assert.equal(offerSource({ ...order, offerTerms: null }, "confirmation"), null);
  await assert.rejects(listings.createListing(order.items[0].id, DETAILS, { listedBy: "staff" }), listings.ListingError);
});

test("the cart keeps designs apart and sends only the choice", () => {
  const item = { productId: PRODUCTS["t-shirt"], name: "x", type: "t-shirt", size: "L", color: "Black", price: 3500, quantity: 1, listing: { slug: "a-b", path: "/x" } };
  assert.notEqual(cartItemKey(item), cartItemKey({ ...item, listing: { slug: "a-c", path: "/x" } }));
  assert.notEqual(cartItemKey(item), cartItemKey({ ...item, listing: undefined }));
  assert.equal(designRef(item), null);
  assert.deepEqual(toCheckoutItem(item), { listing: "a-b", productId: item.productId, size: "L", color: "Black", quantity: 1 });
});
