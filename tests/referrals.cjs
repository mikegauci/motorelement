const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { createHmac, randomUUID } = require("node:crypto");
const { createDatabase } = require("./support/postgres.cjs");
const { startRestServer } = require("./support/postgrest.cjs");
require("./support/nextServerStub.cjs");
const { jar } = require("./support/nextStubs.cjs");
const { session } = require("./support/authStub.cjs");
const { SHOP_SCHEMA, STORAGE_SCHEMA } = require("./support/shopSchema.cjs");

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
    "next/server": path.resolve(__dirname, "support/nextServerStub.cjs"),
    "next/headers": stubs,
    "next/cache": stubs,
    "@/lib/auth/admin": path.resolve(__dirname, "support/authStub.cjs"),
    "@/lib/shop/productSlugs": path.resolve(__dirname, "../lib/shop/productSlugs.ts"),
    "@": path.resolve(__dirname, ".."),
  },
});
const { getStripe } = load("../lib/stripe/client");
const codes = load("../lib/giftCards/codes");
const { setGiftCardSpending } = load("../lib/giftCards/sales");
const { readWallet } = load("../lib/giftCards/wallet");
const { setReferralsEnabled } = load("../lib/referrals/settings");
const { referralUrlFor, referralSummaryFor } = load("../lib/referrals/links");
const { sweepReferrals } = load("../lib/referrals/settle");
const { processFirstOrderSignup } = load("../lib/conversion/signup");
const { processDueMarketingEmails } = load("../lib/marketing/queue");
const { refundOrder, cancelOrder } = load("../lib/orders/adminOperations");
const { listReferrals } = load("../lib/supabase/queries/referrals");
const { SAVED_CODE_COOKIE } = load("../lib/conversion/savedCode");
const { decideReferralAction } = load("../app/(admin)/admin/referrals/actions");
const claimRoute = load("../app/api/referrals/claim/route");
const creditRoute = load("../app/api/referrals/credit/route");
const checkout = load("../app/api/checkout/route");
const cart = load("../app/api/cart/gift-cards/route");
const stripeWebhook = load("../app/api/webhooks/stripe/route");
const printifyWebhook = load("../app/api/webhooks/printify/route");
const cron = load("../app/api/cron/marketing-emails/route");

const db = createDatabase("referrals_app");
const { sql } = db;
const nativeFetch = globalThis.fetch;
const admin = { email: "staff@example.com" };
const TEE = randomUUID();
const PHOTO = `${DATABASE_URL}/storage/v1/object/public/car-images/photo.png`;

let rest;
let mails = [];
let mailFails = null;
let ip = 0;
const sessions = new Map();
const intents = new Map();
const coupons = new Map();
const promotions = [];

const json = async (query) => JSON.parse(await sql(`select coalesce(json_agg(r), '[]') from (${query}) r`));
const one = async (query) => (await json(query))[0];
const mailTo = (address, pattern = /./) => mails.filter((mail) => [mail.to].flat().includes(address) && pattern.test(mail.subject));
const alerts = (pattern) => mailTo("owner@example.com", pattern);
const person = (name) => `${name}-${randomUUID().slice(0, 8)}@example.com`;
const referralOf = (email) => one(`select * from public.referrals where friend_email='${email}'`);
const item = () => ({
  productId: TEE,
  size: "M",
  color: "Black",
  quantity: 1,
  illustrationMode: "designer",
  designer: { artworkSide: "front", customerPhotoUrl: PHOTO },
});

function send(route, url, body, headers = {}) {
  return route.POST(
    new Request(`https://shop.example${url}`, {
      method: "POST",
      headers: { origin: "https://shop.example", "content-type": "application/json", "x-forwarded-for": `10.2.${Math.floor(ip / 250)}.${(ip += 1) % 250}`, ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    })
  );
}

async function call(route, url, body) {
  const response = await send(route, url, body);
  for (const cookie of response.headers.getSetCookie()) {
    const [pair, ...attributes] = cookie.split("; ");
    const [name, value] = [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)];
    if (!value || attributes.some((entry) => entry.startsWith("Expires=Thu, 01 Jan 1970"))) jar.delete(name);
    else jar.set(name, decodeURIComponent(value));
  }
  return { status: response.status, body: await response.json() };
}

