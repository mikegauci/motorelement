const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { createDatabase } = require("./support/postgres.cjs");
const { startRestServer } = require("./support/postgrest.cjs");

Object.assign(process.env, {
  GIFT_CARD_SECRET: "test-only-gift-card-secret-not-for-production",
  STRIPE_SECRET_KEY: "sk_test_fixture",
  STRIPE_WEBHOOK_SECRET: "whsec_fixture",
  RESEND_API_KEY: "re_fixture",
  ADMIN_ALERT_EMAIL: "owner@example.com",
  SITE_URL: "https://shop.example",
  SUPABASE_SERVICE_ROLE_KEY: "fixture",
  PRINTIFY_API_KEY: "fixture",
  PRINTIFY_SHOP_ID: "1",
});
for (const name of ["SUPABASE_SECRET_KEY", "NEXT_PUBLIC_POSTHOG_KEY", "VERCEL_ENV", "VERCEL"]) delete process.env[name];

const load = require("jiti")(__filename, {
  alias: {
    "@/lib/shop/productSlugs": path.resolve(__dirname, "../lib/shop/productSlugs.ts"),
    "@": path.resolve(__dirname, ".."),
  },
});
const { getStripe } = load("../lib/stripe/client");
const balance = load("../lib/giftCards/balance");
const deliveries = load("../lib/giftCards/deliveries");
const sales = load("../lib/giftCards/sales");
const options = load("../lib/giftCards/options");
const { giftCardPurchaseSchema } = load("../lib/giftCards/purchaseInput");
const { giftCardPrintUrl, verifyPrintToken } = load("../lib/giftCards/printLink");
const templates = load("../lib/email/templates/giftCardEmails");
const webhook = load("../app/api/webhooks/stripe/route");
const checkout = load("../app/api/gift-cards/checkout/route");
const balanceCheck = load("../app/api/gift-cards/balance/route");

const db = createDatabase("gift_card_purchases");
const { sql } = db;
const nativeFetch = globalThis.fetch;
const realNow = Date.now;
const sessions = new Map();
let rest;
let requests = [];
let resendFails = false;
let checkoutIp = 0;
let salesAfterMigration;

const mailTo = (address) =>
  requests.filter((mail) => [mail.body.to].flat().includes(address));
const alerts = (pattern) => mailTo("owner@example.com").filter((mail) => pattern.test(mail.body.subject));
const json = async (query) => JSON.parse(await sql(`select coalesce(json_agg(r), '[]') from (${query}) r`));
const purchaseRow = async (id) => (await json(`select * from public.gift_card_purchases where id='${id}'`))[0];
const cardRow = async (id) => (await json(`select * from public.gift_cards where id='${id}'`))[0];
const emailRows = (id) => json(`select * from public.gift_card_emails where purchase_id='${id}' order by created_at, kind`);
const setSwitch = (on) => sql(`update public.gift_card_settings set sales_enabled=${on}`);

const input = (changes = {}) => ({
  amount: 5000,
  recipientName: "Sam",
  recipientEmail: `sam-${randomUUID()}@example.com`,
  senderName: "Alex",
  message: "Enjoy",
  delivery: null,
  ...changes,
});

