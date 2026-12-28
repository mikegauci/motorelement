const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const sharp = require("sharp");
const { createDatabase } = require("./support/postgres.cjs");
const { startRestServer } = require("./support/postgrest.cjs");
const { jar } = require("./support/nextStubs.cjs");
const { runDeferred, deferred } = require("./support/nextServerStub.cjs");
const { session } = require("./support/authStub.cjs");
const { SHOP_SCHEMA, STORAGE_SCHEMA } = require("./support/shopSchema.cjs");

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
const { getStripe } = load("../lib/stripe/client");
const checkout = load("../app/api/checkout/route");
const stripeWebhook = load("../app/api/webhooks/stripe/route");
const listingRoute = load("../app/api/customers-corner/listing/route");
const actions = load("../app/(admin)/admin/customers-corner/listings/actions");
const { cartListingFeeCents, cartListingFees, listingFeeCents, splitListingFee } = load("../lib/customersCorner/fees");
const { listingProblems } = load("../lib/customersCorner/details");
const { settleFee, settleOrderFees, sweepListingFees, feeTotals } = load("../lib/customersCorner/listingFees");
const { ownerDesigns } = load("../lib/customersCorner/ownerDesigns");
const { unsafeListingText } = load("../lib/customersCorner/unsafeText");
const { toCheckoutItem } = load("../lib/checkout/cartItem");
const { priceCheckoutItems } = load("../lib/checkout/pricing");
const printify = load("../lib/printify/submitOrder");
const { refundOrder, cancelOrder } = load("../lib/orders/adminOperations");
const { getOrderById } = load("../lib/supabase/queries/orders");
const { toCustomerOrderViews } = load("../lib/orders/customerOrderView");
const { renderOrderEmailPreview } = load("../lib/email/sendOrderEmail");

const db = createDatabase("corner_fees");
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
let mails = [];
let ip = 0;
let storageFails = false;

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