async function referrer(street = `${randomUUID().slice(0, 6)} Elm St`) {
  const email = person("referrer");
  await sql(`insert into public.orders(total,status,customer_email,paid_at,stripe_session_id,shipping_address)
    values(5000,'delivered','${email}',now(),'cs_test_${randomUUID()}','${JSON.stringify({ line1: street, postalCode: "78701", country: "US" })}')`);
  const url = await referralUrlFor(email);
  return { email, url, street, code: url.split("/").pop() };
}

const claim = (link, email) => call(claimRoute, "/api/referrals/claim", { code: link.code, email });

async function invited(link, email = person("friend")) {
  assert.equal((await claim(link, email)).status, 200);
  const row = await referralOf(email.toLowerCase());
  return { email, code: row.promotion_code, id: row.id };
}

function stripeEvent(type, object) {
  const payload = JSON.stringify({ id: `evt_${randomUUID()}`, object: "event", type, data: { object } });
  const signature = getStripe().webhooks.generateTestHeaderString({ payload, secret: "whsec_fixture" });
  return send(stripeWebhook, "/api/webhooks/stripe", payload, { "stripe-signature": signature });
}

async function pay(open, email, street = `${randomUUID().slice(0, 6)} Oak St`) {
  const free = open.amount_total === 0;
  Object.assign(open, {
    status: "complete",
    payment_status: free ? "no_payment_required" : "paid",
    payment_intent: free ? null : open.payment_intent ?? `pi_${randomUUID()}`,
    customer_details: { email, name: "Alex Friend" },
    collected_information: { shipping_details: { name: "Alex Friend", address: { line1: street, city: "Austin", state: "TX", postal_code: "78701", country: "US" } } },
  });
  if (!free) intents.set(open.payment_intent, { status: "succeeded", amount: open.amount_total, currency: "usd", latest_charge: { id: `ch_${open.id}`, amount: open.amount_total, amount_refunded: 0, currency: "usd" } });
  const response = await stripeEvent("checkout.session.completed", { id: open.id, object: "checkout.session" });
  assert.equal(response.status, 200);
}

async function order(friend, street) {
  jar.clear();
  jar.set(SAVED_CODE_COOKIE, friend.code);
  const { status, body } = await call(checkout, "/api/checkout", { items: [item()], shippingMethod: "standard", shippingCountry: "US" });
  assert.equal(status, 200, JSON.stringify(body));
  const open = sessions.get(body.url.split("/").pop());
  await pay(open, friend.email, street);
  return { ...friend, orderId: body.orderId, open };
}

const ship = (orderId) =>
  sql(`update public.orders set status='shipped', shipped_at=now(), printify_order_id='pf_${orderId}', printify_status='fulfilled' where id='${orderId}'`);

function deliveredEvent(orderId, id = `pfe_${randomUUID()}`) {
  const payload = JSON.stringify({
    id,
    type: "order:shipment:delivered",
    created_at: new Date().toISOString(),
    resource: { id: `pf_${orderId}`, type: "order", data: { shop_id: 1, delivered_at: new Date().toISOString(), carrier: { code: "USPS", tracking_number: "1Z" }, skus: [] } },
  });
  const signature = `sha256=${createHmac("sha256", "printify_fixture").update(payload).digest("hex")}`;
  return send(printifyWebhook, "/api/webhooks/printify", payload, { "x-pfy-signature": signature });
}

async function deliver(orderId) {
  await ship(orderId);
  assert.equal((await deliveredEvent(orderId)).status, 200);
  assert.equal(await sql(`select status from public.orders where id='${orderId}'`), "delivered");
}

const creditCount = (orderId) => sql(`select count(*) from public.gift_cards where source='referral' and order_id='${orderId}'`);

async function released(link) {
  const friend = await order(await invited(link));
  await deliver(friend.orderId);
  const row = await referralOf(friend.email);
  assert.equal(row.status, "released");
  return { ...friend, cardId: row.gift_card_id };
}