function post(route, url, body, headers = {}) {
  return route.POST(
    new Request(`https://shop.example${url}`, {
      method: "POST",
      headers: { origin: "https://shop.example", "content-type": "application/json", "x-forwarded-for": `10.0.0.${(checkoutIp += 1)}`, ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    })
  );
}

async function startPurchase(changes) {
  const response = await post(checkout, "/api/gift-cards/checkout", input(changes));
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  return sessions.get(body.url.split("/").pop());
}

function sendEvent(type, object, id = `evt_${randomUUID()}`) {
  const payload = JSON.stringify({ id, object: "event", type, data: { object } });
  const signature = getStripe().webhooks.generateTestHeaderString({ payload, secret: "whsec_fixture" });
  return post(webhook, "/api/webhooks/stripe", payload, { "stripe-signature": signature });
}

const pay = (session, id) => {
  Object.assign(session, { payment_status: "paid", status: "complete" });
  return sendEvent("checkout.session.completed", { id: session.id, object: "checkout.session" }, id);
};
const refund = (session, amount) =>
  sendEvent("charge.refunded", {
    id: `ch_${session.id}`,
    object: "charge",
    payment_intent: session.payment_intent,
    amount_refunded: amount,
    metadata: session.metadata,
  });

async function buy(changes) {
  const session = await startPurchase(changes);
  assert.equal((await pay(session)).status, 200);
  return { session, purchase: await purchaseRow(session.metadata.giftCardPurchaseId) };
}

async function at(time, run) {
  Date.now = () => Date.parse(time);
  try {
    return await run();
  } finally {
    Date.now = realNow;
  }
}

test.before(async () => {
  await db.setup(`
    create table public.customers(id uuid primary key default gen_random_uuid(), email text unique,
      name text not null default '', anonymised_at timestamptz);
    create table public.orders(id uuid primary key);
    create table public.stripe_events(id text primary key, type text, received_at timestamptz not null default now(), processed_at timestamptz);`);
  db.migrate("20261225100526_gift_card_balances.sql");
  db.migrate("20261225104923_gift_card_purchases.sql");
  db.migrate("20261225190403_gift_card_send_time.sql");
  salesAfterMigration = await sql("select sales_enabled from public.gift_card_settings");
  rest = await startRestServer(sql);
  process.env.NEXT_PUBLIC_SUPABASE_URL = rest.url;

  globalThis.fetch = async (target, init) => {
    const url = String(target instanceof Request ? target.url : target);
    if (url.startsWith(rest.url)) return nativeFetch(target, init);
    assert.ok(url.startsWith("https://api.resend.com/emails"), `Unexpected request: ${url}`);
    const mail = JSON.parse(init.body);
    if (resendFails && ![mail.to].flat().includes("owner@example.com")) return Response.json({ statusCode: 500, name: "application_error", message: "Resend is down" }, { status: 500 });
    requests.push({ key: new Headers(init.headers).get("idempotency-key"), body: mail });
    return Response.json({ id: randomUUID() });
  };

  const stripe = getStripe();
  stripe.checkout.sessions.create = async (params) => {
    const id = `cs_test_${randomUUID()}`;
    const session = {
      id,
      object: "checkout.session",
      params,
      url: `https://checkout.stripe.com/c/${id}`,
      metadata: params.metadata,
      payment_status: "unpaid",
      livemode: false,
      currency: "usd",
      amount_total: params.line_items[0].price_data.unit_amount,
      payment_intent: `pi_${randomUUID()}`,
      customer_details: { email: `Buyer-${id}@Example.com`, name: "Alex Buyer" },
    };
    sessions.set(id, session);
    return session;
  };
  stripe.checkout.sessions.retrieve = async (id) => structuredClone({ ...sessions.get(id), params: undefined });
});

test.beforeEach(async () => {
  requests = [];
  resendFails = false;
  await setSwitch(true);
});

test.after(() => {
  globalThis.fetch = nativeFetch;
  rest?.close();
  db.drop();
});

test("sales start off, and nobody can buy until they are turned on", async () => {
  assert.equal(salesAfterMigration, "f");
  await sales.setGiftCardSales(false, "staff@example.com");
  assert.equal(await sales.giftCardAccess(), "closed");
  const before = sessions.size;
  assert.equal((await post(checkout, "/api/gift-cards/checkout", input())).status, 404);
  assert.equal(sessions.size, before);

  await sales.setGiftCardSales(true, "staff@example.com");
  const setting = (await sales.getGiftCardSwitches()).sales;
  assert.deepEqual([setting.enabled, setting.updatedBy], [true, "staff@example.com"]);
  assert.equal(await sales.giftCardAccess(), "open");
  process.env.VERCEL_ENV = "preview";
  try {
    assert.equal(await sales.giftCardAccess(), "closed");
  } finally {
    delete process.env.VERCEL_ENV;
  }
});

test("sales count as off when the setting cannot be read", async () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  process.env.NEXT_PUBLIC_SUPABASE_URL = `${rest.url}/missing`;
  try {
    assert.equal(await sales.giftCardAccess(), "closed");
  } finally {
    process.env.NEXT_PUBLIC_SUPABASE_URL = url;
  }
});

