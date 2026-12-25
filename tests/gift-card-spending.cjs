const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { createDatabase } = require("./support/postgres.cjs");
const { startRestServer } = require("./support/postgrest.cjs");
const { jar } = require("./support/nextStubs.cjs");

const DATABASE_URL = "https://db.example";
Object.assign(process.env, {
  GIFT_CARD_SECRET: "test-only-gift-card-secret-not-for-production",
  STRIPE_SECRET_KEY: "sk_test_fixture",
  STRIPE_WEBHOOK_SECRET: "whsec_fixture",
  RESEND_API_KEY: "re_fixture",
  ADMIN_ALERT_EMAIL: "owner@example.com",
  DESIGNER_EMAIL: "designer@example.com",
  SITE_URL: "https://shop.example",
  NEXT_PUBLIC_SUPABASE_URL: DATABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture",
  SUPABASE_SERVICE_ROLE_KEY: "fixture",
  PRINTIFY_API_KEY: "fixture",
  PRINTIFY_SHOP_ID: "1",
  PRINTIFY_DRY_RUN: "true",
});
for (const name of ["SUPABASE_SECRET_KEY", "NEXT_PUBLIC_POSTHOG_KEY", "VERCEL_ENV", "VERCEL"]) delete process.env[name];

const stubs = path.resolve(__dirname, "support/nextStubs.cjs");
const load = require("jiti")(__filename, {
  alias: {
    "next/headers": stubs,
    "next/cache": stubs,
    "@/lib/shop/productSlugs": path.resolve(__dirname, "../lib/shop/productSlugs.ts"),
    "@": path.resolve(__dirname, ".."),
  },
});
const { getStripe } = load("../lib/stripe/client");
const balance = load("../lib/giftCards/balance");
const codes = load("../lib/giftCards/codes");
const sales = load("../lib/giftCards/sales");
const { planGiftCardPayment } = load("../lib/giftCards/cart");
const { readWallet } = load("../lib/giftCards/wallet");
const { sweepGiftCardHolds } = load("../lib/giftCards/orderPayments");
const { refundOrder, cancelOrder, canRefundOrder } = load("../lib/orders/adminOperations");
const { getOrderById } = load("../lib/supabase/queries/orders");
const { orderProfit } = load("../lib/orders/profit");
const checkout = load("../app/api/checkout/route");
const cart = load("../app/api/cart/gift-cards/route");
const webhook = load("../app/api/webhooks/stripe/route");

const db = createDatabase("gift_card_spending");
const { sql } = db;
const nativeFetch = globalThis.fetch;
const realNow = Date.now;
const admin = { email: "staff@example.com" };
const TEE = randomUUID();
const HOODIE = randomUUID();
const PHOTO = `${DATABASE_URL}/storage/v1/object/public/car-images/photo.png`;
const WALLET = "me_gift_cards";
const SAVED_CODE = load("../lib/conversion/savedCode").SAVED_CODE_COOKIE;

let rest;
let mails = [];
let ip = 0;
const sessions = new Map();
const coupons = new Map();
let promotions = [];
const intents = new Map();
let disputes = [];
const charges = new Map();
let refunds = [];
let createFails = false;
let refundFails = false;

const json = async (query) => JSON.parse(await sql(`select coalesce(json_agg(r), '[]') from (${query}) r`));
const cardRow = async (id) => (await json(`select * from public.gift_cards where id='${id}'`))[0];
const orderRow = async (id) => (await json(`select * from public.orders where id='${id}'`))[0];
const events = async (id) => (await json(`select type from public.order_events where order_id='${id}'`)).map((row) => row.type);
const alerts = (pattern) => mails.filter((mail) => [mail.to].flat().includes("owner@example.com") && pattern.test(mail.subject));
const mailTo = (address) => mails.filter((mail) => [mail.to].flat().includes(address));

const item = (changes = {}) => ({
  productId: TEE,
  size: "M",
  color: "Black",
  quantity: 1,
  illustrationMode: "designer",
  designer: { artworkSide: "front", customerPhotoUrl: PHOTO },
  ...changes,
});
const bundle = () => [item(), item({ productId: HOODIE, kind: "bundle", bundleSourceRef: PHOTO })];

async function issue(amount, { kind = "gift_card", expires = "null", testMode = true } = {}) {
  const code = codes.generateGiftCardCode();
  const row = (
    await json(
      `select * from public.issue_gift_card('${randomUUID()}','${codes.hashGiftCardCode(code)}','${codes.encryptGiftCardCode(code)}','${code.slice(-4)}','${kind}','admin',${amount},${expires})`
    )
  )[0];
  const purchaseId = randomUUID();
  if (testMode) {
    await sql(
      `insert into public.gift_card_purchases(id,status,amount,gift_card_id,test_mode,recipient_name,recipient_email,sender_name,buyer_email,paid_at)
       values('${purchaseId}','paid',${Math.min(Math.max(amount, 1000), 25000)},'${row.id}',true,'Sam','sam@example.com','Alex','buyer@example.com',now())`,
      "postgres"
    );
  }
  return { id: row.id, code, purchaseId };
}

