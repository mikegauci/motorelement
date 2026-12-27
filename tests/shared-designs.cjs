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
Object.assign(process.env, {
  SITE_URL: "https://shop.example",
  NEXT_PUBLIC_SUPABASE_URL: DATABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-fixture",
  SUPABASE_SERVICE_ROLE_KEY: "service-fixture",
});
for (const name of ["SUPABASE_SECRET_KEY", "NEXT_PUBLIC_SITE_URL", "NEXT_PUBLIC_POSTHOG_KEY", "VERCEL_ENV", "VERCEL"]) delete process.env[name];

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
const createRoute = load("../app/api/shared-designs/route");
const tokenRoute = load("../app/api/shared-designs/[token]/route");
const pictureRoute = load("../app/(shop)/s/[token]/picture.jpg/route");
const previewRoute = load("../app/(shop)/s/[token]/preview.jpg/route");
const actions = load("../app/(admin)/admin/shared-designs/actions");
const designs = load("../lib/sharedDesigns/designs");
const { tokenFromLink } = load("../lib/sharedDesigns/path");
const { isKnownPath } = load("../lib/seo/markdownNegotiation");
const { scrubUrl } = load("../lib/observability/scrub");

const db = createDatabase("shared_designs");
const { sql } = db;
const nativeFetch = globalThis.fetch;
const files = new Map();
const PRODUCT = randomUUID();
const ORIGIN = "https://shop.example";
const BROWSER = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
let failInsert = false;
let limitHits = null;

const artwork = (color, { width = 600, height = 500, margin = 40 } = {}) =>
  sharp({ create: { width, height, channels: 4, background: color } })
    .extend({ top: margin, bottom: margin, left: margin, right: margin, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
const RED = { r: 200, g: 40, b: 40, alpha: 1 };
const GREEN = { r: 40, g: 200, b: 60, alpha: 1 };
const BLACK = { r: 8, g: 8, b: 8, alpha: 1 };

const params = (token) => ({ params: Promise.resolve({ token }) });
const post = (body, { slug = "tee", origin = ORIGIN } = {}) =>
  createRoute.POST(new Request(`${ORIGIN}/api/shared-designs?product=${slug}`, { method: "POST", headers: { origin, "content-type": "image/png" }, body }));
const recolor = (token, key, theme, body, origin = ORIGIN) =>
  tokenRoute.PUT(
    new Request(`${ORIGIN}/api/shared-designs/${token}?theme=${theme}`, { method: "PUT", headers: { origin, "content-type": "image/png", "x-remove-key": key }, body }),
    params(token)
  );
const pixel = async (image, left, top) => [...(await sharp(image).extract({ left, top, width: 1, height: 1 }).raw().toBuffer())];
const near = (actual, expected) => actual.every((value, i) => Math.abs(value - expected[i]) <= 4);
const event = (token, name, { agent = BROWSER, origin = ORIGIN } = {}) =>
  tokenRoute.POST(
    new Request(`${ORIGIN}/api/shared-designs/${token}`, { method: "POST", headers: { origin, "user-agent": agent }, body: JSON.stringify({ event: name }) }),
    params(token)
  );
const remove = (token, key, origin = ORIGIN) =>
  tokenRoute.DELETE(new Request(`${ORIGIN}/api/shared-designs/${token}`, { method: "DELETE", headers: { origin, "x-remove-key": key } }), params(token));
const picture = (token) => pictureRoute.GET(new Request(ORIGIN), params(token));
const preview = (token) => previewRoute.GET(new Request(ORIGIN), params(token));
const row = async (token) => JSON.parse(await sql(`select row_to_json(s) from public.shared_designs s where token='${token}'`));

async function share(options) {
  const response = await post(await artwork(RED), options);
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  return body;
}

async function form(action, values) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return action(null, data);
}

const order = (values = {}) => {
  const fields = { total: 4000, status: "paid", paid_at: new Date().toISOString(), stripe_session_id: "cs_live_1", ...values };
  const literal = (value) => (value === null ? "null" : `'${value}'`);
  return sql(`insert into public.orders(${Object.keys(fields)}) values(${Object.values(fields).map(literal)}) returning id`, "postgres");
};

async function storage(url, method, init) {
  const file = decodeURIComponent(url.pathname.split("/shared-designs")[1] ?? "").replace(/^\//, "");
  if (method === "DELETE") {
    for (const name of JSON.parse(init.body).prefixes) {
      files.delete(name);
      await sql(`delete from storage.objects where name='${name}'`, "postgres");
    }
    return Response.json([]);
  }
  if (method === "POST") {
    files.set(file, Buffer.from(await new Response(init.body).arrayBuffer()));
    await sql(`insert into storage.objects(bucket_id,name) values('shared-designs','${file}')`, "postgres");
    return Response.json({ Id: randomUUID(), Key: file });
  }
  return files.has(file) ? new Response(files.get(file)) : Response.json({ message: "Object not found" }, { status: 400 });
}

test.before(async () => {
  await db.setup(`${SHOP_SCHEMA}${STORAGE_SCHEMA}
    insert into public.products(id,slug,name,type) values('${PRODUCT}','tee','Tee','t-shirt');`);
  db.migrate("20261226194447_shared_designs.sql");
  db.migrate("20261226210000_shared_design_ownership.sql");
  db.migrate("20261226221500_share_after_order.sql");
  db.migrate("20261227110000_share_colors.sql");
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : (input.url ?? input));
    assert.equal(url.origin, DATABASE_URL);
    const method = init.method ?? "GET";
    if (url.pathname.startsWith("/storage/v1/")) return storage(url, method, init);
    if (url.pathname.endsWith("/rpc/rate_limit_hit")) {
      const { p_key: key, p_limit: limit } = JSON.parse(init.body);
      const hits = limitHits ? (limitHits.get(key) ?? 0) + 1 : 0;
      limitHits?.set(key, hits);
      return Response.json([{ allowed: hits <= limit, hits, retry_after_seconds: 60 }]);
    }
    if (failInsert && method === "POST" && url.pathname.endsWith("/shared_designs")) return Response.json({ message: "down" }, { status: 500 });
    const headers = Object.fromEntries(new Headers(init.headers));
    const result = await handleRest((query) => sql(query), { method, url: url.href, headers, body: init.body ? JSON.parse(init.body) : null });
    return new Response(result.body === null || result.status === 204 ? null : JSON.stringify(result.body), {
      status: result.status,
      headers: { "content-type": "application/json", ...result.headers },
    });
  };
});

