const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const sharp = require("sharp");
const { createDatabase } = require("./support/postgres.cjs");
const { startRestServer } = require("./support/postgrest.cjs");
const { SHOP_SCHEMA, STORAGE_SCHEMA } = require("./support/shopSchema.cjs");
const { session } = require("./support/authStub.cjs");

const DATABASE_URL = "https://db.example";
const ORIGIN = "https://shop.example";
Object.assign(process.env, {
  GIFT_CARD_SECRET: "test-only-gift-card-secret-not-for-production",
  STRIPE_SECRET_KEY: "sk_test_fixture",
  MARKETING_UNSUBSCRIBE_SECRET: "test-only-unsubscribe-secret-not-for-production",
  RESEND_API_KEY: "re_fixture",
  SITE_URL: ORIGIN,
  NEXT_PUBLIC_SUPABASE_URL: DATABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture",
  SUPABASE_SERVICE_ROLE_KEY: "fixture",
});
for (const name of ["SUPABASE_SECRET_KEY", "NEXT_PUBLIC_SITE_URL", "NEXT_PUBLIC_POSTHOG_KEY", "ARTWORK_SIGNING_KEY", "VERCEL_ENV", "VERCEL_URL", "VERCEL"]) delete process.env[name];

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
const orderRoute = load("../app/api/shared-designs/order/route");
const tokenRoute = load("../app/api/shared-designs/[token]/route");
const designs = load("../lib/sharedDesigns/designs");
const { shareableItemIds } = load("../lib/sharedDesigns/orderDesigns");
const { friendOfferPath } = load("../lib/sharedDesigns/friendOffer");
const { getOrderById } = load("../lib/supabase/queries/orders");
const { artworkUrl } = load("../lib/downloads/artwork");
const { reviewPageUrl, sharePageUrl, verifyReviewToken, verifyShareToken } = load("../lib/marketing/orderLinks");
const { processDueMarketingEmails } = load("../lib/marketing/queue");
const { renderSharePicture } = load("../lib/sharedDesigns/picture");

const db = createDatabase("share_after_order");
const { sql } = db;
const nativeFetch = globalThis.fetch;
const [TEE, MUG] = [randomUUID(), randomUUID()];
const files = new Map();
let rest;
let mails = [];
let ip = 0;

const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };
const block = (color, width = 1200, height = 900) => ({ create: { width, height, channels: 4, background: color } });
const printFile = async (color, { width = 3951, height = 4919, left = 700, top = 300 } = {}) =>
  sharp({ create: { width, height, channels: 4, background: CLEAR } })
    .composite([{ input: await sharp(block(color)).png().toBuffer(), left, top }])
    .png()
    .toBuffer();
const RED = { r: 200, g: 40, b: 40, alpha: 1 };
const GREEN = { r: 40, g: 200, b: 60, alpha: 1 };
const art = {};

const json = async (query) => JSON.parse(await sql(`select coalesce(json_agg(r), '[]') from (${query}) r`));
const links = () => json("select * from public.shared_designs order by created_at");
const person = (name) => `${name}-${randomUUID().slice(0, 8)}@example.com`;
const literal = (value) => (value === null ? "null" : `'${String(typeof value === "object" ? JSON.stringify(value) : value).replaceAll("'", "''")}'`);
const insert = (table, fields) =>
  sql(`insert into public.${table}(${Object.keys(fields)}) values(${Object.values(fields).map(literal)}) returning id`, "postgres");

function store(content, bucket = "private-artwork", folder = "prints") {
  const file = `${folder}/2026-12-20/${randomUUID()}.png`;
  files.set(`${bucket}/${file}`, content);
  return bucket === "private-artwork" ? artworkUrl(file) : `${DATABASE_URL}/storage/v1/object/public/${bucket}/${file}`;
}