async function pay(open, email = "sam@example.com", { settle = true } = {}) {
  Object.assign(open, {
    status: "complete",
    payment_status: "paid",
    payment_intent: open.payment_intent ?? `pi_${randomUUID()}`,
    customer_details: { email, name: "Sam Secret" },
    collected_information: { shipping_details: { name: "Sam Secret", address: { line1: "1 Hidden Road", city: "Austin", state: "TX", postal_code: "78701", country: "US" } } },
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
  if (storageFails) return Response.json({ message: "Down" }, { status: 503 });
  const file = files.get(`${bucket}/${name}`);
  return file ? new Response(file) : Response.json({ message: "Object not found" }, { status: 400 });
}

test.before(async () => {
  await db.setup(`${SHOP_SCHEMA}${STORAGE_SCHEMA}
    create table public.print_areas(id uuid primary key default gen_random_uuid(), product_id uuid, position text, color text,
      x numeric default 0.5, y numeric default 0.5, scale numeric default 1, angle numeric default 0, updated_at timestamptz default now());
    create table public.generated_car_images(id uuid primary key default gen_random_uuid(), tags jsonb);
    insert into public.products(id,slug,name,type) values('${TEE}','tee','Tee','t-shirt'),('${POSTER}','poster','Poster','poster');
    insert into public.product_variants(product_id,size,color,price) values('${TEE}','M','Black',4000),('${TEE}','L','Black',4000),('${POSTER}','12×18','Black',2800);`);
  for (const file of ["20261225100526_gift_card_balances", "20261225104923_gift_card_purchases", "20261225174708_gift_card_spending", "20261225190403_gift_card_send_time", "20261225215714_refer_a_friend", "20261226081050_creator_applications", "20261226101010_creator_clicks", "20261226120000_creator_commissions", "20261227190000_customers_corner_listings", "20261228120000_customers_corner_fees"]) db.migrate(`${file}.sql`);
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
  stripe.refunds.create = async (params) => {
    intents.get(params.payment_intent).latest_charge.amount_refunded += params.amount;
    return { id: `re_${randomUUID()}`, amount: params.amount };
  };
});

test.beforeEach(async () => {
  jar.clear();
  mails = [];
  files.clear();
  deferred.length = 0;
  storageFails = false;
  signInStaff();
  delete process.env.VERCEL_ENV;
  await sql(`delete from public.customers_corner_listings; delete from public.orders; delete from public.customers;
    update public.customers_corner_settings set enabled=false`, "postgres");
});

test.after(() => {
  globalThis.fetch = nativeFetch;
  rest?.close();
  db.drop();
});

test("fees add up per design and never pass $8", () => {
  assert.deepEqual([["apparel"], ["poster"], ["canvas"], ["poster", "canvas"], ["apparel", "poster"], ["apparel", "poster", "canvas"]].map((types) => listingFeeCents(types)), [500, 250, 250, 500, 750, 800]);
  assert.equal(listingFeeCents(["poster", "canvas"], 500), 300);
  assert.equal(listingFeeCents(["canvas"], 800), 0);
  const design = { generatedCarImageId: "a", cornerListing: CHOICE };
  const items = [
    cartItem({ ...design, quantity: 5 }),
    cartItem({ ...design, size: "L", cornerListing: { ...CHOICE, product_types: ["poster"] } }),
    cartItem({ ...design, lineKind: "bundle" }),
    cartItem({ generatedCarImageId: "b", cornerListing: { ...CHOICE, product_types: ["canvas"] } }),
  ];
  assert.equal(cartListingFees(items).size, 2);
  assert.equal(cartListingFeeCents(items), 1000);
  assert.deepEqual(splitListingFee({ lineTotal: 4800, customization: { listingFee: { types: ["poster", "apparel"], amount: 750 } } }), {
    lineTotal: 4050,
    listingFee: { label: "Customer's Corner listing · T-shirt and hoodie, Poster", amount: 750 },
  });
  assert.equal(listingProblems(CHOICE), null);
  assert.deepEqual(Object.keys(listingProblems({ ...CHOICE, brand: "", year: "94", agreed: false })).sort(), ["agreed", "brand", "year"]);
});

test("unsafe text is held, and real car names aren't", () => {
  for (const change of [{ model: "Fuck Supra" }, { first_name: "Sh1t" }, { model: "call 07911 123456" }, { model: "www.spam.com" }]) {
    assert.ok(unsafeListingText({ model: "Supra", first_name: "Sam", instagram: null, ...change }), JSON.stringify(change));
  }
  for (const model of ["Supra MK4", "911 GT3 RS 4.0", "Wankel RX-7", "R32 GT-R", "240Z", "E30 M3 Sport Evolution"]) {
    assert.equal(unsafeListingText({ model, first_name: "Sam", instagram: "sams.supra" }), null, model);
  }
});

test("a fee paid with the order lists the design once, however often Stripe calls", async () => {
  const { orderId, open } = await sell([cartItem({ artworkUrl: await printFile(), quantity: 2, cornerListing: { ...CHOICE, product_types: ["apparel", "poster", "canvas"], price: 1 } })]);
  const line = open.params.line_items.find(({ price_data }) => /Customer's Corner listing/.test(price_data.product_data.name));
  assert.deepEqual([line.price_data.unit_amount, line.quantity], [800, 1]);
  const item = await itemOf(orderId);
  assert.deepEqual([item.line_total, item.addons_total, item.customization.listingFee], [8800, 800, { types: ["apparel", "poster", "canvas"], amount: 800 }]);
  const [fee] = await fees();
  assert.deepEqual([fee.status, fee.amount, fee.paid_with, fee.test_mode, fee.first_name, fee.instagram], ["live", 800, "order", true, "Sam", "sams.supra"]);
  const [listing] = await liveListings();
  assert.deepEqual([listing.order_item_id, listing.listed_by, listing.brand, listing.year, listing.first_name], [item.id, "owner", "toyota", 1994, "Sam"]);

  await pay(open);
  await rested();
  await settleOrderFees(orderId);
  await sweepListingFees();
  assert.equal((await liveListings()).length, 1);
  assert.equal(mailTo("sam@example.com", /live|Customer's Corner/i).length, 1);
  assert.equal(mailTo("owner@example.com", /New design/).length, 1);

  const { data: order } = await getOrderById(orderId);
  const { payload } = await printify.submitOrder(order);
  assert.equal(payload.lineItems.length, 1);
  assert.ok(!/listing|corner/i.test(JSON.stringify(payload)));
  const [view] = await toCustomerOrderViews([order]);
  assert.deepEqual([view.items[0].lineTotal, view.items[0].listingFee.amount], [8000, 800]);
});

test("the fee and details are checked on the server", async () => {
  const artworkUrl = await printFile();
  const price = (cornerListing) => priceCheckoutItems([toCheckoutItem(cartItem({ artworkUrl, cornerListing }))]);
  await assert.rejects(price({ ...CHOICE, agreed: false }), /photo is yours/);
  await assert.rejects(price({ ...CHOICE, model: " " }), /Enter the model/);
  await assert.rejects(price({ ...CHOICE, brand: "spaceship" }), /Choose a brand/);
  await assert.rejects(price({ ...CHOICE, product_types: ["mug"] }));
  const [bundle] = await priceCheckoutItems([toCheckoutItem(cartItem({ artworkUrl })), { ...toCheckoutItem(cartItem({ artworkUrl, size: "L", lineKind: "bundle", bundleSourceRef: artworkUrl })), cornerListing: CHOICE }]).then((lines) => lines.slice(1));
  assert.deepEqual([bundle.cornerListing, bundle.order.addonsTotal], [undefined, 0]);
});

test("while the shop is off, only staff can pay to list a design", async () => {
  const item = cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE });
  const available = async () => (await (await listingRoute.GET()).json()).available;
  assert.equal(await available(), true);
  signOut();
  assert.equal(await available(), false);
  const refused = await buy([item]);
  assert.deepEqual([refused.status, /isn't taking new designs/.test(refused.body.error)], [400, true]);
  signIn("sam@example.com");
  assert.equal((await listFromAccount({ itemId: randomUUID(), types: ["poster"], details: DETAILS })).status, 403);
  await switchShop(true);
  signOut();
  assert.equal(await available(), true);
  assert.equal((await buy([item])).status, 200);
  assert.equal((await listFromAccount({ itemId: randomUUID(), types: ["poster"], details: DETAILS })).status, 401);
  process.env.VERCEL_ENV = "preview";
  assert.equal(await available(), false);
});

test("a design that can't be published never stops the order, and is tried again", async () => {
  storageFails = true;
  const { orderId } = await sell([cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE })]);
  assert.equal((await one(`select status from public.orders where id='${orderId}'`)).status, "paid");
  assert.deepEqual([(await fees())[0].status, (await liveListings()).length], ["paid", 0]);
  storageFails = false;
  await sweepListingFees();
  assert.equal((await fees())[0].status, "paid", "a fee rests after a try");
  await rested();
  await sweepListingFees();
  assert.deepEqual([(await fees())[0].status, (await liveListings()).length], ["live", 1]);

  storageFails = true;
  await sell([cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE })], "ann@example.com");
  for (let tries = 0; tries < 4; tries += 1) {
    await rested();
    await sweepListingFees();
  }
  assert.deepEqual([(await fees())[1].status, mailTo("owner@example.com", /needs a look/).length], ["review", 1]);
});

test("a designer order goes live only once the artwork is approved", async () => {
  const { orderId } = await sell([designerItem({ cornerListing: CHOICE })]);
  assert.equal((await one(`select status from public.orders where id='${orderId}'`)).status, "awaiting_artwork");
  await rested();
  await sweepListingFees();
  assert.deepEqual([(await fees())[0].status, (await liveListings()).length], ["paid", 0]);
  const [design] = await ownerDesigns("sam@example.com");
  assert.deepEqual([design.state, design.openTypes], ["waiting", []]);
  await sql(`update public.order_items set front_artwork_url='${await printFile()}', artwork_approved_at=now() where order_id='${orderId}'; update public.orders set status='in_production' where id='${orderId}'`, "postgres");
  await rested();
  await settleOrderFees(orderId);
  assert.deepEqual([(await fees())[0].status, (await liveListings()).length], ["live", 1]);
});

test("unsafe details wait for staff, who can correct them or turn them down", async () => {
  const unsafe = { ...CHOICE, model: "Fuck Supra" };
  await sell([cartItem({ artworkUrl: await printFile(), cornerListing: unsafe })]);
  let [fee] = await fees();
  assert.deepEqual([fee.status, (await liveListings()).length, mailTo("owner@example.com", /needs a look/).length], ["review", 0, 1]);
  await rested();
  await sweepListingFees();
  assert.equal((await fees())[0].status, "review");
  signOut();
  assert.equal((await actions.approveFeeAction(null, form({ ...DETAILS, id: fee.id }))).ok, false);
  assert.equal((await actions.rejectFeeAction({ id: fee.id })).ok, false);
  signInStaff();
  await assert.rejects(actions.approveFeeAction(null, form({ ...DETAILS, id: fee.id })), (error) => /NEXT_REDIRECT/.test(`${error.digest ?? error.message}`));
  [fee] = await fees();
  assert.deepEqual([fee.status, (await liveListings())[0].model], ["live", "Supra MK4"]);

  await sell([cartItem({ artworkUrl: await printFile(), cornerListing: unsafe })], "ann@example.com");
  const second = (await fees())[1];
  assert.equal((await actions.rejectFeeAction({ id: second.id })).ok, true);
  assert.equal((await actions.rejectFeeAction({ id: second.id })).ok, false);
  assert.deepEqual([(await fees())[1].status, mailTo("owner@example.com", /Refund a listing fee of \$5\.00/).length], ["not_listed", 1]);
});

test("a test payment never puts a design in the open shop", async () => {
  await switchShop(true);
  signOut();
  await sell([cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE })]);
  const [fee] = await fees();
  assert.deepEqual([fee.status, /test card/.test(fee.reason), (await liveListings()).length], ["review", true, 0]);
  signInStaff();
  assert.equal((await actions.approveFeeAction(null, form({ ...DETAILS, id: fee.id }))).ok, false);
  assert.deepEqual(await feeTotals(), []);
});