function send(route, url, body, headers = {}) {
  return route.POST(
    new Request(`https://shop.example${url}`, {
      method: "POST",
      headers: { origin: "https://shop.example", "content-type": "application/json", "x-forwarded-for": `10.1.${Math.floor(ip / 250)}.${(ip += 1) % 250}`, ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    })
  );
}

function keepCookies(response) {
  for (const cookie of response.headers.getSetCookie()) {
    const [pair, ...attributes] = cookie.split("; ");
    const [name, value] = [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)];
    if (!value || attributes.some((entry) => entry.startsWith("Expires=Thu, 01 Jan 1970"))) jar.delete(name);
    else jar.set(name, decodeURIComponent(value));
  }
}

async function call(route, url, body) {
  const response = await send(route, url, body);
  keepCookies(response);
  return { status: response.status, body: await response.json() };
}

const quote = (change, items = [item()], shippingMethod = "standard") =>
  call(cart, "/api/cart/gift-cards", { items, shippingMethod, change });
const add = (card, items, shippingMethod) => quote({ type: "add", code: card.code }, items, shippingMethod);

async function start(giftCardTotal, items = [item()], shippingMethod = "standard") {
  const result = await call(checkout, "/api/checkout", { items, shippingMethod, ...(giftCardTotal !== undefined && { giftCardTotal }) });
  return { ...result, session: sessions.get(result.body.url?.split("/").pop()), orderId: result.body.orderId };
}

async function startWith(cards, items = [item()], shippingMethod = "standard") {
  let result;
  for (const card of cards) result = await add(card, items, shippingMethod);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const started = await start(result.body.quote.due, items, shippingMethod);
  assert.equal(started.status, 200, JSON.stringify(started.body));
  return { ...started, quote: result.body.quote };
}

function stripeEvent(type, object, id = `evt_${randomUUID()}`) {
  const payload = JSON.stringify({ id, object: "event", type, data: { object } });
  const signature = getStripe().webhooks.generateTestHeaderString({ payload, secret: "whsec_fixture" });
  return send(webhook, "/api/webhooks/stripe", payload, { "stripe-signature": signature });
}

const completed = (session, id) => stripeEvent("checkout.session.completed", { id: session.id, object: "checkout.session" }, id);

async function pay(session, { email = `buyer-${randomUUID()}@example.com`, id } = {}) {
  const free = session.amount_total === 0;
  Object.assign(session, {
    status: "complete",
    payment_status: free ? "no_payment_required" : "paid",
    payment_intent: free ? null : session.payment_intent ?? `pi_${randomUUID()}`,
    customer_details: { email, name: "Alex Buyer" },
    collected_information: { shipping_details: { name: "Alex Buyer", address: { line1: "1 Main St", city: "Austin", state: "TX", postal_code: "78701", country: "US" } } },
  });
  if (!free) intents.set(session.payment_intent, { status: "succeeded", amount: session.amount_total, currency: "usd", latest_charge: { id: `ch_${session.id}`, amount: session.amount_total, amount_refunded: 0, currency: "usd" } });
  return completed(session, id);
}

async function expire(session) {
  session.status = "expired";
  return stripeEvent("checkout.session.expired", { ...session, object: "checkout.session", params: undefined });
}

async function assertBalance(card, total, held = 0) {
  const row = await cardRow(card.id);
  assert.deepEqual([row.balance, row.held], [total, held]);
}

function sessionTotal(params) {
  const items = params.line_items.reduce((sum, line) => sum + line.price_data.unit_amount * line.quantity, 0);
  const off = (params.discounts ?? []).reduce((sum, entry) => {
    if (entry.coupon) return sum + coupons.get(entry.coupon).amount_off;
    return sum + Math.round((items * promotions.find((code) => code.id === entry.promotion_code).promotion.coupon.percent_off) / 100);
  }, 0);
  assert.ok(off <= items, "The coupon is larger than the products");
  return items - off + params.shipping_options[0].shipping_rate_data.fixed_amount.amount;
}

function promotion(code, changes = {}) {
  const entry = {
    id: `promo_${randomUUID()}`,
    code,
    active: true,
    expires_at: null,
    customer: null,
    max_redemptions: null,
    times_redeemed: 0,
    restrictions: { first_time_transaction: false, minimum_amount: null, minimum_amount_currency: null },
    ...changes,
    promotion: { type: "coupon", coupon: { id: "co", valid: true, percent_off: 20, amount_off: null, currency: null, max_redemptions: null, times_redeemed: 0, ...changes.coupon } },
  };
  promotions.push(entry);
  return entry;
}

