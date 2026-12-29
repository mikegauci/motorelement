const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const sharp = require("sharp");
const { createDatabase } = require("./postgres.cjs");
const { startRestServer } = require("./postgrest.cjs");
const { jar } = require("./nextStubs.cjs");
const { runDeferred, deferred } = require("./nextServerStub.cjs");
const { session } = require("./authStub.cjs");
const { ARTWORK_RULE, SHOP_SCHEMA, STORAGE_SCHEMA } = require("./shopSchema.cjs");

const DATABASE_URL = "https://db.example";
const ORIGIN = "https://shop.example";
Object.assign(process.env, {
  GIFT_CARD_SECRET: "test-only-gift-card-secret-not-for-production",
  STRIPE_SECRET_KEY: "sk_test_fixture",
  STRIPE_WEBHOOK_SECRET: "whsec_fixture",
  MARKETING_UNSUBSCRIBE_SECRET: "test-only-unsubscribe-secret-not-for-production",
  RESEND_API_KEY: "re_fixture",
  ADMIN_ALERT_EMAIL: "owner@example.com",
  DESIGNER_EMAIL: "designer@example.com",
  SITE_URL: ORIGIN,
  NEXT_PUBLIC_SUPABASE_URL: DATABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-fixture",
  SUPABASE_SERVICE_ROLE_KEY: "service-fixture",
  PRINTIFY_API_KEY: "fixture",
  PRINTIFY_SHOP_ID: "1",
  PRINTIFY_DRY_RUN: "true",
});
for (const name of ["SUPABASE_SECRET_KEY", "NEXT_PUBLIC_POSTHOG_KEY", "VERCEL_ENV", "VERCEL", "ARTWORK_SIGNING_KEY"]) delete process.env[name];

const stubs = path.resolve(__dirname, "nextStubs.cjs");
const jiti = require("jiti")(__filename, {
  alias: {
    "next/server": path.resolve(__dirname, "nextServerStub.cjs"),
    "next/headers": stubs,
    "next/cache": stubs,
    "@/lib/supabase/server": path.resolve(__dirname, "sessionStub.cjs"),
    "@/lib/auth/admin": path.resolve(__dirname, "authStub.cjs"),
    "@/lib/shop/productSlugs": path.resolve(__dirname, "../../lib/shop/productSlugs.ts"),
    "@": path.resolve(__dirname, "../.."),
  },
});
const load = (file) => jiti(path.resolve(__dirname, "..", file));
require("./sessionStub.cjs").database.from = (table) => load("../lib/supabase/storage").requireServiceClient().from(table);
const { getStripe } = load("../lib/stripe/client");
const checkout = load("../app/api/checkout/route");
const stripeWebhook = load("../app/api/webhooks/stripe/route");
const listingRoute = load("../app/api/customers-corner/listing/route");
const { toCheckoutItem } = load("../lib/checkout/cartItem");

const db = createDatabase(`corner_${path.basename(require.main?.filename ?? "shop", ".cjs").replaceAll("-", "_")}`);
const { sql } = db;
const nativeFetch = globalThis.fetch;
const files = new Map();
const [TEE, POSTER] = [randomUUID(), randomUUID()];
const PHOTO = `${DATABASE_URL}/storage/v1/object/public/car-images/photo.png`;
const CHOICE = { brand: "toyota", model: "Supra MK4", year: "1994", first_name: "Sam Secret", instagram: "@Sams.Supra", product_types: ["apparel"], agreed: true };
const STAFF = { id: randomUUID(), email: "staff@example.com" };
const sessions = new Map();
const intents = new Map();

let rest;
const mails = [];
const disputes = [];
let ip = 0;
const faults = { storage: false };

const one = async (query) => JSON.parse(await sql(`select coalesce(json_agg(r), '[]') from (${query}) r`))[0];
const all = async (query) => JSON.parse(await sql(`select coalesce(json_agg(r), '[]') from (${query}) r`));
const fees = () => all("select * from public.customers_corner_fees order by created_at");
const liveListings = () => all("select * from public.customers_corner_listings where status='live'");
const mailTo = (address, pattern) => mails.filter((mail) => [mail.to].flat().includes(address) && pattern.test(mail.subject));
const switchShop = (enabled) => sql(`update public.customers_corner_settings set enabled=${enabled}`, "postgres");
const signIn = (email, extra = {}) =>
  Object.assign(session, { user: { id: randomUUID(), email, email_confirmed_at: "2026-01-01" }, staff: false, ...extra });
const signInStaff = () => signIn("staff@example.com", { staff: true });
const signOut = () => Object.assign(session, { user: null, staff: false });
const rested = () => sql("update public.customers_corner_fees set updated_at=now() - interval '5 minutes'", "postgres");