test("refunding or cancelling the order first stops the listing, without a second refund", async () => {
  const made = await sell([designerItem({ cornerListing: CHOICE })]);
  const cancelled = await cancelOrder({ orderId: made.orderId, reason: "Asked to" }, STAFF);
  assert.equal(cancelled.ok, true, cancelled.error);
  await rested();
  await runDeferred();
  assert.deepEqual([(await fees())[0].status, mailTo("owner@example.com", /Refund a listing fee/).length], ["not_listed", 0]);

  const live = await sell([cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE })], "ann@example.com");
  assert.equal((await liveListings()).length, 1);
  const refund = (amount) => refundOrder({ orderId: live.orderId, amount, reason: "Asked to", cancelPrintify: false }, STAFF);
  assert.equal((await refund(1000)).ok, true);
  assert.equal((await liveListings()).length, 1);
  const rest = await refund(live.open.amount_total - 1000);
  assert.equal(rest.ok, true, rest.error);
  assert.equal((await liveListings()).length, 0);
});

test("an owner lists a past order from the account, and adds products up to $8", async () => {
  const { orderId } = await sell([cartItem({ artworkUrl: await printFile() })]);
  const item = await itemOf(orderId);
  signIn("sam@example.com");
  await switchShop(true);
  const [design] = await ownerDesigns("sam@example.com");
  assert.deepEqual([design.state, design.openTypes, design.suggested.first_name], ["none", ["apparel", "poster", "canvas"], "Sam"]);
  assert.equal((await listFromAccount({ itemId: item.id, types: ["apparel"] })).status, 400);
  assert.equal((await listFromAccount({ itemId: item.id, types: ["apparel"], details: DETAILS, agreed: false })).status, 400);
  await switchShop(false);
  signIn("sam@example.com", { staff: true });

  const first = await listFromAccount({ itemId: item.id, types: ["apparel"], details: DETAILS });
  assert.deepEqual([first.status, first.open.amount_total, first.open.params.customer_email], [200, 500, "sam@example.com"]);
  const again = await listFromAccount({ itemId: item.id, types: ["apparel"], details: DETAILS });
  assert.deepEqual([first.open.status, (await fees()).length], ["expired", 1]);
  await pay(again.open);
  await pay(again.open);
  assert.deepEqual([(await fees())[0].status, (await liveListings())[0].product_types], ["live", ["apparel"]]);
  assert.equal((await one(`select total from public.orders where id='${orderId}'`)).total, 4599);

  assert.equal((await listFromAccount({ itemId: item.id, types: ["apparel"] })).status, 400);
  const more = await listFromAccount({ itemId: item.id, types: ["poster", "canvas"] });
  assert.equal(more.open.amount_total, 300);
  await pay(more.open);
  const [listing] = await liveListings();
  assert.deepEqual([listing.product_types, (await liveListings()).length], [["apparel", "poster", "canvas"], 1]);
  assert.deepEqual((await ownerDesigns("sam@example.com"))[0].openTypes, []);
});

