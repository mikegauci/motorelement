const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { createDatabase } = require("./support/postgres.cjs");
const { startRestServer } = require("./support/postgrest.cjs");
const { jar } = require("./support/nextStubs.cjs");
const { session } = require("./support/authStub.cjs");
const { SHOP_SCHEMA } = require("./support/shopSchema.cjs");

const DATABASE_URL = "https://db.example";
Object.assign(process.env, {
  GIFT_CARD_SECRET: "test-only-gift-card-secret-not-for-production",
  STRIPE_SECRET_KEY: "sk_test_fixture",
  STRIPE_WEBHOOK_SECRET: "whsec_fixture",
  PRINTIFY_WEBHOOK_SECRET: "printify_fixture",
  MARKETING_UNSUBSCRIBE_SECRET: "test-only-unsubscribe-secret-not-for-production",
  CRON_SECRET: "cron_fixture",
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
for (const name of ["SUPABASE_SECRET_KEY", "NEXT_PUBLIC_POSTHOG_KEY", "VERCEL_ENV", "VERCEL", "RESEND_SIGNUP_SEGMENT_ID"]) delete process.env[name];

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
const { getStripe, Stripe } = load("../lib/stripe/client");
const codes = load("../lib/giftCards/codes");
const { setGiftCardSpending } = load("../lib/giftCards/sales");
const { setCreatorsEnabled } = load("../lib/creators/settings");
const { decideCreator } = load("../lib/creators/decide");
const { creatorCodeProblem } = load("../lib/creators/codes");
const { listDiscounts } = load("../lib/stripe/discounts");
const { DEFAULT_OFFER_SETTINGS } = load("../lib/offers/settings");
const { SAVED_CODE_COOKIE } = load("../lib/conversion/savedCode");
const { decideCreatorAction, setCreatorsAction } = load("../app/(admin)/admin/creators/actions");
const applyRoute = load("../app/api/creators/apply/route");
const linkRoute = load("../app/(shop)/c/[code]/route");
const savedCode = load("../app/api/saved-code/route");
const firstOrder = load("../app/api/first-order/route");
const checkout = load("../app/api/checkout/route");
const cart = load("../app/api/cart/gift-cards/route");
const stripeWebhook = load("../app/api/webhooks/stripe/route");
const { proxy } = load("../proxy");

const db = createDatabase("creators_app");
const { sql } = db;
const nativeFetch = globalThis.fetch;
const STAFF = "staff@example.com";
const [TEE, HOODIE] = [randomUUID(), randomUUID()];
const PHOTO = `${DATABASE_URL}/storage/v1/object/public/car-images/photo.png`;
const DAY = 24 * 60 * 60 * 1000;

let rest;
let mails = [];
let mailFails = null;
let ip = 0;
let made = 0;
const sessions = new Map();
const coupons = new Map();
const promotions = [];

const one = async (query) => JSON.parse(await sql(`select coalesce(json_agg(r), '[]') from (${query}) r`))[0];
const mailTo = (address, pattern = /./) => mails.filter((mail) => [mail.to].flat().includes(address) && pattern.test(mail.subject));
const byEmail = (email) => one(`select * from public.creators where email='${email}' order by created_at desc limit 1`);
const promotionOf = (row) => promotions.find((entry) => entry.id === row.promotion_code_id);
const orderRow = (id) => one(`select * from public.orders where id='${id}'`);
const item = (extra) => ({
  productId: TEE,
  size: "M",
  color: "Black",
  quantity: 1,
  illustrationMode: "designer",
  designer: { artworkSide: "front", customerPhotoUrl: PHOTO },
  ...extra,
});
const bundle = () => [item(), item({ productId: HOODIE, kind: "bundle", bundleSourceRef: PHOTO })];

function application(extra) {
  made += 1;
  return {
    name: "Sam Driver",
    email: `creator-${made}@example.com`,
    country: "MT",
    instagram: `@Sam.Drives${made}`,
    tiktok: "",
    paypalEmail: `pay-${made}@example.com`,
    code: `sam${1000 + made}`,
    agree: true,
    ...extra,
  };
}

function send(route, url, body, headers = {}) {
  return route.POST(
    new Request(`https://shop.example${url}`, {
      method: "POST",
      headers: { origin: "https://shop.example", "content-type": "application/json", "x-forwarded-for": `10.3.${Math.floor(ip / 250)}.${(ip += 1) % 250}`, ...headers },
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
  return response;
}

async function call(route, url, body) {
  const response = keepCookies(await send(route, url, body));
  return { status: response.status, body: await response.json() };
}

const apply = (input) => call(applyRoute, "/api/creators/apply", input);
const visit = async (code) =>
  keepCookies(await linkRoute.GET(new Request(`https://shop.example/c/${code}`), { params: Promise.resolve({ code }) }));

async function applied(extra) {
  const input = application(extra);
  const result = await apply(input);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  return byEmail(input.email);
}

async function approved(extra) {
  const { id, email } = await applied(extra);
  assert.equal((await decideCreator(id, "approve", STAFF)).ok, true);
  return byEmail(email);
}

async function start(items = [item()], extra = {}) {
  const { status, body } = await call(checkout, "/api/checkout", { items, shippingMethod: "standard", ...extra });
  assert.equal(status, 200, JSON.stringify(body));
  return { orderId: body.orderId, open: sessions.get(body.url.split("/").pop()) };
}

async function pay(open, email = "buyer@example.com") {
  Object.assign(open, {
    status: "complete",
    payment_status: open.amount_total === 0 ? "no_payment_required" : "paid",
    payment_intent: open.amount_total === 0 ? null : open.payment_intent ?? `pi_${randomUUID()}`,
    customer_details: { email, name: "Alex Buyer" },
    collected_information: { shipping_details: { name: "Alex Buyer", address: { line1: "1 Oak St", city: "Austin", state: "TX", postal_code: "78701", country: "US" } } },
  });
  const payload = JSON.stringify({ id: `evt_${randomUUID()}`, object: "event", type: "checkout.session.completed", data: { object: { id: open.id, object: "checkout.session" } } });
  const signature = getStripe().webhooks.generateTestHeaderString({ payload, secret: "whsec_fixture" });
  assert.equal((await send(stripeWebhook, "/api/webhooks/stripe", payload, { "stripe-signature": signature })).status, 200);
}

function typeAtStripe(open, promotion) {
  const off = Math.round((open.items * promotion.promotion.coupon.percent_off) / 100);
  Object.assign(open, { amount_total: open.amount_total - off, total_details: { amount_discount: off }, discounts: [{ promotion_code: promotion.id }] });
}

function addPromotion(code, percent, metadata = {}) {
  const entry = { id: `promo_${randomUUID()}`, code, active: true, created: 1, livemode: false, metadata, customer: null, expires_at: null, max_redemptions: null, times_redeemed: 0, restrictions: { minimum_amount: null, minimum_amount_currency: null, first_time_transaction: false }, promotion: { type: "coupon", coupon: { id: `c_${code}`, valid: true, percent_off: percent, amount_off: null, max_redemptions: null, times_redeemed: 0 } } };
  promotions.push(entry);
  return entry;
}

const stripeError = (code, message) => new Stripe.errors.StripeInvalidRequestError({ code, message });

test.before(async () => {
  await db.setup(`${SHOP_SCHEMA}
    insert into public.products(id,slug,name,type) values('${TEE}','tee','Tee','t-shirt'),('${HOODIE}','hoodie','Hoodie','hoodie');
    insert into public.product_variants(product_id,size,color,price) values('${TEE}','M','Black',4000),('${HOODIE}','M','Black',9000);`);
  for (const file of ["20261225100526_gift_card_balances", "20261225104923_gift_card_purchases", "20261225174708_gift_card_spending", "20261225190403_gift_card_send_time", "20261225215714_refer_a_friend", "20261226000000_creator_applications"]) db.migrate(`${file}.sql`);
  const offers = { ...DEFAULT_OFFER_SETTINGS, bundle: { ...DEFAULT_OFFER_SETTINGS.bundle, percent: 40 } };
  await sql(`insert into public.offer_settings values(1,'${JSON.stringify(offers).replaceAll("'", "''")}')`, "postgres");
  rest = await startRestServer(sql);

  globalThis.fetch = async (target, init) => {
    const url = String(target instanceof Request ? target.url : target);
    if (url.startsWith(DATABASE_URL)) return nativeFetch(url.replace(DATABASE_URL, rest.url), init);
    assert.ok(url.startsWith("https://api.resend.com/"), `Unexpected request: ${url}`);
    if (!url.startsWith("https://api.resend.com/emails")) return Response.json({ id: randomUUID() });
    const mail = JSON.parse(init.body);
    if (mailFails?.test(mail.subject)) return Response.json({ name: "application_error", message: "Down" }, { status: 500 });
    const key = new Headers(init.headers).get("idempotency-key");
    if (!key || !mails.some((sent) => sent.key === key)) mails.push({ ...mail, key });
    return Response.json({ id: randomUUID() });
  };

  const stripe = getStripe();
  stripe.coupons.retrieve = async (id) => {
    if (!coupons.has(id)) throw stripeError("resource_missing", "No such coupon");
    return { ...coupons.get(id), valid: true };
  };
  stripe.coupons.create = async (params) => (coupons.set(params.id, params), params);
  stripe.coupons.del = async (id) => coupons.delete(id);
  stripe.promotionCodes.create = async (params) => {
    if (promotions.some((entry) => entry.active && entry.code === params.code)) {
      throw stripeError(undefined, "An active promotion code with that code already exists.");
    }
    const entry = addPromotion(params.code, coupons.get(params.promotion.coupon).percent_off, params.metadata);
    return Object.assign(entry, { params });
  };
  stripe.promotionCodes.list = ({ code, active }) => {
    const data = promotions.filter((entry) => (!code || entry.code === code) && (active === undefined || entry.active === active));
    return Object.assign(Promise.resolve({ data }), { [Symbol.asyncIterator]: () => data.values() });
  };
  stripe.promotionCodes.retrieve = async (id) => promotions.find((entry) => entry.id === id);
  stripe.promotionCodes.update = async (id, change) => Object.assign(promotions.find((entry) => entry.id === id), change);
  stripe.checkout.sessions.create = async (params) => {
    const id = `cs_test_${randomUUID()}`;
    const items = params.line_items.reduce((sum, line) => sum + line.price_data.unit_amount * line.quantity, 0);
    const [discount] = params.discounts ?? [];
    const off = discount?.coupon
      ? coupons.get(discount.coupon).amount_off
      : discount
        ? Math.round((items * promotions.find((entry) => entry.id === discount.promotion_code).promotion.coupon.percent_off) / 100)
        : 0;
    const open = {
      id, params, items, url: `https://checkout.stripe.com/c/${id}`, status: "open", metadata: params.metadata, payment_status: "unpaid", currency: "usd",
      amount_total: items - off + params.shipping_options[0].shipping_rate_data.fixed_amount.amount,
      total_details: { amount_discount: off },
      discounts: discount?.promotion_code ? [{ promotion_code: discount.promotion_code }] : [],
    };
    sessions.set(id, open);
    return open;
  };
  stripe.checkout.sessions.retrieve = async (id) => structuredClone({ ...sessions.get(id), params: undefined });
  stripe.checkout.sessions.expire = async (id) => Object.assign(sessions.get(id), { status: "expired" });
  stripe.paymentIntents.retrieve = async () => ({ status: "succeeded" });
});

test.beforeEach(async () => {
  jar.clear();
  mails = [];
  mailFails = null;
  Object.assign(session, { user: null, staff: false });
  await setCreatorsEnabled(true, STAFF);
  await setGiftCardSpending(true, STAFF);
});

test.after(() => {
  globalThis.fetch = nativeFetch;
  rest?.close();
  db.drop();
});

test("an application is saved, confirmed and sent to the owner, without a working code", async () => {
  const input = application({ email: " Sam@Example.com ", instagram: "https://www.instagram.com/Sam.Drives/?hl=en", tiktok: "@samdrives" });
  assert.deepEqual(await apply(input), { status: 200, body: { ok: true } });
  const row = await byEmail("sam@example.com");
  assert.deepEqual(
    [row.status, row.code, row.instagram, row.tiktok, row.test_mode, row.promotion_code_id],
    ["applied", input.code.toUpperCase(), "sam.drives", "samdrives", true, null]
  );
  assert.ok(row.email_sent_at);
  assert.equal(mailTo("sam@example.com", /got your creator application/).length, 1);
  const [alert] = mailTo("owner@example.com", /Creator application from Sam Driver/);
  assert.ok(alert.text.includes("https://shop.example/admin/creators") && alert.text.includes(row.code));
  assert.ok(!alert.text.includes(row.paypal_email));
  assert.equal(promotions.some((entry) => entry.code === row.code), false);
  await visit(row.code);
  assert.equal(jar.has(SAVED_CODE_COOKIE), false);
});

test("missing or wrong details are explained field by field", async () => {
  const wrong = await apply(application({ name: " ", email: "nope", country: "KP", instagram: "", paypalEmail: "", code: "ab", agree: false }));
  assert.equal(wrong.status, 400);
  assert.deepEqual(Object.keys(wrong.body.fieldErrors).sort(), ["agree", "code", "country", "email", "instagram", "name", "paypalEmail"]);
  const empty = await apply({ instagram: "", tiktok: "" });
  assert.deepEqual(empty.body.fieldErrors.country, ["Choose your country."]);
  assert.deepEqual(empty.body.fieldErrors.instagram, ["Add your Instagram or TikTok."]);
  const noAccount = await apply(application({ instagram: "", tiktok: "" }));
  assert.deepEqual([noAccount.status, Object.keys(noAccount.body.fieldErrors)], [400, ["instagram"]]);
  const badHandle = await apply(application({ instagram: "not a handle!" }));
  assert.ok(badHandle.body.fieldErrors.instagram);
  const bot = application({ website: "x" });
  assert.equal((await apply(bot)).status, 200);
  assert.equal(await byEmail(bot.email), undefined);
  assert.equal((await send(applyRoute, "/api/creators/apply", application(), { origin: "https://evil.example" })).status, 403);
});

test("codes that look like the shop's own, or are offensive, are refused", () => {
  for (const code of ["WELCOME10", "W3LCOME", "FRIEND15", "THANKS", "BACKAB2C3D", "M0T0RELEMENT", "SH1T15", "ABC", "TOOLONGFORACODE1", "MIKE-15", "MIKE 15"]) {
    assert.ok(creatorCodeProblem(code), code);
  }
  for (const code of ["MIKE15", "BACKROADS", "JDMSAM", "E30DAILY", "GT86"]) assert.equal(creatorCodeProblem(code), null, code);
});

test("a code or email can only be used once until the application is rejected", async () => {
  const first = await applied();
  const taken = await apply(application({ code: first.code.toLowerCase() }));
  assert.deepEqual([taken.status, Object.keys(taken.body.fieldErrors)], [409, ["code"]]);
  const again = await apply(application({ email: first.email }));
  assert.deepEqual([again.status, Object.keys(again.body.fieldErrors)], [409, ["email"]]);
  addPromotion("SUMMER26", 20).active = false;
  assert.equal((await apply(application({ code: "summer26" }))).status, 409);

  const race = application();
  const results = await Promise.all([apply(race), apply({ ...race, email: "other-racer@example.com" })]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);

  await decideCreator(first.id, "reject", STAFF);
  assert.equal(mailTo(first.email, /Your creator application/).length, 1);
  assert.equal((await apply(application({ email: first.email, code: first.code }))).status, 200);
});

test("while the programme is off, only staff can apply", async () => {
  await setCreatorsEnabled(false, STAFF);
  assert.equal((await apply(application())).status, 410);
  Object.assign(session, { user: { id: randomUUID(), email: STAFF }, staff: true });
  assert.equal((await apply(application())).status, 200);
  process.env.VERCEL_ENV = "preview";
  await setCreatorsEnabled(true, STAFF);
  session.staff = false;
  assert.equal((await apply(application())).status, 410);
  delete process.env.VERCEL_ENV;
});

test("approval makes one reusable 15% code, however often it is clicked", async () => {
  const row = await applied();
  mails = [];
  const results = await Promise.all([decideCreator(row.id, "approve", STAFF), decideCreator(row.id, "approve", STAFF)]);
  assert.deepEqual(results.map((result) => result.ok).sort(), [false, true]);
  assert.equal((await decideCreator(row.id, "approve", STAFF)).ok, false);
  const live = await byEmail(row.email);
  const own = promotions.filter((entry) => entry.code === row.code);
  assert.deepEqual([live.status, own.length, own[0].id, own[0].active], ["approved", 1, live.promotion_code_id, true]);
  assert.deepEqual([own[0].promotion.coupon.percent_off, own[0].params.max_redemptions, own[0].params.restrictions], [15, undefined, undefined]);
  const sent = mailTo(row.email);
  assert.equal(sent.length, 1);
  assert.ok(sent[0].text.includes(row.code) && sent[0].text.includes(`https://shop.example/c/${row.code}`));
  assert.ok(!(await listDiscounts()).some((discount) => discount.code === row.code));
});

test("a code taken after applying stops the approval", async () => {
  const row = await applied();
  const other = addPromotion(row.code, 50);
  const refused = await decideCreator(row.id, "approve", STAFF);
  assert.deepEqual([refused.ok, (await byEmail(row.email)).status], [false, "applied"]);
  other.active = false;
  assert.equal((await decideCreator(row.id, "approve", STAFF)).ok, true);
});

test("a failed email doesn't undo the approval and can be sent again", async () => {
  const row = await applied();
  mailFails = /You're in/;
  const result = await decideCreator(row.id, "approve", STAFF);
  assert.ok(result.ok && /couldn't be sent/.test(result.message));
  assert.ok((await byEmail(row.email)).email_error);
  mailFails = null;
  assert.equal((await decideCreator(row.id, "resend", STAFF)).ok, true);
  assert.equal(mailTo(row.email, /You're in/).length, 1);
  assert.equal((await byEmail(row.email)).email_error, null);

  const bounced = application();
  await sql(`insert into public.marketing_suppressions values('${bounced.email}','bounced','test')`);
  await apply(bounced);
  assert.equal(mailTo(bounced.email).length, 0);
});

test("pausing stops the code and the link, and resuming brings them back", async () => {
  const creator = await approved();
  assert.equal((await decideCreator(creator.id, "pause", STAFF)).ok, true);
  assert.equal((await decideCreator(creator.id, "pause", STAFF)).ok, false);
  assert.equal(promotionOf(creator).active, false);
  await visit(creator.code);
  assert.equal(jar.has(SAVED_CODE_COOKIE), false);
  jar.set(SAVED_CODE_COOKIE, creator.code);
  const { orderId, open } = await start();
  assert.deepEqual([open.discounts, (await orderRow(orderId)).creator_id, jar.has(SAVED_CODE_COOKIE)], [[], null, false]);
  await decideCreator(creator.id, "resume", STAFF);
  await visit(creator.code);
  assert.equal(jar.get(SAVED_CODE_COOKIE), creator.code);
});

test("an application from the other Stripe mode can't be decided here", async () => {
  const row = await applied();
  await sql(`update public.creators set test_mode=false where id='${row.id}'`, "postgres");
  assert.equal((await decideCreator(row.id, "approve", STAFF)).ok, false);
  await sql(`update public.creators set status='approved', promotion_code_id='promo_live_${row.id}' where id='${row.id}'`, "postgres");
  await visit(row.code);
  assert.equal(jar.has(SAVED_CODE_COOKIE), false);
});

test("the link saves the code for 30 days, and the last creator wins", async () => {
  const [first, second] = [await approved(), await approved()];
  await visit(first.code.toLowerCase());
  assert.equal(jar.get(SAVED_CODE_COOKIE), first.code);
  const response = await visit(second.code);
  assert.equal(jar.get(SAVED_CODE_COOKIE), second.code);
  assert.equal(response.headers.get("location"), "https://shop.example/");
  const expires = Date.parse(/Expires=([^;]+)/i.exec(response.headers.getSetCookie()[0])[1]);
  assert.ok(Math.abs(expires - Date.now() - 30 * DAY) < DAY / 2);
  await visit("NOBODY99");
  assert.equal(jar.get(SAVED_CODE_COOKIE), second.code);

  const shown = await (await savedCode.GET(new Request("https://shop.example/api/saved-code"))).json();
  assert.deepEqual(shown, { saved: { code: second.code, percentOff: 15, expiresAt: null }, creatorCodes: true });
  assert.deepEqual(await (await firstOrder.GET()).json(), { eligible: false });
  assert.equal((await orderRow((await start()).orderId)).creator_id, second.id);
});

test("the cart accepts a creator's code and nothing else", async () => {
  const creator = await approved();
  addPromotion("OTHER20", 20);
  assert.equal((await call(savedCode, "/api/saved-code", { code: "OTHER20" })).status, 404);
  assert.equal(jar.has(SAVED_CODE_COOKIE), false);
  const entered = await call(savedCode, "/api/saved-code", { code: ` ${creator.code.toLowerCase()} ` });
  assert.deepEqual([entered.status, jar.get(SAVED_CODE_COOKIE)], [200, creator.code]);
});

test("email links can't be used to save a creator code, so other pages keep their code parameter", async () => {
  const { NextRequest } = require("next/server");
  const response = await proxy(new NextRequest("https://shop.example/products?code=MIKE15")).catch(() => null);
  assert.ok(!response?.headers.get("location"));
  const welcome = await proxy(new NextRequest("https://shop.example/products?code=WELCOME-ABC234"));
  assert.match(welcome.headers.get("set-cookie"), /WELCOME-ABC234/);
});

test("the code takes 15% off every order, repeat orders and the creator's own included", async () => {
  const creator = await approved();
  for (const email of ["repeat@example.com", "repeat@example.com", creator.email]) {
    jar.clear();
    await visit(creator.code);
    const { orderId, open } = await start();
    assert.equal(open.params.allow_promotion_codes, undefined);
    await pay(open, email);
    const row = await orderRow(orderId);
    assert.deepEqual([row.creator_id, row.discount_code, row.amount_discount], [creator.id, creator.code, Math.round((row.total - row.amount_shipping) * 0.15)]);
    assert.ok(row.paid_at);
  }
});

test("a code typed on Stripe decides who the order belongs to", async () => {
  const creator = await approved();
  const typed = await start();
  assert.equal(typed.open.params.allow_promotion_codes, true);
  typeAtStripe(typed.open, promotionOf(creator));
  await pay(typed.open);
  assert.equal((await orderRow(typed.orderId)).creator_id, creator.id);

  const other = await start();
  typeAtStripe(other.open, addPromotion("PLAIN20", 20));
  await pay(other.open);
  const none = await start();
  await pay(none.open);
  for (const { orderId } of [other, none]) assert.equal((await orderRow(orderId)).creator_id, null);
});

test("the code replaces a bundle price it beats, and never adds to it", async () => {
  const creator = await approved();
  await visit(creator.code);
  const items = [...bundle(), item(), item(), item(), item(), item()];
  const { orderId, open } = await start(items);
  assert.equal(open.items, 6 * 4000 + 9000 + 7 * 750);
  assert.equal(open.total_details.amount_discount, Math.round(open.items * 0.15));
  assert.equal((await orderRow(orderId)).creator_id, creator.id);
});

test("a better bundle price stays, and the order still belongs to the creator", async () => {
  const creator = await approved();
  const plain = await start(bundle());
  await visit(creator.code);
  const { orderId, open } = await start(bundle());
  assert.equal(open.amount_total, plain.open.amount_total);
  assert.deepEqual([open.discounts, open.params.allow_promotion_codes, open.params.after_expiration.recovery], [[], undefined, { enabled: true }]);
  await pay(open);
  const row = await orderRow(orderId);
  assert.deepEqual([row.creator_id, row.amount_discount, row.discount_code], [creator.id, 0, null]);
});

async function giftCard(amount) {
  const code = codes.generateGiftCardCode();
  const card = await one(`select * from public.issue_gift_card('${randomUUID()}','${codes.hashGiftCardCode(code)}','${codes.encryptGiftCardCode(code)}','${code.slice(-4)}','gift_card','admin',${amount},null)`);
  await sql(`insert into public.gift_card_purchases(status,amount,gift_card_id,test_mode,recipient_name,recipient_email,sender_name,buyer_email,paid_at)
    values('paid',${amount},'${card.id}',true,'Sam','sam@example.com','Alex','buyer@example.com',now())`, "postgres");
  return code;
}

test("the code works with a gift card, for products and for bundles", async () => {
  const creator = await approved();
  const quote = async (items, change) => (await call(cart, "/api/cart/gift-cards", { items, shippingMethod: "standard", change })).body.quote;

  await visit(creator.code);
  const linked = await quote([item()], { type: "add", code: await giftCard(1000) });
  assert.deepEqual([linked.discount.code, linked.discount.amount, linked.needsEmail], [creator.code, Math.round(linked.subtotal * 0.15), false]);
  const first = await start([item()], { giftCardTotal: linked.due });
  await pay(first.open);
  const row = await orderRow(first.orderId);
  assert.deepEqual([row.creator_id, row.discount_code, row.gift_card_amount], [creator.id, creator.code, 1000]);

  jar.clear();
  await quote(bundle(), { type: "add", code: await giftCard(1000) });
  const typed = await quote(bundle(), { type: "discount", code: creator.code });
  assert.deepEqual([typed.discount, typed.discountCode], [null, creator.code]);
  const second = await start(bundle(), { giftCardTotal: typed.due });
  await pay(second.open);
  assert.equal((await orderRow(second.orderId)).creator_id, creator.id);

  jar.clear();
  await visit(creator.code);
  await quote([item()], { type: "add", code: await giftCard(1000) });
  addPromotion("BETTER30", 30);
  const replaced = await quote([item()], { type: "discount", code: "BETTER30" });
  const third = await start([item()], { giftCardTotal: replaced.due });
  assert.equal((await orderRow(third.orderId)).creator_id, null);
});

test("only signed-in staff can decide, and tables are closed to everyone else", async () => {
  const row = await applied();
  const form = new FormData();
  form.set("id", row.id);
  form.set("decision", "approve");
  assert.equal((await decideCreatorAction(null, form)).ok, false);
  Object.assign(session, { user: { id: randomUUID(), email: STAFF }, staff: true });
  assert.equal((await decideCreatorAction(null, form)).ok, true);
  assert.equal((await byEmail(row.email)).decided_by, STAFF);
  const off = new FormData();
  off.set("enabled", "false");
  assert.equal((await setCreatorsAction(null, off)).ok, true);
  assert.equal(await sql("select enabled from public.creator_settings"), "f");
  for (const role of ["anon", "authenticated"]) {
    for (const table of ["creators", "creator_settings"]) await assert.rejects(sql(`select * from public.${table}`, role), /permission denied/);
  }
  await assert.rejects(sql(`update public.creators set paypal_email='x@example.com'`), /permission denied/);
  await assert.rejects(sql(`delete from public.creators`), /permission denied/);
});