const cardRow = (id) => one(`select * from public.gift_cards where id='${id}'`);
const runCron = () => cron.GET(new Request("https://shop.example/api/cron/marketing-emails", { headers: { authorization: "Bearer cron_fixture" } }));

test.before(async () => {
  await db.setup(`${SHOP_SCHEMA}${STORAGE_SCHEMA}
    insert into public.products(id,slug,name,type) values('${TEE}','tee','Tee','t-shirt');
    insert into public.product_variants(product_id,size,color,price) values('${TEE}','M','Black',4000);`);
  for (const file of ["20261225100526_gift_card_balances", "20261225104923_gift_card_purchases", "20261225174708_gift_card_spending", "20261225190403_gift_card_send_time", "20261225215714_refer_a_friend", "20261225234500_gift_reminders", "20261226081050_creator_applications", "20261226120000_creator_commissions", "20261226194447_shared_designs", "20261226210000_shared_design_ownership", "20261226221500_share_after_order", "20261227190000_customers_corner_listings", "20261228120000_customers_corner_fees", "20261228170000_customers_corner_commission"]) db.migrate(`${file}.sql`);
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
    if (!coupons.has(id)) throw new (load("../lib/stripe/client").Stripe.errors.StripeInvalidRequestError)({ code: "resource_missing", message: "No such coupon" });
    return { ...coupons.get(id), valid: true };
  };
  stripe.coupons.create = async (params) => (coupons.set(params.id, params), params);
  stripe.coupons.del = async (id) => coupons.delete(id);
  stripe.promotionCodes.create = async (params) => {
    const coupon = coupons.get(params.promotion.coupon);
    const entry = { ...params, id: `promo_${randomUUID()}`, active: true, customer: null, times_redeemed: 0, restrictions: { minimum_amount: null, minimum_amount_currency: null, ...params.restrictions }, promotion: { type: "coupon", coupon: { ...coupon, valid: true, amount_off: null, max_redemptions: null, times_redeemed: 0 } } };
    promotions.push(entry);
    return entry;
  };
  stripe.promotionCodes.list = async ({ code }) => ({ data: promotions.filter((entry) => entry.active && entry.code === code) });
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
      id, params, url: `https://checkout.stripe.com/c/${id}`, status: "open", metadata: params.metadata, payment_status: "unpaid", currency: "usd",
      amount_total: items - off + params.shipping_options[0].shipping_rate_data.fixed_amount.amount,
      total_details: { amount_discount: off },
      discounts: discount?.promotion_code ? [{ promotion_code: discount.promotion_code }] : [],
    };
    sessions.set(id, open);
    return open;
  };
  stripe.checkout.sessions.retrieve = async (id) => structuredClone({ ...sessions.get(id), params: undefined });
  stripe.checkout.sessions.expire = async (id) => Object.assign(sessions.get(id), { status: "expired" });
  stripe.paymentIntents.retrieve = async (id) => intents.get(id);
  stripe.refunds.create = async (params) => {
    intents.get(params.payment_intent).latest_charge.amount_refunded += params.amount;
    return { id: `re_${randomUUID()}`, amount: params.amount };
  };
});

test.beforeEach(async () => {
  jar.clear();
  mails = [];
  mailFails = null;
  Object.assign(session, { user: null, staff: false });
  await setReferralsEnabled(true, "staff@example.com");
  await setGiftCardSpending(true, "staff@example.com");
});

test.after(() => {
  globalThis.fetch = nativeFetch;
  rest?.close();
  db.drop();
});

test("a friend gets one emailed code, and asking again sends the same one", async () => {
  const link = await referrer();
  const friend = await invited(link, person("New.Friend"));
  await claim(link, friend.email);
  const sent = mailTo(friend.email.toLowerCase());
  assert.equal(sent.length, 2);
  for (const mail of sent) {
    assert.ok(mail.text.includes(friend.code) && mail.text.includes(`/products?code=${friend.code}`));
    assert.ok(!mail.text.includes(link.email) && !mail.html.includes(link.email));
    assert.match(mail.text, /Unsubscribe: https/);
  }
  const code = promotions.find((entry) => entry.code === friend.code);
  assert.deepEqual([code.max_redemptions, code.restrictions.first_time_transaction, code.promotion.coupon.percent_off], [1, true, 15]);
  assert.equal(await sql(`select count(*) from public.customers where email='${friend.email.toLowerCase()}'`), "0");
});