async function printFile() {
  const art = await sharp({ create: { width: 400, height: 260, channels: 4, background: { r: 220, g: 30, b: 30, alpha: 1 } } }).png().toBuffer();
  const file = await sharp({ create: { width: 790, height: 984, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: art, left: 195, top: 200 }])
    .png()
    .toBuffer();
  const name = `prints/2026-12-28/${randomUUID()}.png`;
  files.set(`artwork/${name}`, file);
  return `${DATABASE_URL}/storage/v1/object/public/artwork/${name}`;
}

const cartItem = (extra) => ({
  lineId: randomUUID(), productId: TEE, name: "Tee", type: "t-shirt", size: "M", color: "Black", price: 4000, quantity: 1, illustrationMode: "ai", artworkSide: "front", ...extra,
});
const designerItem = (extra) => cartItem({ illustrationMode: "designer", customerPhotoUrl: PHOTO, ...extra });

function send(route, method, url, body, headers = {}) {
  ip += 1;
  return route[method](
    new Request(`${ORIGIN}${url}`, {
      method,
      headers: { origin: ORIGIN, "content-type": "application/json", "x-forwarded-for": `10.4.${Math.floor(ip / 250)}.${ip % 250}`, ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    })
  );
}

const buy = async (items) => {
  const response = await send(checkout, "POST", "/api/checkout", { items: items.map(toCheckoutItem), shippingMethod: "standard", shippingCountry: "US" });
  const body = await response.json();
  return { status: response.status, body, orderId: body.orderId, open: sessions.get(body.url?.split("/").pop()) };
};

async function stripeEvent(type, object, id = `evt_${randomUUID()}`) {
  const payload = JSON.stringify({ id, object: "event", type, data: { object } });
  const signature = getStripe().webhooks.generateTestHeaderString({ payload, secret: "whsec_fixture" });
  assert.equal((await send(stripeWebhook, "POST", "/api/webhooks/stripe", payload, { "stripe-signature": signature })).status, 200);
}

async function pay(open, email = "sam@example.com", { settle = true, line1 = "1 Hidden Road" } = {}) {
  Object.assign(open, {
    status: "complete",
    payment_status: "paid",
    payment_intent: open.payment_intent ?? `pi_${randomUUID()}`,
    customer_details: { email, name: "Sam Secret" },
    collected_information: { shipping_details: { name: "Sam Secret", address: { line1, city: "Austin", state: "TX", postal_code: "78701", country: "US" } } },
  });
  if (!intents.has(open.payment_intent)) {
    intents.set(open.payment_intent, { status: "succeeded", amount: open.amount_total, currency: "usd", latest_charge: { id: `ch_${open.id}`, amount: open.amount_total, amount_refunded: 0, currency: "usd", metadata: open.metadata } });
  }
  await stripeEvent("checkout.session.completed", { ...open, params: undefined, object: "checkout.session" });
  if (settle) await runDeferred();
}

const sell = async (items, email) => {
  const made = await buy(items);
  assert.equal(made.status, 200, JSON.stringify(made.body));
  await pay(made.open, email);
  return made;
};
const listFromAccount = async (body) => {
  const response = await send(listingRoute, "POST", "/api/customers-corner/listing", { agreed: true, details: null, ...body });
  const data = await response.json();
  return { status: response.status, error: data.error, open: sessions.get(data.url?.split("/").pop()) };
};
const { product_types: _types, agreed: _agreed, ...DETAILS } = CHOICE;
const takeDown = (listingId) => send(listingRoute, "DELETE", "/api/customers-corner/listing", { listingId });
const itemOf = (orderId) => one(`select * from public.order_items where order_id='${orderId}'`);
const form = (values) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.append(key, value);
  return data;
};

async function storage(url, init) {
  const [, bucket, name] = /\/object\/(?:public\/)?([^/]+)\/?(.*)$/.exec(decodeURIComponent(url.pathname));
  const method = init.method ?? "GET";
  if (method === "DELETE") {
    for (const file of JSON.parse(init.body).prefixes) files.delete(`${bucket}/${file}`);
    return Response.json([]);
  }
  if (method === "POST" && bucket === "sign") return Response.json({ signedURL: `/object/sign/${name}?token=t` });
  if (method === "POST") {
    files.set(`${bucket}/${name}`, Buffer.from(await new Response(init.body).arrayBuffer()));
    return Response.json({ Id: randomUUID(), Key: name });
  }
  if (faults.storage) return Response.json({ message: "Down" }, { status: 503 });
  const file = files.get(`${bucket}/${name}`);
  return file ? new Response(file) : Response.json({ message: "Object not found" }, { status: 400 });
}