test.before(async () => {
  await db.setup(`
    create table public.customers(id uuid primary key default gen_random_uuid(), email text unique,
      name text not null default '', anonymised_at timestamptz);
    create table public.orders(id uuid primary key default gen_random_uuid(), order_number integer generated by default as identity,
      status text not null default 'pending', channel text not null default 'web', external_order_id text,
      total integer not null, amount_discount integer not null default 0, amount_shipping integer not null default 0,
      amount_refunded integer not null default 0, discount_code text, shipping_method text not null default 'standard',
      customer_id uuid references public.customers(id), customer_email text, marketing_opt_in boolean not null default false,
      stripe_payment_id text, stripe_session_id text, printify_order_id text, printify_status text, printify_status_at timestamptz,
      payment_fee integer, printify_cost integer, printify_shipping integer, channel_revenue integer, channel_fees integer,
      offer_parent_id uuid, offer_stage text, offer_terms jsonb, combined_shipping boolean not null default false,
      has_combined_shipping boolean not null default false, shipping_address jsonb, shipments jsonb not null default '[]',
      tracking_carrier text, tracking_number text, tracking_url text, shipped_at timestamptz, delivered_at timestamptz,
      paid_at timestamptz, created_at timestamptz not null default now());
    create table public.order_items(id uuid primary key default gen_random_uuid(), order_id uuid references public.orders(id) on delete cascade,
      product_id uuid, quantity integer, size text, color text, price integer, addons_total integer,
      line_total integer generated always as (price * quantity + addons_total) stored, unit_cost integer,
      printify_product_id text, printify_variant_id integer, illustration_mode text, front_artwork_url text, back_artwork_url text,
      download_artwork boolean, include_source_files boolean, designer_priority boolean, customers_corner_opt_in boolean,
      generated_car_image_id uuid, artwork_approved_at timestamptz, artwork_approved_by text, customization jsonb);
    create table public.order_events(id uuid primary key default gen_random_uuid(), order_id uuid, type text, message text,
      data jsonb, stripe_event_id text, printify_event_id text, created_at timestamptz not null default now());
    create table public.order_emails(id uuid primary key default gen_random_uuid(), order_id uuid, type text, recipient text, status text,
      error text, attempts integer not null default 1, resend_id text, sent_at timestamptz, updated_at timestamptz not null default now(),
      created_at timestamptz not null default now(), unique(order_id, type));
    create table public.marketing_emails(id uuid primary key default gen_random_uuid(), email text, flow text, status text, skip_reason text, updated_at timestamptz);
    create table public.saved_designs(id uuid primary key default gen_random_uuid(), email text, purchased_at timestamptz);
    create table public.offer_settings(id integer primary key, data jsonb);
    create table public.products(id uuid primary key, slug text, name text, type text, base_price integer default 0, printify_blueprint_id text default 'bp',
      active boolean default true, visibility text default 'public', thumbnail_url text, description text, sort_order integer default 1,
      printify_synced_at timestamptz, etsy_listing_ids text[]);
    create table public.product_variants(id uuid primary key default gen_random_uuid(), product_id uuid, title text, size text, color text, color_hex text,
      price integer, cost integer, enabled boolean default true, available boolean default true, printify_removed boolean default false,
      printify_product_id text default 'pp', printify_variant_id integer default 1, sort_order integer default 1, synced_at timestamptz);
    create table public.product_drops(product_id uuid primary key, source_product_id uuid, available_from timestamptz, available_until timestamptz,
      stock_cap integer, background_url text, background_label text);
    create table public.stripe_events(id text primary key, type text, received_at timestamptz not null default now(), processed_at timestamptz);
    insert into public.products(id,slug,name,type) values('${TEE}','tee','Tee','t-shirt'),('${HOODIE}','hoodie','Hoodie','hoodie');
    insert into public.product_variants(product_id,size,color,price) values('${TEE}','M','Black',3000),('${HOODIE}','M','Black',6000);`);
  for (const file of ["20261225100526_gift_card_balances", "20261225104923_gift_card_purchases", "20261225174708_gift_card_spending", "20261225190403_gift_card_send_time"]) db.migrate(`${file}.sql`);
  rest = await startRestServer(sql);

  globalThis.fetch = async (target, init) => {
    const url = String(target instanceof Request ? target.url : target);
    if (url.startsWith(DATABASE_URL)) return nativeFetch(url.replace(DATABASE_URL, rest.url), init);
    assert.ok(url.startsWith("https://api.resend.com/emails"), `Unexpected request: ${url}`);
    mails.push(JSON.parse(init.body));
    return Response.json({ id: randomUUID() });
  };

  const stripe = getStripe();
  stripe.coupons.create = async (params) => {
    assert.ok(!coupons.has(params.id));
    coupons.set(params.id, params);
    return params;
  };
  stripe.coupons.del = async (id) => {
    if (!coupons.delete(id)) throw new Error("No such coupon");
  };
  stripe.checkout.sessions.create = async (params) => {
    if (createFails) throw new Error("Stripe is down");
    const id = `cs_test_${randomUUID()}`;
    const total = sessionTotal(params);
    assert.ok(total === 0 || total >= 100, `Stripe would refuse a total of ${total}`);
    const session = { id, object: "checkout.session", params, url: `https://checkout.stripe.com/c/${id}`, status: "open", metadata: params.metadata, payment_status: "unpaid", livemode: false, currency: "usd", amount_total: total, total_details: { amount_discount: 0 } };
    sessions.set(id, session);
    return session;
  };
  stripe.checkout.sessions.retrieve = async (id) => structuredClone({ ...sessions.get(id), params: undefined });
  stripe.checkout.sessions.expire = async (id) => {
    const session = sessions.get(id);
    if (session.status !== "open") throw new Error("Session is not open");
    session.status = "expired";
    return structuredClone({ ...session, params: undefined });
  };
  stripe.promotionCodes.list = async ({ code }) => ({ data: promotions.filter((entry) => entry.active && entry.code === code) });
  stripe.promotionCodes.retrieve = async (id) => promotions.find((entry) => entry.id === id);
  stripe.promotionCodes.update = async (id, change) => Object.assign(promotions.find((entry) => entry.id === id), change);
  stripe.paymentIntents.retrieve = async (id) => intents.get(id);
  stripe.refunds.create = async (params, { idempotencyKey }) => {
    if (refundFails) throw new Error("Card network error");
    const repeat = refunds.find((entry) => entry.idempotencyKey === idempotencyKey);
    if (repeat) return repeat;
    const charge = intents.get(params.payment_intent).latest_charge;
    assert.ok(charge.amount_refunded + params.amount <= charge.amount, "Refund is larger than the charge");
    charge.amount_refunded += params.amount;
    const refund = { id: `re_${randomUUID()}`, amount: params.amount, idempotencyKey };
    refunds.push(refund);
    return refund;
  };
  stripe.charges.retrieve = async (id) => charges.get(id);
  stripe.disputes.list = async ({ charge }) => ({ data: disputes.filter((entry) => entry.charge === charge) });
});