test("the answer never says who is already a customer, and nothing is sent to them", async () => {
  const [link, other] = [await referrer(), await referrer()];
  const complained = person("complained");
  await sql(`insert into public.marketing_suppressions values('${complained}','complained','test')`);
  const fresh = await claim(link, person("friend"));
  mails = [];
  for (const email of [link.email, other.email, complained]) {
    assert.deepEqual(await claim(link, email), fresh);
    assert.equal(mailTo(email).length, 0);
  }
});

test("two claims at once leave one working code", async () => {
  const link = await referrer();
  const email = person("friend");
  const before = promotions.length;
  await Promise.all([claim(link, email), claim(link, email), claim(link, email)]);
  assert.equal(promotions.slice(before).filter((entry) => entry.active).length, 1);
  const row = await referralOf(email);
  assert.equal(promotions.find((entry) => entry.id === row.promotion_code_id).active, true);
});

test("the switch, bad links and bad input are refused", async () => {
  const link = await referrer();
  assert.equal((await claim({ code: "AAAA2222" }, person("friend"))).status, 404);
  assert.equal((await claim({ code: "'; drop" }, person("friend"))).status, 404);
  assert.equal((await claim(link, "nope")).status, 400);
  const email = person("bot");
  assert.equal((await call(claimRoute, "/api/referrals/claim", { code: link.code, email, website: "x" })).status, 200);
  assert.equal(mailTo(email).length, 0);
  assert.equal((await send(claimRoute, "/api/referrals/claim", { code: link.code, email }, { origin: "https://evil.example" })).status, 403);
  await setReferralsEnabled(false, "staff@example.com");
  assert.equal((await claim(link, person("friend"))).status, 410);
  Object.assign(session, { user: { id: randomUUID(), email: "staff@example.com" }, staff: true });
  assert.equal((await claim(link, person("friend"))).status, 200);
});

test("a referred order takes 15% off, and delivery releases one $10 credit", async () => {
  const link = await referrer();
  const friend = await order(await invited(link));
  assert.equal(friend.open.params.customer_email, friend.email);
  assert.equal(friend.open.params.allow_promotion_codes, undefined);
  const row = await one(`select * from public.orders where id='${friend.orderId}'`);
  assert.equal(row.amount_discount, Math.round((row.total - row.amount_shipping) * 0.15));
  assert.equal(row.discount_code, friend.code);
  assert.equal((await referralOf(friend.email)).status, "pending");
  assert.equal(await creditCount(friend.orderId), "0");

  await deliver(friend.orderId);
  await deliveredEvent(friend.orderId);
  await sweepReferrals();
  await runCron();
  await stripeEvent("checkout.session.completed", { id: friend.open.id, object: "checkout.session" });
  assert.equal(await creditCount(friend.orderId), "1");

  const referral = await referralOf(friend.email);
  assert.equal(referral.status, "released");
  const card = await cardRow(referral.gift_card_id);
  assert.deepEqual([card.kind, card.source, card.balance], ["store_credit", "referral", 1000]);
  const days = (Date.parse(card.expires_at) - Date.now()) / 86400000;
  assert.ok(days > 364 && days < 367);

  const rewards = mailTo(link.email, /store credit/);
  assert.equal(rewards.length, 1);
  const code = codes.formatGiftCardCode(codes.decryptGiftCardCode(card.code_encrypted, card.code_hash));
  assert.ok(rewards[0].text.includes(code));
  assert.ok(!rewards[0].text.includes(friend.email));
});