test.beforeEach(async () => {
  Object.assign(staff, { user: null, staff: false });
  delete process.env.VERCEL_ENV;
  failInsert = false;
  limitHits = null;
  files.clear();
  await sql(`truncate public.shared_designs, public.orders, public.customers, storage.objects cascade;
    update public.shared_design_settings set enabled=true`, "postgres");
});

test.after(() => {
  globalThis.fetch = nativeFetch;
  db.drop();
});

test("sharing stores one finished picture and nothing that leads back to the artwork", async () => {
  const { token, key, ...rest } = await share();
  assert.deepEqual(rest, {});
  assert.match(token, /^[A-Za-z0-9]{12}$/);
  assert.equal(files.size, 1);
  const saved = await row(token);
  assert.equal(saved.product_id, PRODUCT);
  assert.equal(saved.customer_id, null);
  assert.ok(!JSON.stringify(saved).includes(key));
  assert.notEqual((await share()).token, token);

  const response = await picture(token);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.match(response.headers.get("x-robots-tag"), /noindex/);
  const image = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
  assert.deepEqual([image.width, image.height, image.format, image.hasAlpha], [1080, 1350, "jpeg", false]);
  const small = await sharp(Buffer.from(await (await preview(token)).arrayBuffer())).metadata();
  assert.deepEqual([small.width, small.height], [1200, 630]);
});