async function order({ email = person("buyer"), items = [{}], ...values } = {}) {
  const customer = await sql(`insert into public.customers(email) values('${email}') on conflict (email) do update set email=excluded.email returning id`, "postgres");
  const sessionId = `cs_test_${randomUUID().replaceAll("-", "")}`;
  const id = await insert("orders", {
    total: 5000, status: "paid", paid_at: new Date().toISOString(), customer_email: email, customer_id: customer, stripe_session_id: sessionId, ...values,
  });
  const itemIds = [];
  for (const item of items) {
    const { customization = {}, ...fields } = item;
    itemIds.push(
      await insert("order_items", {
        order_id: id, product_id: TEE, quantity: 1, size: "M", color: "Black", price: 4000, addons_total: 0, illustration_mode: "ai",
        ...("front_artwork_url" in fields || "back_artwork_url" in fields ? {} : { front_artwork_url: store(art.red) }),
        customization, ...fields,
      })
    );
  }
  return { id, email, customer, sessionId, itemIds, itemId: itemIds[0] };
}

const signIn = (email) => Object.assign(session, { user: email && { id: randomUUID(), email, email_confirmed_at: "now" }, staff: false });

async function share(itemId, access, origin = ORIGIN, theme) {
  const response = await orderRoute.POST(
    new Request(`${ORIGIN}/api/shared-designs/order`, {
      method: "POST",
      headers: { origin, "content-type": "application/json", "x-forwarded-for": `10.3.0.${(ip += 1) % 250}` },
      body: JSON.stringify({ itemId, access, theme }),
    })
  );
  return { status: response.status, body: await response.json() };
}
const fromPage = ({ itemId, sessionId }, item = itemId) => share(item, { via: "order", sessionId });
const emailToken = (id) => new URL(sharePageUrl(id)).searchParams.get("t");
const remove = (token) =>
  tokenRoute.DELETE(new Request(`${ORIGIN}/api/shared-designs/${token}`, { method: "DELETE", headers: { origin: ORIGIN } }), { params: Promise.resolve({ token }) });
const shareable = async ({ id }) => [...(await shareableItemIds([(await getOrderById(id)).data]))].sort();

async function storage(url, method, init) {
  const [, bucket, name = ""] = /\/object\/(?:info\/|public\/)?([^/]+)\/?(.*)$/.exec(decodeURIComponent(url.pathname));
  const key = `${bucket}/${name}`;
  if (method === "DELETE") {
    for (const prefix of JSON.parse(init.body).prefixes) files.delete(`${bucket}/${prefix}`);
    return Response.json([]);
  }
  if (method === "POST") {
    files.set(key, Buffer.from(await new Response(init.body).arrayBuffer()));
    return Response.json({ Id: randomUUID(), Key: key });
  }
  if (!files.has(key)) return Response.json({ message: "Object not found" }, { status: 400 });
  if (url.pathname.includes("/object/info/")) return Response.json({ name, etag: createHash("md5").update(files.get(key)).digest("hex") });
  return new Response(files.get(key));
}

test.before(async () => {
  [art.red, art.green] = await Promise.all([printFile(RED), printFile(GREEN)]);
  await db.setup(`${SHOP_SCHEMA}${STORAGE_SCHEMA}
    create table public.reviews(id uuid primary key default gen_random_uuid(), order_id uuid);
    insert into public.products(id,slug,name,type) values('${TEE}','tee','Tee','t-shirt'),('${MUG}','mug','Mug','mug');`);
  for (const file of ["20261225100526_gift_card_balances", "20261225104923_gift_card_purchases", "20261225174708_gift_card_spending", "20261225190403_gift_card_send_time", "20261225215714_refer_a_friend", "20261226194447_shared_designs", "20261226210000_shared_design_ownership", "20261226221500_share_after_order", "20261227110000_share_colors"]) db.migrate(`${file}.sql`);
  rest = await startRestServer(sql);
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : (input.url ?? input));
    if (url.origin === "https://api.resend.com") {
      if (url.pathname === "/emails") mails.push(JSON.parse(init.body));
      return Response.json({ id: randomUUID() });
    }
    assert.equal(url.origin, DATABASE_URL);
    if (url.pathname.startsWith("/storage/v1/")) return storage(url, init.method ?? "GET", init);
    if (url.pathname.endsWith("/rpc/rate_limit_hit")) return Response.json([{ allowed: true, hits: 1, retry_after_seconds: 60 }]);
    return nativeFetch(url.href.replace(DATABASE_URL, rest.url), init);
  };
});