test("a refund before delivery cancels the reward", async () => {
  const link = await referrer();
  const byStaff = await order(await invited(link));
  const total = byStaff.open.amount_total;
  assert.equal((await refundOrder({ orderId: byStaff.orderId, amount: total, reason: "", cancelPrintify: false }, admin)).ok, true);
  const byStripe = await order(await invited(link));
  const charge = intents.get(byStripe.open.payment_intent).latest_charge;
  await stripeEvent("charge.refunded", { ...charge, object: "charge", payment_intent: byStripe.open.payment_intent, refunded: true, amount_refunded: charge.amount });
  const cancelled = await order(await invited(link));
  assert.equal((await cancelOrder({ orderId: cancelled.orderId, reason: "" }, admin)).ok, true);

  for (const friend of [byStaff, byStripe, cancelled]) {
    const row = await referralOf(friend.email);
    assert.deepEqual([row.status, row.reason], ["cancelled", "refunded"]);
    await sweepReferrals();
    assert.equal(await creditCount(friend.orderId), "0");
  }
  assert.equal(alerts(/Referral credit was used/).length, 0);
});

test("a refund after release freezes the rest and tells the owner what was spent", async () => {
  const link = await referrer();
  const [untouched, spent] = [await released(link), await released(link)];
  await sql(`select public.adjust_gift_card('spend-${spent.cardId}','${spent.cardId}',-400,'staff','spent')`);
  for (const friend of [untouched, spent]) {
    await refundOrder({ orderId: friend.orderId, amount: friend.open.amount_total, reason: "", cancelPrintify: false }, admin);
    assert.equal((await cardRow(friend.cardId)).status, "disabled");
  }
  const warned = alerts(/Referral credit was used/);
  assert.equal(warned.length, 1);
  assert.ok(warned[0].text.includes(spent.orderId) && warned[0].text.includes("$4.00"));
});

test("the code works with a gift card, only for the email it was sent to", async () => {
  const link = await referrer();
  const friend = await invited(link);
  const code = codes.generateGiftCardCode();
  const card = await one(`select * from public.issue_gift_card('${randomUUID()}','${codes.hashGiftCardCode(code)}','${codes.encryptGiftCardCode(code)}','${code.slice(-4)}','gift_card','admin',1000,null)`);
  await sql(`insert into public.gift_card_purchases(status,amount,gift_card_id,test_mode,recipient_name,recipient_email,sender_name,buyer_email,paid_at)
    values('paid',1000,'${card.id}',true,'Sam','sam@example.com','Alex','buyer@example.com',now())`, "postgres");
  jar.set(SAVED_CODE_COOKIE, friend.code);
  const quote = (change) => call(cart, "/api/cart/gift-cards", { items: [item()], shippingMethod: "standard", change });
  const added = await quote({ type: "add", code });
  assert.deepEqual([added.body.quote.discount, added.body.quote.needsEmail], [null, true]);
  const wrong = await quote({ type: "email", email: person("someone") });
  assert.deepEqual([wrong.body.quote.discount, wrong.body.quote.needsEmail], [null, true]);
  assert.match(wrong.body.quote.discountNote, /different email/);
  const right = (await quote({ type: "email", email: friend.email.toUpperCase() })).body.quote;
  assert.equal(right.discount.amount, Math.round(right.subtotal * 0.15));

  const { body } = await call(checkout, "/api/checkout", { items: [item()], shippingMethod: "standard", shippingCountry: "US", giftCardTotal: right.due });
  const open = sessions.get(body.url.split("/").pop());
  assert.equal(open.params.customer_email, friend.email);
  await pay(open, friend.email);
  assert.equal((await referralOf(friend.email)).status, "pending");
  await deliver(body.orderId);
  assert.equal(await creditCount(body.orderId), "1");
});

test("a used code is dropped from the next checkout", async () => {
  const friend = await order(await invited(await referrer()));
  promotions.find((entry) => entry.code === friend.code).times_redeemed = 0;
  jar.set(SAVED_CODE_COOKIE, friend.code);
  const { body } = await call(checkout, "/api/checkout", { items: [item()], shippingMethod: "standard", shippingCountry: "US" });
  const { params } = sessions.get(body.url.split("/").pop());
  assert.deepEqual([params.discounts, params.customer_email], [undefined, undefined]);
  assert.equal(jar.has(SAVED_CODE_COOKIE), false);
});