test.beforeEach(async () => {
  jar.clear();
  coupons.clear();
  mails = [];
  promotions = [];
  refunds = [];
  createFails = false;
  refundFails = false;
  process.env.STRIPE_SECRET_KEY = "sk_test_fixture";
  await sales.setGiftCardSpending(true, "staff@example.com");
});

test.after(() => {
  globalThis.fetch = nativeFetch;
  rest?.close();
  db.drop();
});

test("a checkout without a gift card is built exactly as before", async () => {
  for (const on of [true, false]) {
    await sales.setGiftCardSpending(on, "staff@example.com");
    const { status, session, orderId } = await start();
    assert.equal(status, 200);
    const { params } = session;
    assert.equal(params.allow_promotion_codes, true);
    for (const key of ["discounts", "adaptive_pricing", "customer_email"]) assert.equal(params[key], undefined);
    assert.deepEqual(params.after_expiration, { recovery: { enabled: true, allow_promotion_codes: true } });
    assert.ok(Math.abs(params.expires_at - Date.now() / 1000 - 3600) < 30);
    assert.equal(params.shipping_options[0].shipping_rate_data.display_name, "Standard shipping");
    assert.equal(params.shipping_options[0].shipping_rate_data.fixed_amount.amount, 599);
    session.total_details = { amount_discount: 0 };
    assert.equal((await pay(session)).status, 200);
    const order = await orderRow(orderId);
    assert.deepEqual([order.status, order.gift_card_amount, order.amount_discount, order.promotion_code_id], ["awaiting_artwork", 0, 0, null]);
    assert.equal(jar.has(WALLET), false);
  }
  assert.equal(await sql("select count(*) from public.gift_card_holds"), "0");
});

test("a card bigger than the order pays for everything, and the rest stays on it", async () => {
  const card = await issue(50000);
  const { session, orderId, quote: q } = await startWith([card]);
  assert.equal(q.due, 0);
  assert.equal(q.giftCardAmount, q.subtotal + 599);
  assert.equal(session.amount_total, 0);
  await assertBalance(card, 50000, q.giftCardAmount);
  assert.equal((await pay(session, { email: "zero@example.com" })).status, 200);
  await assertBalance(card, 50000 - q.giftCardAmount);

  const order = await orderRow(orderId);
  assert.deepEqual([order.status, order.stripe_payment_id, order.total, order.gift_card_amount], ["awaiting_artwork", null, q.giftCardAmount, q.giftCardAmount]);
  const confirmation = mailTo("zero@example.com");
  assert.equal(confirmation.length, 1);
  assert.ok(confirmation[0].html.includes("Paid with gift card") && confirmation[0].text.includes("Paid by card: $0.00"));
  assert.equal(mailTo("designer@example.com").length, 1);
  const [alert] = alerts(/New order/);
  assert.ok(alert.text.includes("Gift card"));
  assert.ok(!JSON.stringify(mails).includes(card.code));
  assert.equal(coupons.size, 0);
});

test("a small card pays part, products first, and Stripe charges the rest", async () => {
  const card = await issue(1000);
  const { session, orderId, quote: q } = await startWith([card]);
  assert.equal(session.amount_total, q.subtotal + 599 - 1000);
  assert.equal(session.params.shipping_options[0].shipping_rate_data.fixed_amount.amount, 599);
  assert.deepEqual(session.params.adaptive_pricing, { enabled: false });
  assert.equal(session.params.after_expiration, undefined);
  assert.equal(session.params.allow_promotion_codes, undefined);
  await pay(session);
  await assertBalance(card, 0);
  const row = await orderRow(orderId);
  assert.deepEqual([row.gift_card_amount, row.amount_discount, row.total], [1000, 0, q.subtotal + 599]);
  const profit = orderProfit({ ...row, order_items: [], payment_fee: 100 });
  assert.equal(profit.revenue, q.subtotal + 599);
});

test("a gift card reaches shipping only after the products are covered", async () => {
  const full = (await add(await issue(100000), [item()], "express")).body.quote;
  jar.clear();
  const card = await issue(full.subtotal + 300);
  const { session, quote: q } = await startWith([card], [item()], "express");
  assert.equal(q.shipping, 1299);
  assert.equal(session.amount_total, 999);
  const rate = session.params.shipping_options[0].shipping_rate_data;
  assert.equal(rate.fixed_amount.amount, 999);
  assert.ok(rate.display_name.includes("gift card applied"));
});