test("the server sets the price, with no shipping, codes or saved card", async () => {
  const { params, metadata } = await startPurchase({ amount: 7500 });
  assert.equal(params.line_items[0].price_data.unit_amount, 7500);
  assert.equal(params.line_items[0].quantity, 1);
  for (const key of ["shipping_options", "shipping_address_collection", "allow_promotion_codes", "discounts"]) assert.equal(params[key], undefined);
  assert.deepEqual(params.adaptive_pricing, { enabled: false });
  assert.equal(params.payment_intent_data.metadata.giftCardPurchaseId, metadata.giftCardPurchaseId);
  const row = await purchaseRow(metadata.giftCardPurchaseId);
  assert.deepEqual([row.status, row.amount, row.gift_card_id, row.test_mode], ["pending", 7500, null, true]);
  assert.deepEqual(await emailRows(row.id), []);
});

const sendIn = (minutes) => ({ at: new Date(Date.now() + minutes * 60000).toISOString(), timeZone: "Europe/Malta" });

test("bad input is refused", async () => {
  const refused = [
    { amount: 999 }, { amount: 900 }, { amount: 25100 }, { amount: 2550 }, { amount: "5000" }, { amount: -5000 }, { amount: null },
    { recipientName: " \u202E " }, { recipientName: "x".repeat(81) }, { senderName: "" }, { recipientEmail: "nope" },
    { recipientEmail: "a@example.com,b@example.com" }, { message: "x".repeat(501) },
    { delivery: sendIn(-1) }, { delivery: sendIn(366 * 24 * 60) }, { delivery: { at: "2027-02-30T09:00:00Z", timeZone: "UTC" } },
    { delivery: { at: "soon", timeZone: "UTC" } }, { delivery: { ...sendIn(60), timeZone: "Mars/Base" } }, { delivery: undefined },
  ];
  for (const change of refused) assert.equal(giftCardPurchaseSchema.safeParse(input(change)).success, false, JSON.stringify(change));
  for (const change of [{ amount: 1000 }, { amount: 25000 }, { delivery: sendIn(5) }, { delivery: sendIn(364 * 24 * 60) }, { message: null }])
    assert.equal(giftCardPurchaseSchema.safeParse(input(change)).success, true, JSON.stringify(change));
  const clean = giftCardPurchaseSchema.parse(input({ recipientName: "Sam\r\nBcc: x@example.com", message: "Hi\r\n\r\n\r\n\u0000there" }));
  assert.equal(clean.recipientName, "Sam Bcc: x@example.com");
  assert.equal(clean.message, "Hi\n\nthere");
  const response = await post(checkout, "/api/gift-cards/checkout", input({ amount: 1 }));
  assert.equal(response.status, 400);
  assert.ok((await response.json()).fieldErrors.amount);
  assert.equal((await post(checkout, "/api/gift-cards/checkout", input(), { origin: "https://evil.example" })).status, 403);
});