test("the popup sends the friend their 15% code instead of a second offer", async () => {
  const friend = await invited(await referrer());
  mails = [];
  assert.equal(await processFirstOrderSignup(friend.email, null), "sent");
  assert.equal(mailTo(friend.email).length, 1);
  assert.ok(mailTo(friend.email)[0].text.includes(friend.code));
  assert.equal(await sql(`select count(*) from public.first_order_signups where email='${friend.email}'`), "0");
  assert.equal(await sql(`select marketing_consent from public.customers where email='${friend.email}'`), "t");

  const stranger = person("stranger");
  assert.equal(await processFirstOrderSignup(stranger, null), "sent");
  assert.match(mailTo(stranger)[0].text, /WELCOME-/);
});

test("reminders for the 10% code stop once a friend has the 15% one", async () => {
  const email = person("friend");
  await processFirstOrderSignup(email, null);
  await invited(await referrer(), email);
  mails = [];
  await sql(`update public.first_order_signups set created_at=now()-interval '3 days 1 hour' where email='${email}'`);
  await processDueMarketingEmails();
  const row = await one(`select status, skip_reason from public.marketing_emails where email='${email}' and step=1`);
  assert.deepEqual([row.status, row.skip_reason], ["cancelled", "has_referral_code"]);
  assert.equal(mailTo(email).length, 0);
});

async function delivered(email, days, changes = "") {
  const id = randomUUID();
  await sql(`insert into public.orders(id,total,status,customer_email,paid_at,delivered_at,stripe_session_id,marketing_opt_in)
    values('${id}',5000,'delivered','${email}',now()-interval '20 days',now()-interval '${days} days','cs_test_${randomUUID()}',true)`);
  if (changes) await sql(`update public.orders set ${changes} where id='${id}'`);
  return id;
}

async function consent(email, granted = true, source = "checkout") {
  await sql(`delete from public.customers where email='${email}'`);
  await sql(`insert into public.customers(email,marketing_consent,marketing_consent_at,marketing_consent_source)
    values('${email}',${granted},now(),'${source}')`);
}

const invites = (email) => mailTo(email, /Give a friend/);
const inviteRow = (email) => one(`select status, skip_reason from public.marketing_emails where flow='referral_invite' and email='${email}'`);

test("the invite goes out once, a week after delivery, and respects unsubscribes and the switch", async () => {
  const [ready, early, old, refunded, out, later] = ["ready", "early", "old", "refunded", "out", "later"].map(person);
  for (const email of [ready, early, old, refunded, out, later]) await consent(email);
  await delivered(ready, 7.1);
  await delivered(ready, 8);
  await delivered(early, 6);
  await delivered(old, 11);
  await delivered(refunded, 7.1, "amount_refunded=500");
  await delivered(out, 7.1);
  await sql(`insert into public.marketing_suppressions values('${out}','unsubscribed','test')`);

  await setReferralsEnabled(false, "staff@example.com");
  await processDueMarketingEmails();
  assert.equal(await sql("select count(*) from public.marketing_emails where flow='referral_invite'"), "0");
  await setReferralsEnabled(true, "staff@example.com");
  await processDueMarketingEmails();
  await processDueMarketingEmails();
  assert.equal(invites(ready).length, 1);
  assert.ok(invites(ready)[0].text.includes(await referralUrlFor(ready)));
  for (const email of [early, old, refunded, out]) assert.equal(invites(email).length, 0, email);

  await sql(`update public.marketing_emails set sent_at=now()-interval '3 days' where email='${ready}'`);
  await delivered(ready, 7.2);
  await delivered(later, 7.2);
  await processDueMarketingEmails();
  assert.equal(invites(ready).length, 1);
  assert.equal(invites(later).length, 1);
});