test("the amount left to pay is never below what Stripe accepts", () => {
  for (let available = 0; available <= 3700; available += 1) {
    const plan = planGiftCardPayment({ items: 3000, shipping: 599, available });
    assert.ok(plan.due === 0 || plan.due >= 100, String(available));
    assert.equal(plan.amount + plan.due, 3599);
    assert.equal(plan.onItems + plan.onShipping, plan.amount);
    assert.ok(plan.onItems <= 3000 && plan.onShipping <= 599 && plan.amount <= available);
  }
});

test("the discount comes off first, then the gift card", async () => {
  const code = promotion("SAVE20", { max_redemptions: 5 });
  const card = await issue(1000);
  await add(card);
  const { body } = await quote({ type: "discount", code: "save20" });
  const { subtotal, discount, due } = body.quote;
  assert.deepEqual(discount, { code: "SAVE20", amount: Math.round(subtotal * 0.2) });
  assert.equal(due, subtotal - discount.amount + 599 - 1000);
  const { session, orderId } = await start(due);
  assert.equal(session.amount_total, due);
  await pay(session);
  const row = await orderRow(orderId);
  assert.deepEqual([row.amount_discount, row.discount_code, row.gift_card_amount, row.promotion_code_id], [discount.amount, "SAVE20", 1000, code.id]);
  assert.equal(code.active, true);
});

test("a code's limits are honoured and our uses count", async () => {
  const code = promotion("ONCE", { max_redemptions: 1 });
  promotion("BIG", { restrictions: { first_time_transaction: false, minimum_amount: 90000, minimum_amount_currency: "usd" } });
  promotion("OLD", { expires_at: Math.floor(Date.now() / 1000) - 5 });
  const [a, b] = [await issue(1000), await issue(1000)];
  await add(a);
  for (const bad of ["BIG", "OLD", "NOPE", "a b"]) assert.equal((await quote({ type: "discount", code: bad })).status, 400, bad);
  const { body } = await quote({ type: "discount", code: "ONCE" });
  const first = await start(body.quote.due);
  assert.equal(first.status, 200);

  const firstJar = new Map(jar);
  jar.clear();
  await add(b);
  assert.equal((await quote({ type: "discount", code: "ONCE" })).status, 400);
  jar.clear();
  for (const [name, value] of firstJar) jar.set(name, value);
  await pay(first.session);
  assert.equal(code.active, false);
});

test("a first-order code needs an email, checks past orders and fixes that email", async () => {
  promotion("WELCOME", { restrictions: { first_time_transaction: true, minimum_amount: null, minimum_amount_currency: null } });
  await sql("insert into public.orders(total,status,customer_email,paid_at) values(100,'paid','Old@example.com',now())");
  await add(await issue(1000));
  const asked = await quote({ type: "discount", code: "WELCOME" });
  assert.deepEqual([asked.status, asked.body.quote.needsEmail, asked.body.quote.discount], [200, true, null]);
  assert.equal((await quote({ type: "email", email: "nope" })).status, 400);
  assert.equal((await quote({ type: "email", email: "OLD@example.com" })).status, 400);
  const fresh = await quote({ type: "email", email: "New@example.com" });
  assert.equal(fresh.body.quote.discount.code, "WELCOME");
  const { session } = await start(fresh.body.quote.due);
  assert.equal(session.params.customer_email, "new@example.com");
});

test("a bundle and a code don't stack, and the better one wins", async () => {
  promotion("SMALL", { coupon: { percent_off: 1 } });
  promotion("HALF", { coupon: { percent_off: 50 } });
  const bundled = (await add(await issue(1000), bundle())).body.quote;
  const small = (await quote({ type: "discount", code: "SMALL" }, bundle())).body.quote;
  assert.equal(small.discount, null);
  assert.equal(small.due, bundled.due);
  const half = (await quote({ type: "discount", code: "HALF" }, bundle())).body.quote;
  assert.ok(half.subtotal > bundled.subtotal && half.due < bundled.due);
  assert.equal((await start(half.due, bundle())).session.amount_total, half.due);
});

test("a saved code moves into the gift card checkout", async () => {
  promotion("THANKS-ABC234");
  jar.set(SAVED_CODE, "THANKS-ABC234");
  const { body } = await add(await issue(1000));
  assert.equal(body.quote.discount.code, "THANKS-ABC234");
  assert.equal((await quote({ type: "remove-discount" })).body.quote.discount, null);
});

test("two tabs can't spend the same money", async () => {
  const card = await issue(2000);
  await add(card);
  const wallet = jar.get(WALLET);
  const due = (await quote()).body.quote.due;
  const results = [];
  for (let tab = 0; tab < 2; tab += 1) {
    jar.set(WALLET, wallet);
    results.push(send(checkout, "/api/checkout", { items: [item()], giftCardTotal: due }));
  }
  const statuses = (await Promise.all(results)).map((response) => response.status).sort();
  assert.deepEqual(statuses, [200, 409]);
  await assertBalance(card, 2000, 2000);
  jar.clear();
  assert.match((await add(card)).body.error, /another checkout/);
});