test.beforeEach(async () => {
  signIn(null);
  delete process.env.VERCEL_ENV;
  mails = [];
  files.clear();
  await sql(`set session_replication_role=replica; truncate public.shared_designs, public.orders, public.customers, public.referral_links, public.marketing_emails cascade; set session_replication_role=origin;
    update public.shared_design_settings set enabled=true; update public.referral_settings set enabled=true`, "postgres");
});

test.after(() => {
  globalThis.fetch = nativeFetch;
  rest?.close();
  db.drop();
});

test("sharing from the order page trims the print file and matches the product page picture", async () => {
  const placed = await order();
  const { status, body } = await fromPage(placed);
  assert.equal(status, 200, JSON.stringify(body));
  assert.deepEqual(Object.keys(body).sort(), ["key", "offer", "token"]);
  const [saved] = await links();
  assert.deepEqual([saved.source, saved.order_item_id, saved.order_id, saved.customer_id], ["order", placed.itemId, placed.id, placed.customer]);

  const stored = files.get(`shared-designs/${saved.picture_path}`);
  const expected = await renderSharePicture(await sharp(block(RED, 800, 600)).png().toBuffer());
  const pixels = (image) => sharp(image).raw().toBuffer();
  const [a, b] = await Promise.all([pixels(stored), pixels(expected.picture)]);
  assert.equal(a.length, b.length);
  let different = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 12) different += 1;
  assert.ok(different / a.length < 0.002, `${different} different values`);
});

test("sharing an item again reuses its link from any place, unless it was removed", async () => {
  const placed = await order();
  const first = (await fromPage(placed)).body;
  const again = (await share(placed.itemId, { via: "email", token: emailToken(placed.id) })).body;
  signIn(placed.email);
  const account = (await share(placed.itemId, { via: "account" })).body;
  assert.deepEqual([again.token, account.token], [first.token, first.token]);
  assert.deepEqual([again.key, account.key], [null, null]);
  assert.equal((await links()).length, 1);

  assert.equal((await remove(first.token)).status, 200);
  assert.equal(await designs.findSharedDesign(first.token), null);
  const fresh = (await share(placed.itemId, { via: "account" })).body;
  assert.notEqual(fresh.token, first.token);
  assert.equal((await designs.findSharedDesign(fresh.token)).orderId, placed.id);
});

test("a buyer can change the color of an order's link from any place, and strangers can't", async () => {
  const placed = await order();
  const stranger = await order();
  const first = (await fromPage(placed)).body;
  const red = await share(placed.itemId, { via: "order", sessionId: placed.sessionId }, ORIGIN, "red");
  assert.deepEqual([red.status, red.body.token, red.body.key], [200, first.token, null]);
  assert.equal((await share(placed.itemId, { via: "email", token: emailToken(placed.id) }, ORIGIN, "blue")).body.token, first.token);
  assert.equal((await share(placed.itemId, { via: "order", sessionId: stranger.sessionId }, ORIGIN, "white")).status, 400);
  assert.equal((await share(placed.itemId, { via: "order", sessionId: placed.sessionId }, ORIGIN, "pink")).status, 400);
  assert.equal((await fromPage(placed)).body.token, first.token);
  const [saved, ...rest] = await links();
  assert.equal(rest.length, 0);
  assert.equal(saved.theme, "blue");
  assert.deepEqual([...files.keys()].filter((key) => key.startsWith("shared-designs/")), [`shared-designs/${saved.picture_path}`]);
});