test.before(async () => {
  await db.setup(`${SHOP_SCHEMA}${STORAGE_SCHEMA}${ARTWORK_RULE}
    create table public.print_areas(id uuid primary key default gen_random_uuid(), product_id uuid, position text, color text,
      x numeric default 0.5, y numeric default 0.5, scale numeric default 1, angle numeric default 0, updated_at timestamptz default now());
    create table public.generated_car_images(id uuid primary key default gen_random_uuid(), tags jsonb);
    insert into public.products(id,slug,name,type) values('${TEE}','tee','Tee','t-shirt'),('${POSTER}','poster','Poster','poster');
    insert into public.product_variants(product_id,size,color,price) values('${TEE}','M','Black',4000),('${TEE}','L','Black',4000),('${POSTER}','12×18','Black',2800);`);
  for (const file of ["20261225100526_gift_card_balances", "20261225104923_gift_card_purchases", "20261225174708_gift_card_spending", "20261225190403_gift_card_send_time", "20261225215714_refer_a_friend", "20261226081050_creator_applications", "20261226101010_creator_clicks", "20261226120000_creator_commissions", "20261227190000_customers_corner_listings", "20261228120000_customers_corner_fees", "20261228170000_customers_corner_commission", "20261228190000_buy_listed_designs", "20261229012931_publish_corner_fee"]) db.migrate(`${file}.sql`);
  await sql(`create view public.customer_summaries as select c.*, 0 as order_count, 0 as total_spent from public.customers c;
    grant select on public.customer_summaries to service_role;
    create function public.anonymise_customer(p_customer_id uuid, p_admin text) returns void language sql security definer as
      $$ update public.customers set anonymised_at=now(), email='gone+' || id || '@invalid', name='' where id=p_customer_id $$;`, "postgres");
  rest = await startRestServer(sql);
  globalThis.fetch = async (target, init = {}) => {
    const url = String(target instanceof Request ? target.url : target.href ?? target);
    if (url.startsWith(`${DATABASE_URL}/storage/`)) return storage(new URL(url), init);
    if (url.startsWith(DATABASE_URL)) return nativeFetch(url.replace(DATABASE_URL, rest.url), init);
    if (url.startsWith("https://api.printify.com/") && (init.method ?? "GET") === "GET") {
      return Response.json({ blueprint_id: 1, print_provider_id: 2, variants: [{ id: 1, placeholders: [{ position: "front", width: 3600, height: 4800 }] }] });
    }
    assert.ok(url.startsWith("https://api.resend.com/"), `Unexpected request: ${url}`);
    const mail = JSON.parse(init.body);
    const key = new Headers(init.headers).get("idempotency-key");
    if (!key || !mails.some((sent) => sent.key === key)) mails.push({ ...mail, key });
    return Response.json({ id: randomUUID() });
  };
  const stripe = getStripe();
  stripe.checkout.sessions.create = async (params) => {
    const id = `cs_test_${randomUUID().replaceAll("-", "")}`;
    const items = params.line_items.reduce((sum, line) => sum + line.price_data.unit_amount * line.quantity, 0);
    const open = {
      id, params, url: `https://checkout.stripe.com/c/${id}`, status: "open", metadata: params.metadata, payment_status: "unpaid", currency: "usd", livemode: false,
      amount_total: items + (params.shipping_options?.[0].shipping_rate_data.fixed_amount.amount ?? 0), total_details: { amount_discount: 0 }, discounts: [],
    };
    sessions.set(id, open);
    return open;
  };
  stripe.checkout.sessions.retrieve = async (id) => structuredClone({ ...sessions.get(id), params: undefined });
  stripe.checkout.sessions.expire = async (id) => Object.assign(sessions.get(id), { status: "expired" });
  stripe.paymentIntents.retrieve = async (id) => intents.get(id) ?? { status: "succeeded" };
  stripe.charges.retrieve = async (id) => ({ id, metadata: {} });
  stripe.disputes.list = async ({ charge }) => ({ data: disputes.filter((entry) => entry.charge === charge) });
  stripe.refunds.create = async (params) => {
    intents.get(params.payment_intent).latest_charge.amount_refunded += params.amount;
    return { id: `re_${randomUUID()}`, amount: params.amount };
  };
});

test.beforeEach(async () => {
  jar.clear();
  mails.length = 0;
  disputes.length = 0;
  files.clear();
  deferred.length = 0;
  faults.storage = false;
  signInStaff();
  delete process.env.VERCEL_ENV;
  await sql(`truncate public.customers_corner_owners cascade; delete from public.customers_corner_listings; delete from public.orders; delete from public.customers;
    update public.customers_corner_settings set enabled=false, payout_list_sent_on=null; update public.gift_card_settings set spending_enabled=false`, "postgres");
});

test.after(() => {
  globalThis.fetch = nativeFetch;
  rest?.close();
  db.drop();
});

module.exports = { CHOICE, DETAILS, ORIGIN, STAFF, TEE, all, buy, cartItem, designerItem, disputes, fees, faults, form, itemOf, jar, listFromAccount, listingRoute, liveListings, load, mailTo, mails, one, pay, printFile, rested, sell, send, session, sessions, intents, signIn, signInStaff, signOut, sql, stripeEvent, switchShop, takeDown, toCheckoutItem, runDeferred };