test("only buyers who agreed to marketing emails get the invite", async () => {
  const [ticked, mixedCase, unticked, popupOnly, withdrawn, unknown, second] =
    ["ticked", "mixed", "unticked", "popup", "withdrawn", "unknown", "second"].map(person);
  for (const email of [ticked, mixedCase, second]) await consent(email);
  await consent(popupOnly, true, "newsletter");
  await consent(withdrawn, false, "newsletter");
  await sql(`insert into public.customers(email) values('${unticked}')`);
  await delivered(ticked, 7.1);
  await delivered(mixedCase.toUpperCase(), 7.1);
  await delivered(unticked, 7.1, "marketing_opt_in=false");
  await delivered(popupOnly, 7.1, "marketing_opt_in=false");
  await delivered(withdrawn, 7.1);
  await delivered(unknown, 7.1);
  await delivered(second, 8, "marketing_opt_in=false");
  await delivered(second, 7.1);
  await processDueMarketingEmails();
  for (const email of [ticked, mixedCase, popupOnly, second]) assert.equal(invites(email).length, 1, email);
  for (const email of [unticked, withdrawn, unknown]) {
    assert.equal(invites(email).length, 0, email);
    assert.equal(await sql(`select count(*) from public.marketing_emails where flow='referral_invite' and email='${email}'`), "0", email);
  }
});

test("an invite already queued is cancelled when the buyer never agreed or changed their mind", async () => {
  const [unticked, unknown, withdrawn, agreed] = ["unticked", "unknown", "withdrawn", "agreed"].map(person);
  const queue = async (email, changes) => {
    const id = await delivered(email, 7.1, changes);
    await sql(`insert into public.marketing_emails(flow,step,email,order_id,send_after)
      values('referral_invite',5,'${email}','${id}',now()-interval '1 minute')`);
  };
  await sql(`insert into public.customers(email) values('${unticked}')`);
  await queue(unticked, "marketing_opt_in=false");
  await queue(unknown);
  await consent(withdrawn, false, "admin");
  await queue(withdrawn);
  await consent(agreed);
  await queue(agreed);
  await processDueMarketingEmails();
  assert.deepEqual(await inviteRow(unticked), { status: "cancelled", skip_reason: "no_marketing_consent" });
  assert.deepEqual(await inviteRow(unknown), { status: "cancelled", skip_reason: "no_marketing_consent" });
  assert.deepEqual(await inviteRow(withdrawn), { status: "cancelled", skip_reason: "suppressed_consent_withdrawn" });
  assert.equal((await inviteRow(agreed)).status, "sent");
  for (const email of [unticked, unknown, withdrawn]) assert.equal(mailTo(email).length, 0, email);
  assert.equal(invites(agreed).length, 1);
});

test("the account shows the credit, and only its owner can add it to the cart", async () => {
  const link = await referrer();
  const { cardId } = await released(link);
  const summary = await referralSummaryFor(link.email);
  assert.deepEqual([summary.url, summary.waiting, summary.earned, summary.credits.length], [link.url, 0, 1, 1]);
  assert.deepEqual([summary.credits[0].id, summary.credits[0].available], [cardId, 1000]);
  assert.ok(!JSON.stringify(summary).includes("friend"));

  jar.clear();
  const use = () => call(creditRoute, "/api/referrals/credit", { creditId: cardId });
  assert.equal((await use()).status, 401);
  session.user = { id: randomUUID(), email: (await referrer()).email, email_confirmed_at: "2026-01-01" };
  assert.equal((await use()).status, 404);
  session.user = { ...session.user, email: link.email };
  assert.equal((await use()).status, 200);
  assert.equal((await use()).status, 200);
  assert.deepEqual((await readWallet()).cards, [cardId]);
  const { body } = await call(cart, "/api/cart/gift-cards", { items: [item()], shippingMethod: "standard" });
  assert.equal(body.quote.giftCardAmount, 1000);
  await setGiftCardSpending(false, "staff@example.com");
  jar.clear();
  assert.equal((await use()).status, 409);
});