test("nobody can list, see or take down someone else's design", async () => {
  const { orderId } = await sell([cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE })]);
  const plain = await sell([cartItem({ artworkUrl: await printFile() })]);
  const [listing] = await liveListings();
  signIn("eve@example.com", { staff: true });
  assert.deepEqual(await ownerDesigns("eve@example.com"), []);
  const stolen = await listFromAccount({ itemId: (await itemOf(plain.orderId)).id, types: ["poster"], details: DETAILS, email: "sam@example.com" });
  assert.equal(stolen.status, 400);
  assert.equal((await takeDown(listing.id)).status, 404);
  assert.equal((await send(listingRoute, "DELETE", "/api/customers-corner/listing", { listingId: listing.id }, { origin: "https://evil.example" })).status, 403);
  signOut();
  assert.equal((await takeDown(listing.id)).status, 401);
  signIn("sam@example.com");
  assert.equal((await takeDown(listing.id)).status, 200);
  assert.deepEqual(await liveListings(), []);
  assert.equal((await takeDown(listing.id)).status, 404);
  assert.equal((await ownerDesigns("sam@example.com")).find(({ itemId }) => itemId === listing.order_item_id).state, "taken_down");
  assert.equal((await one(`select status from public.orders where id='${orderId}'`)).status, "paid");
});