test("one payment issues one card, however often and however late events arrive", async () => {
  const session = await startPurchase();
  const purchaseId = session.metadata.giftCardPurchaseId;
  const results = await Promise.all([
    pay(session, "evt_same"),
    pay(session, "evt_same"),
    pay(session),
    pay(session),
    sendEvent("checkout.session.async_payment_succeeded", { id: session.id, object: "checkout.session" }),
  ]);
  assert.ok(results.some((response) => response.status === 200));
  for (let i = 0; i < 3; i += 1) assert.equal((await pay(session)).status, 200);

  const purchase = await purchaseRow(purchaseId);
  assert.equal(purchase.status, "paid");
  const cards = await json(`select c.* from public.gift_cards c join public.customers u on u.id=c.customer_id where u.email='${purchase.buyer_email}'`);
  assert.equal(cards.length, 1);
  assert.deepEqual([cards[0].id, cards[0].balance, cards[0].kind, cards[0].expires_at], [purchase.gift_card_id, 5000, "gift_card", null]);
  assert.equal(mailTo(purchase.recipient_email).length, 1);
  assert.equal(mailTo(purchase.buyer_email).length, 1);
  assert.equal(alerts(/Gift card sold/).length, 1);

  const code = balance.readGiftCardCode(cards[0]);
  const delivery = mailTo(purchase.recipient_email)[0].body;
  assert.ok(delivery.html.includes(code) && delivery.text.includes(code));
  assert.ok(!JSON.stringify([mailTo(purchase.buyer_email), alerts(/./)]).includes(code));
  assert.ok(!JSON.stringify(purchase).includes(code));
});

test("a payment that does not match the purchase issues nothing", async () => {
  const session = await startPurchase();
  for (const change of [{ amount_total: 100 }, { currency: "eur" }, { livemode: true }]) {
    const original = { ...session };
    Object.assign(session, change);
    assert.equal((await pay(session)).status, 500);
    Object.assign(session, original);
  }
  assert.equal((await purchaseRow(session.metadata.giftCardPurchaseId)).status, "pending");
  session.payment_status = "unpaid";
  assert.equal((await sendEvent("checkout.session.completed", { id: session.id, object: "checkout.session" })).status, 200);
  assert.equal((await purchaseRow(session.metadata.giftCardPurchaseId)).status, "pending");
});

test("a checkout that is not paid leaves nothing behind", async () => {
  for (const type of ["checkout.session.expired", "checkout.session.async_payment_failed"]) {
    const session = await startPurchase();
    assert.equal((await sendEvent(type, session)).status, 200);
    assert.equal(await purchaseRow(session.metadata.giftCardPurchaseId), undefined);
  }
  const { session, purchase } = await buy();
  await sendEvent("checkout.session.expired", session);
  assert.equal((await purchaseRow(purchase.id)).status, "paid");
});

test("a payment for an unknown purchase alerts the owner", async () => {
  const session = await startPurchase();
  await sql(`delete from public.gift_card_purchases where id='${session.metadata.giftCardPurchaseId}'`);
  assert.equal((await pay(session)).status, 200);
  assert.equal(alerts(/unknown gift card purchase/).length, 1);
  assert.equal((await refund(session, 5000)).status, 200);
});

test("a scheduled card goes out at the chosen time, shown in the buyer's time zone", async () => {
  const cases = [
    ["2027-01-10T12:00:00Z", "Europe/Malta", "2027-01-15T17:30:00.000Z", "January 15, 2027 at 6:30 PM GMT+1"],
    ["2027-01-10T12:00:00Z", "America/New_York", "2027-07-04T13:00:00.000Z", "July 4, 2027 at 9:00 AM EDT"],
    ["2027-01-10T12:00:00Z", "Asia/Tokyo", "2027-01-10T15:15:00.000Z", "January 11, 2027 at 12:15 AM GMT+9"],
  ];
  for (const [bought, timeZone, due, shown] of cases) {
    const { purchase } = await at(bought, () => buy({ delivery: { at: due, timeZone } }));
    const [delivery] = (await emailRows(purchase.id)).filter((row) => row.kind === "delivery");
    assert.equal(Date.parse(delivery.send_after), Date.parse(due));
    assert.equal(mailTo(purchase.recipient_email).length, 0);
    const receipt = mailTo(purchase.buyer_email);
    assert.deepEqual(receipt.length, 1);
    assert.ok(receipt[0].body.text.includes(shown));

    await at(new Date(Date.parse(due) - 60000).toISOString(), () => deliveries.sendDueGiftCardEmails());
    assert.equal(mailTo(purchase.recipient_email).length, 0);
    await at(due, () => Promise.all([deliveries.sendDueGiftCardEmails(), deliveries.sendDueGiftCardEmails()]));
    await at(due, () => deliveries.sendDueGiftCardEmails());
    assert.equal(mailTo(purchase.recipient_email).length, 1);
  }
});