test("going back and starting again replaces the first checkout", async () => {
  const card = await issue(2000);
  const first = await startWith([card]);
  const again = (await quote()).body.quote;
  assert.equal(again.due, first.quote.due);
  const second = await start(again.due);
  assert.equal(second.status, 200);
  assert.equal(first.session.status, "expired");
  assert.equal((await orderRow(first.orderId)).status, "expired");
  await assertBalance(card, 2000, 2000);
});

test("removing the card frees its balance and closes the checkout", async () => {
  const card = await issue(2000);
  const { session } = await startWith([card]);
  const { body } = await quote({ type: "remove", cardId: card.id });
  assert.equal(body.quote, null);
  assert.equal(jar.has(WALLET), false);
  assert.equal(session.status, "expired");
  await assertBalance(card, 2000);
});

test("an expired checkout or a failed payment releases the hold, however often it is reported", async () => {
  const card = await issue(2000);
  const first = await startWith([card]);
  for (let i = 0; i < 2; i += 1) assert.equal((await expire(first.session)).status, 200);
  await assertBalance(card, 2000);
  assert.equal((await orderRow(first.orderId)).status, "expired");
  assert.equal(coupons.size, 0);

  jar.clear();
  const second = await startWith([card]);
  Object.assign(second.session, { status: "complete", payment_intent: "pi_delayed", payment_status: "unpaid" });
  assert.equal((await completed(second.session)).status, 200);
  await assertBalance(card, 2000, 2000);
  await stripeEvent("checkout.session.async_payment_failed", { ...second.session, params: undefined });
  await assertBalance(card, 2000);
  assert.equal((await orderRow(second.orderId)).status, "cancelled");
});

test("a delayed payment that succeeds spends the card once", async () => {
  const card = await issue(2000);
  const { session, orderId } = await startWith([card]);
  Object.assign(session, { status: "complete", payment_status: "unpaid" });
  await completed(session);
  assert.equal((await orderRow(orderId)).status, "pending");
  await pay(session, { id: "evt_delayed" });
  await stripeEvent("checkout.session.async_payment_succeeded", { id: session.id, object: "checkout.session" });
  await Promise.all([completed(session), completed(session), pay(session, { id: "evt_delayed" })]);
  await assertBalance(card, 0);
  assert.equal(alerts(/New order/).length, 1);
  await expire({ ...session });
  await assertBalance(card, 0);
  assert.equal((await orderRow(orderId)).status, "awaiting_artwork");
});

test("a payment after the hold was released takes the balance again if it is there", async () => {
  const card = await issue(2000);
  const { session, orderId } = await startWith([card]);
  await expire(session);
  await assertBalance(card, 2000);
  await pay(session);
  await assertBalance(card, 0);
  assert.equal((await orderRow(orderId)).status, "awaiting_artwork");
});

test("a payment after the balance was spent elsewhere stops the order and alerts the owner", async () => {
  const card = await issue(2000);
  const late = await startWith([card]);
  await expire(late.session);
  jar.clear();
  const other = await startWith([card]);
  await pay(other.session);
  await pay(late.session);
  assert.equal((await orderRow(late.orderId)).status, "fulfillment_failed");
  assert.equal(alerts(/short on its gift card/).length, 1);
  await assertBalance(card, 0);
});

test("a checkout that can't be created gives everything back", async () => {
  const card = await issue(2000);
  const { body } = await add(card);
  createFails = true;
  assert.equal((await start(body.quote.due)).status, 500);
  await assertBalance(card, 2000);
  assert.equal(coupons.size, 0);
});

test("the browser can't set the amount or change the cards", async () => {
  const card = await issue(2000);
  const { body } = await add(card);
  for (const wrong of [0, body.quote.due - 1, String(body.quote.due), null]) assert.equal((await start(wrong)).status, 409, String(wrong));
  await assertBalance(card, 2000);
  const wallet = jar.get(WALLET);
  assert.ok(!wallet.includes(card.code));
  const forged = Buffer.from(JSON.stringify({ cards: [randomUUID()] })).toString("base64url");
  for (const value of [`${forged}.${wallet.split(".")[1]}`, forged, "", "x.y.z", "%%%"]) {
    jar.set(WALLET, value);
    assert.equal(await readWallet(), null);
  }
  jar.set(WALLET, wallet);
  assert.deepEqual((await readWallet()).cards, [card.id]);
  assert.equal((await send(cart, "/api/cart/gift-cards", { items: [item()] }, { origin: "https://evil.example" })).status, 403);
});

test("cards that can't be used are refused with a reason", async () => {
  const empty = await issue(500);
  await pay((await startWith([empty])).session);
  jar.clear();
  assert.match((await add(empty)).body.error, /no balance/);
  const expired = await issue(500, { kind: "store_credit", expires: "now()+interval '1 day'" });
  await sql(`update public.gift_cards set expires_at=now()-interval '1 minute' where id='${expired.id}'`, "postgres");
  assert.match((await add(expired)).body.error, /expired/);
  const off = await issue(500);
  await sql(`select public.set_gift_card_disabled('${randomUUID()}','${off.id}',true,'staff','Lost')`);
  assert.match((await add(off)).body.error, /no longer active/);
  assert.equal((await quote({ type: "add", code: "AAAA-BBBB-CCCC-DDDD" })).status, 400);

  const cards = await Promise.all(Array.from({ length: 6 }, () => issue(100)));
  for (const card of cards.slice(0, 5)) assert.equal((await add(card)).status, 200);
  assert.match((await add(cards[0])).body.error, /already added/);
  assert.match((await add(cards[5])).body.error, /up to 5/);
});