test("an order to the referrer's address waits for staff", async () => {
  const link = await referrer("5 Shared Lane");
  const [approved, rejected] = [await order(await invited(link), "5 shared lane"), await order(await invited(link), "5 Shared Lane.")];
  await deliver(approved.orderId);
  assert.equal(alerts(/needs your review/).length, 2);
  assert.equal(await creditCount(approved.orderId), "0");
  const { data } = await listReferrals({ page: 1, pageSize: 25, from: 0, to: 24, q: link.email, sort: { column: "created_at", ascending: false }, filters: { status: "review" } });
  assert.equal(data.rows.length, 2);
  assert.equal(data.rows[0].link.email, link.email);

  const decide = (id, approve) => {
    const form = new FormData();
    form.set("id", id);
    form.set("approve", String(approve));
    return decideReferralAction(null, form);
  };
  assert.equal((await decide(approved.id, true)).ok, false);
  Object.assign(session, { user: { id: randomUUID(), email: "staff@example.com" }, staff: true });
  assert.match((await decide(approved.id, true)).message, /was released/);
  assert.equal((await decide(approved.id, true)).ok, false);
  assert.equal((await decide(rejected.id, false)).ok, true);
  await deliver(rejected.orderId);
  assert.deepEqual([await creditCount(approved.orderId), await creditCount(rejected.orderId)], ["1", "0"]);
});

test("a failed reward email is retried, and an unsubscribed referrer still gets the credit", async () => {
  const [link, quiet] = [await referrer(), await referrer()];
  await sql(`insert into public.marketing_suppressions values('${quiet.email}','unsubscribed','test')`);
  mailFails = /store credit/;
  const friend = await released(link);
  assert.ok((await referralOf(friend.email)).reward_email_error);
  mailFails = null;
  await sweepReferrals();
  await sweepReferrals();
  assert.equal(mailTo(link.email, /store credit/).length, 1);

  const silent = await released(quiet);
  await sweepReferrals();
  assert.equal(mailTo(quiet.email).length, 0);
  assert.match((await referralOf(silent.email)).reward_email_error, /unsubscribed/);
  assert.equal((await referralSummaryFor(quiet.email)).credits.length, 1);
});

test("a missed webhook is caught by the schedule, also with the switch off", async () => {
  const link = await referrer();
  const friend = await order(await invited(link));
  await setReferralsEnabled(false, "staff@example.com");
  await sql(`update public.orders set status='delivered', delivered_at=now() where id='${friend.orderId}'`);
  const response = await runCron();
  assert.equal(response.status, 200);
  assert.equal(await creditCount(friend.orderId), "1");
});

test("referral invites continue beyond a full page without consent", async () => {
  await setReferralsEnabled(true, "staff@example.com");
  const email = person("later-page");
  await consent(email);
  await delivered(email, 7.1);
  await sql(`insert into public.orders(total,status,customer_email,delivered_at,created_at)
    select 4000,'delivered','silent'||i||'@example.com',now()-interval '9 days',now()-interval '12 days'
    from generate_series(1,200) i`);
  await processDueMarketingEmails();
  // The separate delivery batch can be full of review requests from the same orders.
  const invite = await inviteRow(email);
  assert.ok(["scheduled", "sent"].includes(invite?.status), JSON.stringify(invite));
  assert.equal(await sql("select count(*) from public.marketing_emails where flow='referral_invite' and email like 'silent%@example.com'"), "0");
});

test("skipped reward recipients do not consume referral retry slots", async () => {
  const owner = await referrer();
  mailFails = /store credit/;
  const friend = await released(owner);
  mailFails = null;
  const row = await referralOf(friend.email);
  await sql(`with cards as (
    insert into public.gift_cards(kind,source,code_hash,code_encrypted,code_last4,initial_amount,balance)
      select 'store_credit','referral','skipped-'||i,'fixture','1234',1000,1000 from generate_series(1,501) i
      returning id
    )
    insert into public.referrals(link_id,test_mode,status,gift_card_id,released_at,reward_email_error)
      select '${row.link_id}',true,'released',id,now()-interval '1 day','skipped: unsubscribed' from cards`, "postgres");
  await sweepReferrals();
  await sweepReferrals();
  assert.equal(mailTo(owner.email, /store credit/).length, 1);
});