test("dark artwork gets a light background, and tall or wide artwork stays inside its area", async () => {
  const corner = async (token) => {
    const { data } = await sharp(files.get((await row(token)).picture_path)).extract({ left: 5, top: 5, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
    return data[0];
  };
  const dark = await (await post(await artwork(BLACK))).json();
  assert.equal((await row(dark.token)).theme, "light");
  assert.ok((await corner(dark.token)) > 200);
  for (const size of [{ width: 200, height: 1000 }, { width: 1000, height: 150 }]) {
    const { token } = await (await post(await artwork(GREEN, size))).json();
    assert.equal((await row(token)).theme, "dark");
    const { data, info } = await sharp(files.get((await row(token)).picture_path)).raw().toBuffer({ resolveWithObject: true });
    for (let y = 0; y < info.height; y++) {
      for (let x = 0; x < info.width; x++) {
        const i = (y * info.width + x) * info.channels;
        const isArtwork = data[i] < 80 && data[i + 1] > 150 && data[i + 2] < 100;
        if (isArtwork) assert.ok(y < 1135 && x > 135 && x < 945, `artwork at ${x},${y}`);
      }
    }
  }
});

test("the browser that made a link can change its color, and the link stays the same", async () => {
  const body = await artwork(GREEN);
  const { token, key } = await (await post(body)).json();
  await event(token, "share");
  for (const [theme, color] of Object.entries({ red: [220, 38, 38], blue: [125, 185, 232], white: [255, 255, 255], light: [243, 239, 230], dark: [18, 18, 18] })) {
    assert.equal((await recolor(token, key, theme, body)).status, 200);
    const response = await picture(token);
    assert.equal(response.headers.get("x-share-theme"), theme);
    const image = Buffer.from(await response.arrayBuffer());
    assert.ok(near(await pixel(image, 5, 5), color), theme);
    assert.ok(near(await pixel(image, 540, 610), [40, 200, 60]), `${theme} artwork`);
    assert.ok(near(await pixel(Buffer.from(await (await preview(token)).arrayBuffer()), 5, 5), color), `${theme} preview`);
    assert.equal(files.size, 1);
  }
  assert.equal((await row(token)).shares, 1);
});

test("the address and logo stay readable on every color", async () => {
  const body = await artwork(GREEN);
  const { token, key } = await (await post(body)).json();
  for (const [theme, background] of Object.entries({ dark: 18, light: 239, white: 255, red: 85, blue: 178 })) {
    await recolor(token, key, theme, body);
    const image = files.get((await row(token)).picture_path);
    for (const area of [{ left: 50, top: 1240, width: 310, height: 64 }, { left: 860, top: 1170, width: 190, height: 140 }]) {
      const { channels } = await sharp(await sharp(image).extract(area).greyscale().toBuffer()).stats();
      assert.ok(Math.max(channels[0].max - background, background - channels[0].min) > 120, `${theme} ${area.left}`);
    }
  }
});

test("colors can't be changed by others, to unknown colors, or after removal", async () => {
  const body = await artwork(RED);
  const { token, key } = await share();
  const other = await share();
  assert.equal((await recolor(token, other.key, "red", body)).status, 404);
  assert.equal((await recolor("nope", key, "red", body)).status, 404);
  assert.equal((await recolor(token, key, "red", body, "https://evil.example")).status, 403);
  for (const theme of ["pink", "", "toString"]) assert.equal((await recolor(token, key, theme, body)).status, 400);
  assert.equal((await recolor(token, key, "red", Buffer.from("<html>"))).status, 400);
  process.env.VERCEL_ENV = "preview";
  assert.equal((await recolor(token, key, "red", body)).status, 403);
  delete process.env.VERCEL_ENV;
  assert.equal((await row(token)).theme, "dark");
  const { id, picture_path: picturePath } = await row(token);
  await remove(token, key);
  assert.equal((await recolor(token, key, "red", body)).status, 404);
  assert.equal(await designs.replaceSharedPicture({ id, picturePath }, Buffer.from("x"), "red"), false);
  assert.equal(files.size, 1);
});

test("bad requests are refused and leave nothing behind", async () => {
  const good = await artwork(RED);
  assert.equal((await post(good, { origin: "https://evil.example" })).status, 403);
  assert.equal((await post(good, { slug: "missing" })).status, 400);
  assert.equal((await post(good, { slug: "../tee" })).status, 400);
  assert.equal((await post(Buffer.from("<html>https://evil.example/a.png</html>"))).status, 400);
  assert.equal((await post(await sharp(good).jpeg().toBuffer())).status, 400);
  assert.equal((await post(good.subarray(0, 200))).status, 400);
  assert.equal((await post(await artwork({ r: 0, g: 0, b: 0, alpha: 0 }))).status, 400);
  assert.equal((await post(Buffer.alloc(4 * 1024 * 1024 + 1))).status, 413);
  failInsert = true;
  assert.equal((await post(good)).status, 500);
  assert.equal(files.size, 0);
  assert.equal(await sql("select count(*) from public.shared_designs"), "0");
});

test("rate limits stop repeated sharing, counting and removal guesses", async () => {
  limitHits = new Map();
  const good = await artwork(RED);
  const statuses = [];
  for (let i = 0; i < 11; i++) statuses.push((await post(good)).status);
  assert.deepEqual(statuses, [...Array(10).fill(200), 429]);
  const { token } = JSON.parse(await sql("select row_to_json(s) from public.shared_designs s limit 1"));
  for (let i = 0; i < 65; i++) await event(token, "visit");
  assert.equal((await row(token)).visits, 60);
  for (let i = 0; i < 20; i++) assert.equal((await remove(token, "guess")).status, 404);
  assert.equal((await remove(token, "guess")).status, 429);
  assert.ok(![...limitHits.keys()].some((key) => key.includes(token)));
});

test("while sharing is off or on a preview site only staff can share, and existing links still work", async () => {
  const available = async () => (await (await createRoute.GET()).json()).available;
  const { token } = await share();
  assert.equal(await available(), true);
  process.env.VERCEL_ENV = "preview";
  assert.equal(await available(), false);
  delete process.env.VERCEL_ENV;
  await sql("update public.shared_design_settings set enabled=false");
  assert.equal(await available(), false);
  assert.equal((await post(await artwork(RED))).status, 403);
  assert.equal((await picture(token)).status, 200);
  Object.assign(staff, { user: { id: randomUUID(), email: "staff@example.com" }, staff: true });
  assert.equal(await available(), true);
  assert.equal((await post(await artwork(RED))).status, 200);
});

test("only people are counted, and only for links that exist", async () => {
  const { token } = await share();
  for (const name of ["share", "visit", "visit", "make_yours"]) assert.equal((await event(token, name)).status, 204);
  for (const agent of ["WhatsApp/2.24 A", "facebookexternalhit/1.1", "Mozilla/5.0 (compatible; Googlebot/2.1)", "Slackbot-LinkExpanding 1.0", ""]) {
    await event(token, "visit", { agent });
  }
  assert.equal((await event(token, "visit", { origin: "https://evil.example" })).status, 403);
  assert.equal((await event(token, "orders")).status, 400);
  assert.equal((await event("nope", "visit")).status, 204);
  await picture(token);
  await preview(token);
  const { shares, visits, make_yours } = await row(token);
  assert.deepEqual({ shares, visits, make_yours }, { shares: 1, visits: 2, make_yours: 1 });
});

test("the browser that made a link can remove it, which deletes the picture and stops the page", async () => {
  const { token, key } = await share();
  const other = await share();
  assert.equal((await remove(token, other.key)).status, 404);
  assert.equal((await remove(token, "")).status, 404);
  assert.equal((await remove(token, key, "https://evil.example")).status, 403);
  assert.equal((await picture(token)).status, 200);
  assert.equal((await remove(token, key)).status, 200);
  assert.equal((await remove(token, key)).status, 200);
  assert.equal(files.size, 1);
  assert.equal(await designs.findSharedDesign(token), null);
  assert.equal((await picture(token)).status, 404);
  assert.equal((await preview(token)).status, 404);
  await event(token, "visit");
  const saved = await row(token);
  assert.deepEqual([saved.removed_by, saved.picture_path, saved.visits], ["customer", null, 0]);
});

test("staff can switch sharing and remove any link, and customers can't", async () => {
  const { token } = await share();
  const { id } = await row(token);
  assert.equal((await form(actions.removeSharedDesignAction, { id })).ok, false);
  assert.equal((await form(actions.setSharingAction, { enabled: "false" })).ok, false);
  assert.equal((await picture(token)).status, 200);
  Object.assign(staff, { user: { id: randomUUID(), email: "staff@example.com" }, staff: true });
  assert.equal((await form(actions.removeSharedDesignAction, { id })).ok, true);
  assert.equal((await form(actions.removeSharedDesignAction, { id })).ok, false);
  assert.equal((await row(token)).removed_by, "staff");
  assert.equal(files.size, 0);
  assert.equal((await form(actions.setSharingAction, { enabled: "false" })).ok, true);
  assert.equal(await sql("select enabled||updated_by from public.shared_design_settings"), "falsestaff@example.com");
});

test("orders are linked to the shared page they came from, never to the buyer's own link", async () => {
  const mine = await share();
  const friend = await share();
  const [paid, own, cancelled, testOrder, unpaid] = await Promise.all([
    order(), order(), order({ status: "cancelled" }), order({ stripe_session_id: "cs_test_1" }), order({ status: "pending", paid_at: null }),
  ]);
  await designs.noteSharedDesignsOnOrder(paid, friend.token, [{ token: mine.token, key: mine.key }]);
  await designs.noteSharedDesignsOnOrder(own, mine.token, [{ token: mine.token, key: mine.key }]);
  for (const id of [cancelled, testOrder, unpaid]) await designs.noteSharedDesignsOnOrder(id, friend.token, null);
  for (const source of ["AAAAAAAAAAAA", { token: 1 }, "' or 1=1"]) await designs.noteSharedDesignsOnOrder(unpaid, source, "x");

  assert.equal(await sql(`select shared_design_id is null from public.orders where id='${own}'`), "t");
  assert.equal((await row(mine.token)).order_id, paid);
  const { rows, totals, total } = await designs.listSharedDesigns(null, 25, 0);
  assert.equal(total, 2);
  assert.equal(totals.orders, 1);
  assert.deepEqual(rows.map((item) => [item.token, item.orders, item.product_name]).sort(), [[friend.token, 1, "Tee"], [mine.token, 0, "Tee"]].sort());
  assert.equal((await designs.listSharedDesigns(friend.token, 25, 0)).rows.length, 1);
});

test("someone else's key can't tie a link to an order", async () => {
  const mine = await share();
  const id = await order();
  await designs.noteSharedDesignsOnOrder(id, null, [{ token: mine.token, key: "wrong" }, null, { token: mine.token }]);
  assert.equal((await row(mine.token)).order_id, null);
});

test("anonymising a customer deletes links they made signed in or before ordering", async () => {
  const email = "buyer@example.com";
  const customer = await sql(`insert into public.customers(email) values('${email}') returning id`, "postgres");
  Object.assign(staff, { user: { id: randomUUID(), email: "Buyer@Example.com", email_confirmed_at: "now" } });
  const signedIn = await share();
  staff.user = null;
  const guest = await share();
  const stranger = await share();
  assert.equal((await row(signedIn.token)).customer_id, customer);
  const id = await order({ customer_id: customer });
  await designs.noteSharedDesignsOnOrder(id, null, [guest]);
  assert.equal((await designs.getSharedDesignsByCustomer(customer, [id])).data.length, 2);

  await sql(`update public.customers set anonymised_at=now() where id='${customer}'`, "postgres");
  assert.equal((await picture(signedIn.token)).status, 404);
  assert.equal((await picture(guest.token)).status, 404);
  assert.equal((await picture(stranger.token)).status, 200);
  await sql("update storage.objects set created_at=now()-interval '2 hours'", "postgres");
  assert.deepEqual(await designs.sweepSharedDesigns(), { picturesDeleted: 2 });
  assert.equal(files.size, 1);
});

test("the sweep deletes links nobody used after a week and keeps the rest", async () => {
  const [unused, shared, opened] = [await share(), await share(), await share()];
  await event(shared.token, "share");
  await designs.markSharedDesignOpened((await row(opened.token)).id);
  await sql("update public.shared_designs set created_at=now()-interval '8 days'; update storage.objects set created_at=now()-interval '8 days'", "postgres");
  const fresh = await share();
  assert.deepEqual(await designs.sweepSharedDesigns(), { picturesDeleted: 1 });
  assert.equal((await picture(unused.token)).status, 404);
  assert.equal(files.size, 3);
  for (const { token } of [shared, opened, fresh]) assert.equal((await picture(token)).status, 200);
});

test("visitors can't read or change shared designs in the database", async () => {
  await share();
  for (const role of ["anon", "authenticated"]) {
    await assert.rejects(sql("select * from public.shared_designs", role), /permission denied/);
    await assert.rejects(sql("select public.count_shared_design('AAAAAAAAAAAA','share')", role), /permission denied/);
  }
  await assert.rejects(sql("update public.shared_designs set visits=99"), /permission denied/);
});

test("shared links are known to the site and hidden from error reports", () => {
  assert.equal(isKnownPath("/s/abcDEF123456"), true);
  assert.ok(!scrubUrl(`${ORIGIN}/s/abcDEF123456`).includes("abcDEF123456"));
  assert.equal(tokenFromLink(`${ORIGIN}/s/abcDEF123456?x=1`), "abcDEF123456");
  assert.equal(tokenFromLink("abcDEF123456"), "abcDEF123456");
  assert.equal(tokenFromLink("hello"), null);
});

test("the browser remembers the last shared page for one visit, and follows the cookie choice", () => {
  const [first, second] = ["abcDEF123456", "ghiJKL789012"];
  const visit = ({ consent = null, internal = false, storage = new Map() } = {}) => {
    const store = (map) => ({ getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: (key) => map.delete(key) });
    globalThis.window = { sessionStorage: store(storage), localStorage: store(new Map(internal ? [["me_internal", "1"]] : [])) };
    globalThis.document = { cookie: consent ? `me_consent=${consent}` : "" };
    const fresh = require("jiti")(__filename, { cache: false, requireCache: false, alias: { "posthog-js": stubs, "@": path.resolve(__dirname, "..") } });
    return { storage, ...fresh("../lib/analytics/sharedSource") };
  };
  try {
    const undecided = visit();
    undecided.rememberShared(first);
    undecided.rememberShared(second);
    undecided.rememberShared("not a token");
    assert.equal(undecided.sharedSource(), second);
    assert.equal(undecided.storage.size, 0);

    const accepted = visit({ consent: "accepted" });
    accepted.rememberShared(first);
    assert.equal(visit({ consent: "accepted", storage: accepted.storage }).sharedSource(), first);
    accepted.applySharedSourceConsent("rejected");
    assert.equal(accepted.storage.size, 0);
    assert.equal(accepted.sharedSource(), null);

    for (const options of [{ consent: "rejected" }, { internal: true }]) {
      const ignored = visit(options);
      ignored.rememberShared(first);
      assert.equal(ignored.sharedSource(), null);
      assert.equal(ignored.storage.size, 0);
    }
    assert.equal(visit({ consent: "accepted", storage: new Map([["me_shared", "<script>"]]) }).sharedSource(), null);
  } finally {
    delete globalThis.window;
    delete globalThis.document;
  }
});

test("another customer's checkout, export and erasure leave a signed-in owner's link alone", async () => {
  const owner = await sql("insert into public.customers(email) values('owner@example.com') returning id", "postgres");
  const buyer = await sql("insert into public.customers(email) values('other@example.com') returning id", "postgres");
  staff.user = { id: randomUUID(), email: "owner@example.com", email_confirmed_at: "now" };
  const link = await share();
  staff.user = null;
  const id = await order({ customer_id: buyer });
  await designs.noteSharedDesignsOnOrder(id, null, [link]);
  assert.equal((await row(link.token)).order_id, null);
  assert.equal((await row(link.token)).customer_id, owner);
  // A legacy association must also be ignored by both export and erasure.
  await sql(`update public.shared_designs set order_id='${id}' where token='${link.token}'`, "postgres");
  assert.deepEqual((await designs.getSharedDesignsByCustomer(buyer, [id])).data, []);
  await sql(`update public.customers set anonymised_at=now() where id='${buyer}'`, "postgres");
  assert.equal((await picture(link.token)).status, 200);
});

test("temporary storage failure keeps the original link and removal key usable", async () => {
  const link = await share();
  const original = globalThis.fetch;
  try {
    globalThis.fetch = (url, init) => String(url).includes("/storage/v1/")
      ? Promise.resolve(Response.json({ message: "temporary failure" }, { status: 503 }))
      : original(url, init);
    assert.equal((await picture(link.token)).status, 503);
  } finally {
    globalThis.fetch = original;
  }
  assert.equal((await picture(link.token)).status, 200);
  assert.equal((await remove(link.token, link.key)).status, 200);
});

test("a later checkout cannot attach historical browser links", () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  globalThis.window = { localStorage: storage, sessionStorage: storage };
  try {
    const links = load("../lib/sharedDesigns/ownLinks");
    const link = { token: "AAAAAAAAAAAA", key: "key", artwork: "car" };
    links.saveOwnLink(link);
    assert.equal(links.ownLinksForCheckout().ownSharedDesigns.length, 1);
    links.clearCheckoutLinks();
    assert.deepEqual(links.ownLinksForCheckout(), {});
    assert.equal(links.findOwnLink({ token: link.token }).key, link.key);
  } finally {
    delete globalThis.window;
  }
});