test("two requests at once end with one link and one picture", async () => {
  const placed = await order();
  const [a, b] = await Promise.all([fromPage(placed), fromPage(placed)]);
  assert.deepEqual([a.status, b.status], [200, 200]);
  assert.equal(a.body.token, b.body.token);
  assert.equal((await links()).length, 1);
  assert.equal([...files.keys()].filter((key) => key.startsWith("shared-designs/")).length, 1);
});

test("nobody can share or remove artwork from an order that isn't theirs", async () => {
  const mine = await order();
  const other = await order();
  assert.equal((await share(other.itemId, { via: "order", sessionId: mine.sessionId })).status, 400);
  assert.equal((await share(other.itemId, { via: "email", token: emailToken(mine.id) })).status, 400);
  assert.equal((await share(mine.itemId, { via: "account" })).status, 404);
  signIn(other.email);
  assert.equal((await share(mine.itemId, { via: "account" })).status, 404);
  const reviewToken = new URL(reviewPageUrl(mine.id)).searchParams.get("t");
  assert.equal((await share(mine.itemId, { via: "email", token: reviewToken })).status, 404);
  assert.equal((await share(mine.itemId, { via: "order", sessionId: mine.id })).status, 400);
  assert.equal((await share(mine.itemId, { via: "order", sessionId: mine.sessionId }, "https://evil.example")).status, 403);
  assert.equal((await links()).length, 0);

  const { token } = (await fromPage(mine)).body;
  assert.equal((await remove(token)).status, 404);
  signIn(null);
  assert.equal((await remove(token)).status, 404);
  Object.assign(session, { user: { id: randomUUID(), email: mine.email, email_confirmed_at: null } });
  assert.equal((await remove(token)).status, 404);
  assert.ok(await designs.findSharedDesign(token));
});

test("each different design gets one button, and only finished artwork counts", async () => {
  const car = randomUUID();
  const photo = `${DATABASE_URL}/storage/v1/object/public/car-images/photo.png`;
  const approved = { illustration_mode: "designer", artwork_approved_at: new Date().toISOString() };
  const placed = await order({
    items: [
      { generated_car_image_id: car, front_artwork_url: store(art.red) },
      { size: "L", front_artwork_url: store(art.red) },
      { product_id: MUG, generated_car_image_id: car, front_artwork_url: store(art.green), customization: { lineKind: "bundle" } },
      { front_artwork_url: store(await printFile(GREEN, { left: 100 })) },
      { front_artwork_url: store(await printFile(RED, { left: 200 })), customization: { lineKind: "brand" } },
      { front_artwork_url: artworkUrl(`prints/2026-12-20/${randomUUID()}.png`) },
      { front_artwork_url: null },
      { front_artwork_url: "https://elsewhere.example/art.png" },
      { illustration_mode: "designer", front_artwork_url: store(await printFile(RED, { left: 300 })) },
      { ...approved, front_artwork_url: store(await printFile(RED, { left: 400 })), customization: { customerPhotoUrl: photo } },
      { ...approved, front_artwork_url: store(await printFile(RED, { left: 500 })), customization: { customerPhotoUrl: photo, lineKind: "bundle" } },
      { front_artwork_url: store(await printFile(RED, { left: 600 }), "artwork") },
    ],
  });
  const [first, sameDesign, , another, , , , , , designer, , older] = placed.itemIds;
  const found = await shareable(placed);
  assert.equal(found.length, 4);
  assert.equal(found.filter((id) => [first, sameDesign].includes(id)).length, 1);
  for (const id of [another, designer, older]) assert.ok(found.includes(id));
});

test("a matching item gets no button of its own, whichever copy of the design comes first", async () => {
  for (const originalFirst of [true, false]) {
    const ids = [randomUUID(), randomUUID()].sort();
    const [original, copy] = originalFirst ? ids : [...ids].reverse();
    const car = randomUUID();
    const placed = await order({
      items: [
        { id: original, generated_car_image_id: car, front_artwork_url: store(art.red) },
        { id: copy, size: "L", front_artwork_url: store(art.red) },
        { product_id: MUG, generated_car_image_id: car, front_artwork_url: store(art.green), customization: { lineKind: "bundle" } },
      ],
    });
    assert.deepEqual(await shareable(placed), [ids[0]]);
  }
});