test("a checkout opened before send times existed still goes out at 9 AM Eastern", async () => {
  const { purchase } = await at("2027-01-10T12:00:00Z", async () => {
    const session = await startPurchase();
    const id = session.metadata.giftCardPurchaseId;
    await sql(`update public.gift_card_purchases set deliver_on='2027-01-15' where id='${id}'`, "postgres");
    await pay(session);
    return { purchase: await purchaseRow(id) };
  });
  const [delivery] = (await emailRows(purchase.id)).filter((row) => row.kind === "delivery");
  assert.equal(Date.parse(delivery.send_after), Date.parse("2027-01-15T14:00:00Z"));
  assert.equal(options.purchaseSendTime(purchase), "January 15, 2027 at 9:00 AM EST");
});

test("a send time that passes during payment sends right away", async () => {
  const session = await at("2027-01-10T12:00:00Z", () =>
    startPurchase({ delivery: { at: "2027-01-10T12:05:00.000Z", timeZone: "UTC" } })
  );
  await at("2027-01-10T12:20:00Z", () => pay(session));
  assert.equal(mailTo((await purchaseRow(session.metadata.giftCardPurchaseId)).recipient_email).length, 1);
});

test("a failed email is retried under the same key and sent once", async () => {
  resendFails = true;
  const { purchase } = await buy();
  let [delivery] = (await emailRows(purchase.id)).filter((row) => row.kind === "delivery");
  assert.deepEqual([delivery.status, delivery.attempts, delivery.error], ["scheduled", 1, "Resend is down"]);
  resendFails = false;
  await deliveries.sendDueGiftCardEmails();
  assert.equal(mailTo(purchase.recipient_email).length, 0);
  const later = new Date(Date.now() + 16 * 60000).toISOString();
  await at(later, () => deliveries.sendDueGiftCardEmails());
  await at(later, () => deliveries.sendDueGiftCardEmails());
  assert.equal(mailTo(purchase.recipient_email).length, 1);
  assert.equal(mailTo(purchase.recipient_email)[0].key, `gift-card-email/${delivery.id}`);
  [delivery] = (await emailRows(purchase.id)).filter((row) => row.kind === "delivery");
  assert.deepEqual([delivery.status, delivery.attempts, delivery.error], ["sent", 2, null]);
});

test("an email that keeps failing stops and alerts the owner", async () => {
  resendFails = true;
  const { purchase } = await buy();
  let now = Date.now();
  for (let run = 0; run < 8; run += 1) {
    now += [16, 31, 61, 121, 241, 481, 1, 1][run] * 60000;
    await at(new Date(now).toISOString(), () => deliveries.sendDueGiftCardEmails({ purchaseId: purchase.id }));
  }
  const rows = await emailRows(purchase.id);
  assert.deepEqual(rows.map((row) => [row.status, row.attempts]), [["failed", 7], ["failed", 7]]);
  assert.equal(alerts(/email was not delivered/).length, 2);
});