test("test cards never work with a live key, and real cards never work with a test key", async () => {
  const [fake, real] = [await issue(500), await issue(500, { testMode: false })];
  assert.match((await add(real)).body.error, /can't be used here/);
  process.env.STRIPE_SECRET_KEY = "sk_live_fixture";
  assert.match((await add(fake)).body.error, /can't be used here/);
  assert.equal((await add(real)).status, 200);
});

test("spending is off by default and turning it off doesn't break an open checkout", async () => {
  assert.equal(await sql("select column_default from information_schema.columns where table_name='gift_card_settings' and column_name='spending_enabled'", "postgres"), "false");
  const card = await issue(2000);
  const { session, quote: q, orderId } = await startWith([card]);
  await sales.setGiftCardSpending(false, "staff@example.com");
  const state = await (await cart.GET(new Request("https://shop.example/api/cart/gift-cards"))).json();
  assert.deepEqual(state, { enabled: false, active: false });
  assert.equal((await quote()).status, 409);
  assert.equal((await start(q.due)).status, 409);
  await pay(session);
  await assertBalance(card, 0);
  assert.equal((await orderRow(orderId)).status, "awaiting_artwork");
  const plain = await start();
  assert.equal(plain.session.params.allow_promotion_codes, true);
});

const refundInput = (orderId, amount) => ({ orderId, amount, reason: "Test", cancelPrintify: false });

test("refunds go to the bank card first, then the gift card, and never above the total", async () => {
  const card = await issue(2000);
  const { session, orderId } = await startWith([card]);
  const charged = session.amount_total;
  await pay(session, { email: "refund@example.com" });
  const total = charged + 2000;
  assert.equal((await refundOrder(refundInput(orderId, total + 1), admin)).ok, false);
  assert.equal((await refundOrder(refundInput(orderId, 500), admin)).ok, true);
  await assertBalance(card, 0);
  assert.equal((await refundOrder(refundInput(orderId, charged - 500 + 300), admin)).ok, true);
  await assertBalance(card, 300);
  await stripeEvent("charge.refunded", { id: "ch", object: "charge", payment_intent: session.payment_intent, amount: charged, amount_refunded: 500, refunded: false, metadata: {} });
  let row = await orderRow(orderId);
  assert.deepEqual([row.amount_refunded, row.gift_card_refunded, row.status], [charged + 300, 300, "awaiting_artwork"]);
  assert.equal((await refundOrder(refundInput(orderId, 1700), admin)).ok, true);
  await stripeEvent("charge.refunded", { id: "ch", object: "charge", payment_intent: session.payment_intent, amount: charged, amount_refunded: charged, refunded: true, metadata: {} });
  row = await orderRow(orderId);
  assert.deepEqual([row.amount_refunded, row.gift_card_refunded, row.status], [total, 2000, "refunded"]);
  await assertBalance(card, 2000);
  assert.equal((await refundOrder(refundInput(orderId, 1), admin)).ok, false);
  assert.equal(refunds.reduce((sum, refund) => sum + refund.amount, 0), charged);
  const mail = mailTo("refund@example.com").filter((entry) => /refund/i.test(entry.subject));
  assert.equal(mail.length, 1);
  assert.ok(mail[0].text.includes("$20.00 back to your gift card"));
  assert.equal(orderProfit({ ...row, order_items: [] }).revenue, 0);
});

test("an order paid only by gift card can be refunded or cancelled without Stripe", async () => {
  const card = await issue(100000);
  const first = await startWith([card]);
  await pay(first.session, { email: "giftonly@example.com" });
  assert.equal(canRefundOrder((await getOrderById(first.orderId)).data), true);
  assert.equal((await refundOrder(refundInput(first.orderId, first.quote.giftCardAmount), admin)).ok, true);
  await assertBalance(card, 100000);
  const mail = mailTo("giftonly@example.com").find((entry) => /refund/i.test(entry.subject));
  assert.ok(mail.text.includes("back to your gift card") && !mail.text.includes("depending on your bank"));

  jar.clear();
  const second = await startWith([card]);
  await pay(second.session);
  assert.equal((await cancelOrder({ orderId: second.orderId, reason: "" }, admin)).ok, true);
  await assertBalance(card, 100000);
  assert.equal((await orderRow(second.orderId)).status, "cancelled");
  assert.equal(refunds.length, 0);
});

test("a refund that fails at Stripe can be finished without paying the gift card twice", async () => {
  const card = await issue(2000);
  const { session, orderId } = await startWith([card]);
  const charged = session.amount_total;
  await pay(session);
  refundFails = true;
  const failed = await refundOrder(refundInput(orderId, charged + 2000), admin);
  assert.equal(failed.ok, false);
  assert.match(failed.error ?? failed.message, /already returned to the gift card/);
  refundFails = false;
  assert.equal((await refundOrder(refundInput(orderId, charged + 2000), admin)).ok, false);
  assert.equal((await refundOrder(refundInput(orderId, charged), admin)).ok, true);
  await assertBalance(card, 2000);
  assert.equal((await orderRow(orderId)).status, "refunded");
});

test("two refunds at once count once", async () => {
  const card = await issue(100000);
  const { session, orderId } = await startWith([card]);
  await pay(session);
  await Promise.all([refundOrder(refundInput(orderId, 1000), admin), refundOrder(refundInput(orderId, 1000), admin)]);
  assert.equal((await orderRow(orderId)).gift_card_refunded, 1000);
});

test("a full bank card refund in Stripe leaves the gift card share for staff", async () => {
  const card = await issue(2000);
  const { session, orderId } = await startWith([card]);
  await pay(session);
  const total = session.amount_total;
  await stripeEvent("charge.refunded", { id: "ch", object: "charge", payment_intent: session.payment_intent, amount: total, amount_refunded: total, refunded: true, metadata: {} });
  assert.equal((await orderRow(orderId)).status, "awaiting_artwork");
  assert.equal(alerts(/owes a gift card refund/).length, 1);
});

test("a dispute freezes the card and lists its orders; winning unfreezes it", async () => {
  const card = await issue(9000);
  const spent = await startWith([card], [item()]);
  await pay(spent.session);
  jar.clear();
  const left = (await cardRow(card.id)).balance;
  assert.ok(left > 0);
  const open = await startWith([card]);
  const chargeId = `ch_${randomUUID()}`;
  charges.set(chargeId, { id: chargeId, metadata: { giftCardPurchaseId: card.purchaseId } });
  const dispute = { id: "dp_1", object: "dispute", charge: chargeId, status: "needs_response" };
  disputes = [dispute];
  for (let i = 0; i < 2; i += 1) assert.equal((await stripeEvent("charge.dispute.created", dispute)).status, 200);
  assert.equal((await cardRow(card.id)).status, "disabled");
  assert.equal(open.session.status, "expired");
  await assertBalance(card, left);
  const [alert] = alerts(/Payment disputed/);
  assert.ok(alert.text.includes("awaiting artwork") && alert.text.includes("Nothing was cancelled"));
  assert.equal((await orderRow(spent.orderId)).status, "awaiting_artwork");

  dispute.status = "won";
  await stripeEvent("charge.dispute.closed", dispute);
  assert.equal((await cardRow(card.id)).status, "active");
  await stripeEvent("charge.dispute.created", { ...dispute, status: "needs_response" });
  assert.equal((await cardRow(card.id)).status, "active");
  dispute.status = "lost";
  await stripeEvent("charge.dispute.closed", dispute);
  assert.equal((await cardRow(card.id)).status, "disabled");
  assert.equal((await json(`select dispute_status from public.gift_card_purchases where id='${card.purchaseId}'`))[0].dispute_status, "lost");
});

test("a dispute on a normal order changes nothing", async () => {
  charges.set("ch_order", { id: "ch_order", metadata: { orderId: randomUUID() } });
  assert.equal((await stripeEvent("charge.dispute.created", { id: "dp_2", object: "dispute", charge: "ch_order", status: "needs_response" })).status, 200);
  assert.equal(mails.length, 0);
});

test("the sweep asks Stripe before it releases a hold", async () => {
  const cards = await Promise.all(Array.from({ length: 4 }, () => issue(2000)));
  const started = [];
  for (const card of cards) {
    jar.clear();
    started.push(await startWith([card]));
  }
  const [expired, open, paid, failed] = started;
  expired.session.status = "expired";
  Object.assign(paid.session, { status: "complete", payment_status: "paid" });
  Object.assign(failed.session, { status: "complete", payment_status: "unpaid", payment_intent: "pi_failed" });
  intents.set("pi_failed", { status: "requires_payment_method" });
  assert.equal((await sweepGiftCardHolds()).released, 0);
  Date.now = () => realNow() + 40 * 60 * 1000;
  try {
    const result = await sweepGiftCardHolds();
    assert.deepEqual([result.released, result.failed], [2, 0]);
    assert.ok(result.unprocessed >= 1);
    assert.equal((await sweepGiftCardHolds()).released, 0);
  } finally {
    Date.now = realNow;
  }
  await assertBalance(cards[0], 2000);
  await assertBalance(cards[1], 2000, 2000);
  await assertBalance(cards[2], 2000, 2000);
  await assertBalance(cards[3], 2000);
  assert.equal(open.session.status, "open");
  assert.equal((await orderRow(expired.orderId)).status, "expired");
  assert.ok((await events(failed.orderId)).includes("checkout_expired"));
});

test("a used card leaves the cart after the order is paid", async () => {
  const [used, partly] = [await issue(500), await issue(50000)];
  const { session } = await startWith([used, partly]);
  await pay(session);
  const { body } = await quote();
  assert.deepEqual(body.quote.cards.map((card) => card.id), [partly.id]);
  assert.equal((await balance.findGiftCardByCode(partly.code)).id, partly.id);
});

test("every balance still matches its ledger", async () => {
  assert.equal(
    await sql(`select count(*) from public.gift_cards c where c.balance <> (select sum(balance_change) from public.gift_card_entries e where e.gift_card_id=c.id)
      or c.held <> (select sum(held_change) from public.gift_card_entries e where e.gift_card_id=c.id) or c.balance < 0 or c.held < 0`),
    "0"
  );
});