test("the main side is shared, not the small print on the other side", async () => {
  const sides = { front_artwork_url: store(art.green), back_artwork_url: store(art.red) };
  const placed = await order({ items: [{ ...sides, customization: { oppositeSide: "front" } }] });
  await fromPage(placed);
  const [{ picture_path }] = await links();
  const { data } = await sharp(files.get(`shared-designs/${picture_path}`)).extract({ left: 540, top: 600, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
  assert.ok(data[0] > 150 && data[1] < 90, `${[...data]}`);
});

test("unpaid, refunded and cancelled orders have nothing to share", async () => {
  for (const status of ["pending", "expired", "cancelled", "refunded"]) {
    const placed = await order({ status });
    assert.deepEqual(await shareable(placed), []);
    assert.equal((await fromPage(placed)).status, 400);
  }
  const offer = await order({ offer_parent_id: randomUUID() });
  assert.deepEqual(await shareable(offer), []);
});

test("while sharing is off or on a preview site only staff can share from an order", async () => {
  const placed = await order();
  process.env.VERCEL_ENV = "preview";
  assert.equal((await fromPage(placed)).status, 403);
  delete process.env.VERCEL_ENV;
  await sql("update public.shared_design_settings set enabled=false");
  assert.equal((await fromPage(placed)).status, 403);
  Object.assign(session, { user: { id: randomUUID(), email: "staff@example.com", email_confirmed_at: "now" }, staff: true });
  assert.equal((await fromPage(placed)).status, 200);
});

test("the account lists links from orders and from sharing while signed in, and only those", async () => {
  const placed = await order();
  const stranger = await order();
  const { token } = (await fromPage(placed)).body;
  await fromPage(stranger);
  const { token: signedIn } = await designs.storeSharedDesign(Buffer.from("x"), { theme: "dark", product_id: TEE, customer_id: placed.customer, source: "product" });
  const found = (await designs.accountSharedDesigns(placed.email.toUpperCase())).map((link) => link.token).sort();
  assert.deepEqual(found, [token, signedIn].sort());
  assert.deepEqual(await designs.accountSharedDesigns(person("nobody")), []);

  await sql(`update public.shared_designs set order_id='${stranger.id}' where token='${signedIn}'`, "postgres");
  assert.ok(!(await designs.accountSharedDesigns(stranger.email)).some((link) => link.token === signedIn));
  signIn(stranger.email);
  assert.equal((await remove(signedIn)).status, 404);
});

test("friends get the offer when the link belongs to someone who can refer now", async () => {
  const placed = await order();
  const { token, offer } = (await fromPage(placed)).body;
  assert.equal(offer, true);
  const design = await designs.findSharedDesign(token);
  const link = await friendOfferPath(design);
  assert.match(link, /^\/r\/[A-Z0-9]{8}$/);
  assert.equal(await sql(`select email from public.referral_links where code='${link.slice(3)}'`), placed.email);

  await sql("update public.referral_settings set enabled=false");
  assert.equal(await friendOfferPath(design), null);
  await sql("update public.referral_settings set enabled=true");
  process.env.VERCEL_ENV = "preview";
  assert.equal(await friendOfferPath(design), null);
  delete process.env.VERCEL_ENV;
  await sql(`update public.orders set status='refunded' where id='${placed.id}'`);
  assert.equal(await friendOfferPath(design), null);
  assert.equal(await friendOfferPath({ customerId: null, orderId: null }), null);
});

test("a link made before ordering gets the offer once its owner has a paid order", async () => {
  const email = person("early");
  const customer = await sql(`insert into public.customers(email) values('${email}') returning id`, "postgres");
  const { token } = await designs.storeSharedDesign(Buffer.from("x"), { theme: "dark", product_id: TEE, customer_id: customer, source: "product" });
  const { token: guest, key } = await designs.storeSharedDesign(Buffer.from("x"), { theme: "dark", product_id: TEE, customer_id: null, source: "product" });
  assert.equal(await friendOfferPath(await designs.findSharedDesign(token)), null);

  const placed = await order({ email, status: "pending", paid_at: null });
  await designs.noteSharedDesignsOnOrder(placed.id, null, [{ token: guest, key }]);
  assert.equal(await friendOfferPath(await designs.findSharedDesign(guest)), null);
  await sql(`update public.orders set status='paid', paid_at=now() where id='${placed.id}'`);
  const offers = [await friendOfferPath(await designs.findSharedDesign(token)), await friendOfferPath(await designs.findSharedDesign(guest))];
  assert.ok(offers[0]);
  assert.equal(offers[0], offers[1]);
});

test("the review email links to the choice page only while sharing is on and there is artwork", async () => {
  const delivered = { status: "delivered", delivered_at: new Date(Date.now() - 4 * 86400000).toISOString(), paid_at: new Date(Date.now() - 8 * 86400000).toISOString() };
  const mailTo = (email) => mails.find((mail) => [mail.to].flat().includes(email) && /review/i.test(mail.text));
  const withArtwork = await order(delivered);
  const without = await order({ ...delivered, items: [{ front_artwork_url: null }] });
  await processDueMarketingEmails();
  const { text, html } = mailTo(withArtwork.email);
  const token = /\/share\?t=(\S+)/.exec(text)[1];
  assert.deepEqual(verifyShareToken(decodeURIComponent(token)), { orderId: withArtwork.id });
  assert.equal(verifyReviewToken(decodeURIComponent(token)), null);
  assert.ok(html.indexOf("Leave a review") < html.indexOf("Show it off"));
  assert.ok(!mailTo(without.email).text.includes("/share"));
  assert.equal((await links()).length, 0);

  for (const turnOff of [
    () => sql("update public.shared_design_settings set enabled=false"),
    () => sql("alter table public.shared_design_settings rename to hidden_settings", "postgres"),
  ]) {
    await turnOff();
    const later = await order(delivered);
    await processDueMarketingEmails();
    assert.ok(mailTo(later.email));
    assert.ok(!mailTo(later.email).text.includes("/share"));
  }
  await sql("alter table public.hidden_settings rename to shared_design_settings", "postgres");
});

test("anonymising a customer deletes links made from their orders", async () => {
  const placed = await order();
  const { token } = (await fromPage(placed)).body;
  await sql(`update public.customers set anonymised_at=now() where id='${placed.customer}'`, "postgres");
  assert.equal(await designs.findSharedDesign(token), null);
  assert.equal((await links()).length, 0);
});

test("order links nobody used are cleaned up after a week, and staff see where links were made", async () => {
  const [unused, used] = [await order(), await order()];
  await fromPage(unused);
  const { token } = (await share(used.itemId, { via: "email", token: emailToken(used.id) })).body;
  await designs.countSharedDesign(token, "share");
  await sql(`insert into public.orders(total,status,paid_at,stripe_session_id,shared_design_id) select 4000,'paid',now(),'cs_live_1',id from public.shared_designs where token='${token}'`, "postgres");
  const before = await designs.listSharedDesigns(null, 25, 0);
  assert.deepEqual(before.rows.map(({ source }) => source).sort(), ["email", "order"]);
  assert.deepEqual(before.sources.find(({ source }) => source === "email"), { source: "email", links: 1, shares: 1, visits: 0, make_yours: 0, orders: 1 });
  await sql("update public.shared_designs set created_at=now()-interval '8 days'", "postgres");
  await designs.sweepSharedDesigns();
  assert.deepEqual((await links()).map((link) => link.token), [token]);
});

test("visitors can't read the new totals in the database", async () => {
  for (const role of ["anon", "authenticated"]) {
    await assert.rejects(sql("select * from public.shared_design_sources()", role), /permission denied/);
    await assert.rejects(sql("select * from public.list_shared_designs(null,1,0)", role), /permission denied/);
  }
});