test("a send that was cut off is picked up again with the same key", async () => {
  const { purchase } = await at("2027-01-10T12:00:00Z", () => buy({ delivery: { at: "2027-01-15T14:00:00.000Z", timeZone: "America/New_York" } }));
  const [delivery] = (await emailRows(purchase.id)).filter((row) => row.kind === "delivery");
  await sql(`update public.gift_card_emails set status='sending', attempts=1, updated_at='2027-01-15T14:00:00Z' where id='${delivery.id}'`);
  await at("2027-01-15T14:10:00Z", () => deliveries.sendDueGiftCardEmails());
  assert.equal(mailTo(purchase.recipient_email).length, 0);
  await at("2027-01-15T14:16:00Z", () => deliveries.sendDueGiftCardEmails());
  assert.equal(mailTo(purchase.recipient_email)[0].key, `gift-card-email/${delivery.id}`);
});

test("a full refund empties and disables the card and stops the delivery", async () => {
  const { session, purchase } = await at("2027-01-10T12:00:00Z", () => buy({ delivery: { at: "2027-01-15T14:00:00.000Z", timeZone: "America/New_York" } }));
  assert.equal((await refund(session, 5000)).status, 200);
  assert.equal((await refund(session, 5000)).status, 200);
  const card = await cardRow(purchase.gift_card_id);
  assert.deepEqual([card.balance, card.status], [0, "disabled"]);
  const after = await purchaseRow(purchase.id);
  assert.deepEqual([after.status, after.amount_refunded, after.refund_removed], ["refunded", 5000, 5000]);
  await at("2027-01-16T14:00:00Z", () => deliveries.sendDueGiftCardEmails());
  assert.equal(mailTo(purchase.recipient_email).length, 0);
  assert.equal(alerts(/already used/).length, 0);
});

test("part refunds take the same amount off, even when events arrive out of order", async () => {
  const { session, purchase } = await buy();
  await refund(session, 1000);
  await refund(session, 3000);
  await refund(session, 1000);
  let card = await cardRow(purchase.gift_card_id);
  assert.deepEqual([card.balance, card.status], [2000, "active"]);
  assert.equal((await purchaseRow(purchase.id)).status, "paid");
  await refund(session, 5000);
  card = await cardRow(purchase.gift_card_id);
  assert.deepEqual([card.balance, card.status], [0, "disabled"]);
});

test("refunding a card that was partly spent alerts the owner", async () => {
  const { session, purchase } = await buy();
  const hold = (amount) => sql(`select (public.hold_gift_card('${randomUUID()}','${purchase.gift_card_id}',${amount})).id`);
  await sql(`select public.capture_gift_card_hold('${await hold(2000)}')`);
  await hold(500);
  await refund(session, 5000);
  const card = await cardRow(purchase.gift_card_id);
  assert.deepEqual([card.balance, card.held, card.status], [500, 500, "disabled"]);
  const [alert] = alerts(/already used/);
  assert.match(alert.body.text, /Taken off the card: \$25\n/);
  assert.match(alert.body.text, /Already spent or held: \$25\n/);
});

test("a refund that arrives before the payment event still applies", async () => {
  const full = await startPurchase();
  await refund(full, 5000);
  assert.equal((await pay(full)).status, 200);
  const refunded = await purchaseRow(full.metadata.giftCardPurchaseId);
  assert.deepEqual([refunded.status, refunded.gift_card_id], ["refunded", null]);
  assert.equal(mailTo(refunded.recipient_email).length, 0);

  const part = await startPurchase();
  await refund(part, 2000);
  await pay(part);
  const paid = await purchaseRow(part.metadata.giftCardPurchaseId);
  assert.equal((await cardRow(paid.gift_card_id)).balance, 3000);
  assert.ok(mailTo(paid.recipient_email)[0].body.subject.includes("$30"));
});