test("someone who bought a listed design can't list it", async () => {
  await sell([cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE })]);
  const [{ slug }] = await liveListings();
  const bought = cartItem({ size: "M", listing: { slug, path: "/x" }, cornerListing: CHOICE });
  assert.equal(cartListingFeeCents([bought]), 0);
  const { orderId } = await sell([bought], "buyer@example.com");
  assert.equal((await fees()).length, 1);
  assert.deepEqual(await ownerDesigns("buyer@example.com"), []);
  signIn("buyer@example.com", { staff: true });
  assert.equal((await listFromAccount({ itemId: (await itemOf(orderId)).id, types: ["poster"], details: DETAILS })).status, 400);
});

test("an account fee refunded in Stripe before the design is live stops it", async () => {
  const { orderId } = await sell([cartItem({ artworkUrl: await printFile() })]);
  signIn("sam@example.com", { staff: true });
  const { open } = await listFromAccount({ itemId: (await itemOf(orderId)).id, types: ["poster"], details: { ...DETAILS, model: "Fuck Supra" } });
  await pay(open);
  assert.equal((await fees())[0].status, "review");
  const { latest_charge: charge } = intents.get(open.payment_intent);
  await stripeEvent("charge.refunded", { ...charge, object: "charge", amount_refunded: 250, refunded: true });
  assert.deepEqual([(await fees())[0].status, (await fees())[0].amount_refunded, (await liveListings()).length], ["not_listed", 250, 0]);
});

test("unpaid fees are cleared, and an expired account checkout leaves nothing", async () => {
  const waiting = await buy([cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE })]);
  assert.equal(waiting.status, 200);
  await sweepListingFees();
  assert.equal((await fees()).length, 1);
  await sql("update public.customers_corner_fees set created_at=now() - interval '46 days'", "postgres");
  await sweepListingFees();
  assert.equal((await fees()).length, 0);

  const { orderId } = await sell([cartItem({ artworkUrl: await printFile() })]);
  signIn("sam@example.com", { staff: true });
  const { open } = await listFromAccount({ itemId: (await itemOf(orderId)).id, types: ["poster"], details: DETAILS });
  await stripeEvent("checkout.session.expired", { ...open, params: undefined, object: "checkout.session" });
  assert.equal((await fees()).length, 0);
});

test("two runs at once publish a design once", async () => {
  const { open, orderId } = await buy([cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE })]);
  await pay(open, "sam@example.com", { settle: false });
  const [fee] = await fees();
  await Promise.all([settleFee(fee.id), settleFee(fee.id), settleOrderFees(orderId)]);
  await runDeferred();
  assert.deepEqual([(await fees())[0].status, (await liveListings()).length], ["live", 1]);
  assert.equal(mailTo("owner@example.com", /New design/).length, 1);
});

test("anonymising the owner clears what they typed", async () => {
  await sell([designerItem({ cornerListing: CHOICE })]);
  await sql("update public.customers set anonymised_at=now()", "postgres");
  const [fee] = await fees();
  assert.deepEqual([fee.status, fee.first_name, fee.instagram, fee.model, fee.customer_id], ["not_listed", null, null, null, null]);
});

test("the order email shows the fee on its own line", async () => {
  const { orderId } = await sell([cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE })]);
  const [mail] = mailTo("sam@example.com", /order/i);
  assert.match(mail.text, /Tee .*\$40\.00\n {2}Customer's Corner listing · T-shirt and hoodie: \$5\.00/);
  assert.ok(mailTo("owner@example.com", /order/i).some(({ text }) => /Customer's Corner listing · T-shirt and hoodie \$5\.00/.test(text)));
  assert.ok(await renderOrderEmailPreview((await getOrderById(orderId)).data, "order_confirmation"));
});

test("only the service role can touch fees", async () => {
  await sell([designerItem({ cornerListing: CHOICE })]);
  for (const role of ["anon", "authenticated"]) {
    await assert.rejects(sql("select id from public.customers_corner_fees", role), /42501/);
    await assert.rejects(sql("select public.due_corner_fees()", role), /42501/);
    await assert.rejects(sql("select * from public.corner_fee_totals()", role), /42501/);
  }
});