test("correcting the recipient moves a waiting delivery to the new address", async () => {
  const { purchase } = await at("2027-01-10T12:00:00Z", () => buy({ delivery: { at: "2027-01-15T14:00:00.000Z", timeZone: "America/New_York" } }));
  assert.equal(await deliveries.correctGiftCardRecipient(purchase.id, "right@example.com", "staff@example.com"), "moved");
  await at("2027-01-15T14:00:00Z", () => deliveries.sendDueGiftCardEmails());
  assert.equal(mailTo(purchase.recipient_email).length, 0);
  assert.equal(mailTo("right@example.com").length, 1);
  assert.equal(await deliveries.correctGiftCardRecipient(purchase.id, "other@example.com", "staff@example.com"), "saved");
  assert.equal((await purchaseRow(purchase.id)).recipient_email, "other@example.com");
});

test("a recipient cannot be corrected mid-send or after a refund", async () => {
  const { session, purchase } = await at("2027-01-10T12:00:00Z", () => buy({ delivery: { at: "2027-01-15T14:00:00.000Z", timeZone: "America/New_York" } }));
  await sql(`update public.gift_card_emails set status='sending' where purchase_id='${purchase.id}' and kind='delivery'`);
  assert.equal(await deliveries.correctGiftCardRecipient(purchase.id, "new@example.com", "staff"), "in_progress");
  await sql(`update public.gift_card_emails set status='scheduled' where purchase_id='${purchase.id}' and kind='delivery'`);
  await refund(session, 5000);
  assert.equal(await deliveries.correctGiftCardRecipient(purchase.id, "new@example.com", "staff"), "inactive");
});

test("a resend sends the same code once per request", async () => {
  const { purchase } = await buy();
  const request = { id: randomUUID(), purchaseId: purchase.id, kind: "delivery", recipient: purchase.recipient_email, actor: "staff@example.com" };
  const queue = (changes) => deliveries.queueGiftCardEmail({ ...request, ...changes }).then((result) => result.queued);
  assert.equal(await queue(), true);
  assert.equal(await queue({ id: randomUUID() }), false);
  await deliveries.sendDueGiftCardEmails({ purchaseId: purchase.id });
  assert.equal(await queue(), false);
  await deliveries.sendDueGiftCardEmails({ purchaseId: purchase.id });
  const sent = mailTo(purchase.recipient_email);
  assert.equal(sent.length, 2);
  assert.notEqual(sent[0].key, sent[1].key);
  assert.equal(sent[0].body.text, sent[1].body.text);
});

test("print links only work with their own signature and never hold the code", async () => {
  const { purchase } = await buy();
  const url = new URL(giftCardPrintUrl(purchase.id));
  const token = url.searchParams.get("t");
  assert.equal(verifyPrintToken(token), purchase.id);
  const code = balance.readGiftCardCode(await cardRow(purchase.gift_card_id));
  assert.ok(!url.href.includes(code) && !url.href.includes(code.replaceAll("-", "")));
  const [, signature] = token.split(".");
  for (const bad of [null, "", purchase.id, `${purchase.id}.`, `${randomUUID()}.${signature}`, `${token}x`, `${token}.x`, [token]])
    assert.equal(verifyPrintToken(bad), null);
});

test("customer text is escaped in emails", () => {
  const details = {
    reference: "GC-1", amount: 5000, recipientName: "<b>Sam</b>", recipientEmail: "sam@example.com", senderName: `"><script>x</script>`,
    message: "<img src=x onerror=alert(1)>\nline two", sendTime: null, printUrl: "https://shop.example/p", code: "ABCD-EFGH-JKMN-PQRS",
  };
  for (const { html } of [templates.renderGiftCardDelivery(details), templates.renderGiftCardReceipt(details)]) {
    assert.ok(!/<script|<img src=x|<b>Sam/.test(html));
    assert.ok(html.includes("onerror=alert(1)&gt;<br />line two"));
  }
});

test("the balance check shows a balance and nothing about who bought it", async () => {
  const { session, purchase } = await buy();
  const code = balance.readGiftCardCode(await cardRow(purchase.gift_card_id));
  const response = await post(balanceCheck, "/api/gift-cards/balance", { code: code.toLowerCase() });
  assert.deepEqual(await response.json(), { balance: 5000, expiresAt: null });
  assert.equal((await post(balanceCheck, "/api/gift-cards/balance", { code: "ABCD-EFGH-JKMN-PQRS" })).status, 404);
  await refund(session, 5000);
  assert.equal((await post(balanceCheck, "/api/gift-cards/balance", { code })).status, 410);
  const statuses = [];
  for (let i = 0; i < 11; i += 1)
    statuses.push((await post(balanceCheck, "/api/gift-cards/balance", { code: "x" }, { "x-forwarded-for": "10.1.1.1" })).status);
  assert.deepEqual([statuses[9], statuses[10]], [404, 429]);
});

test("erasing a customer erases what they bought, and only their part of what they received", async () => {
  const { purchase: bought } = await buy({ recipientEmail: "friend@example.com" });
  const { purchase: received } = await buy({ recipientEmail: bought.buyer_email });
  const waiting = await at("2027-01-10T12:00:00Z", () => buy({ recipientEmail: bought.buyer_email, delivery: { at: "2027-01-15T14:00:00.000Z", timeZone: "America/New_York" } }));
  const erase = () => sql(`update public.customers set anonymised_at=now(), email='gone' where id='${bought.customer_id}'`);
  await assert.rejects(erase(), /still waiting to be sent/);
  await refund(waiting.session, 5000);
  await erase();
  const mine = await purchaseRow(bought.id);
  assert.deepEqual([mine.buyer_email, mine.recipient_email, mine.sender_name, mine.message], ["redacted", "redacted", "redacted", null]);
  const theirs = await purchaseRow(received.id);
  assert.deepEqual([theirs.buyer_email, theirs.recipient_email, theirs.recipient_name, theirs.message], [received.buyer_email, "redacted", "redacted", null]);
  assert.deepEqual((await emailRows(received.id)).map((row) => row.recipient).sort(), [received.buyer_email, "redacted"].sort());
  assert.equal((await cardRow(bought.gift_card_id)).balance, 5000);
});

test("customers have no access to purchases, emails or the switch", async () => {
  const id = randomUUID();
  const calls = [
    "select * from public.gift_card_settings",
    "update public.gift_card_settings set sales_enabled=true",
    "select * from public.gift_card_purchases",
    "select * from public.gift_card_emails",
    `select public.complete_gift_card_purchase('${id}','${id}','p','e')`,
    `select public.refund_gift_card_purchase('${id}',1)`,
    `select public.correct_gift_card_recipient('${id}','e','a')`,
  ];
  for (const role of ["anon", "authenticated"])
    for (const call of calls) await assert.rejects(sql(call, role), /permission denied/, `${role}: ${call}`);
  for (const change of ["status='paid'", "amount=1000", "amount_refunded=0", "gift_card_id=null"])
    await assert.rejects(sql(`update public.gift_card_purchases set ${change}`), /permission denied/);
});

test("an interrupted delivery past the provider window requires verification instead of a duplicate", async () => {
  const { purchase } = await at("2027-01-10T12:00:00Z", () => buy({ delivery: { at: "2027-01-15T14:00:00.000Z", timeZone: "America/New_York" } }));
  const delivery = (await emailRows(purchase.id)).find(row => row.kind === "delivery");
  await sql(`update public.gift_card_emails set status='sending', attempts=1, updated_at='2027-01-15T14:00:00Z' where id='${delivery.id}'`);
  await at("2027-01-16T15:00:00Z", () => deliveries.sendDueGiftCardEmails({ purchaseId: purchase.id }));
  assert.equal(mailTo(purchase.recipient_email).length, 0);
  assert.equal((await emailRows(purchase.id)).find(row => row.id === delivery.id).status, "failed");
  assert.equal(alerts(/needs verification/).length, 1);
});
