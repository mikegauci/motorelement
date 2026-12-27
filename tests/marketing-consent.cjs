const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { createDatabase } = require("./support/postgres.cjs");
const { startRestServer } = require("./support/postgrest.cjs");
const { SHOP_SCHEMA } = require("./support/shopSchema.cjs");

const DATABASE_URL = "https://db.example";
Object.assign(process.env, {
  STRIPE_SECRET_KEY: "sk_test_fixture",
  MARKETING_UNSUBSCRIBE_SECRET: "test-only-unsubscribe-secret-not-for-production",
  RESEND_API_KEY: "re_fixture",
  SITE_URL: "https://shop.example",
  NEXT_PUBLIC_SUPABASE_URL: DATABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture",
  SUPABASE_SERVICE_ROLE_KEY: "fixture",
});
for (const name of ["SUPABASE_SECRET_KEY", "NEXT_PUBLIC_POSTHOG_KEY", "VERCEL_ENV", "VERCEL"]) delete process.env[name];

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
const { artworkUrl } = load("../lib/downloads/artwork");
const { getStripe } = load("../lib/stripe/client");
const { processDueMarketingEmails, scheduleCheckoutRecovery } = load("../lib/marketing/queue");
const { suppressMarketing } = load("../lib/marketing/suppression");

const db = createDatabase("marketing_consent_app");
const { sql } = db;
const nativeFetch = globalThis.fetch;
const TEE = randomUUID();
const promotions = [];
let rest;
let mails = [];

const json = async (query) => JSON.parse(await sql(`select coalesce(json_agg(r), '[]') from (${query}) r`));
const person = (name) => `${name}-${randomUUID().slice(0, 8)}@example.com`;
const mailTo = (email) => mails.filter((mail) => [mail.to].flat().includes(email));
const rowsFor = (email, flow) =>
  json(`select step, status, skip_reason from public.marketing_emails where email='${email}' and flow='${flow}' order by step`);
const makeDue = (email) => sql(`update public.marketing_emails set send_after=now()-interval '1 minute' where email='${email}' and status='scheduled'`);

async function customer(email, granted, source = "checkout") {
  await sql(`insert into public.customers(email,marketing_consent,marketing_consent_at,marketing_consent_source)
    values('${email}',${granted === true},${granted === null ? "null,null" : `now(),'${source}'`})`);
}

async function order(email, { status, paid = "null", ticked = false }) {
  const id = randomUUID();
  await sql(`insert into public.orders(id,total,status,customer_email,paid_at,created_at,marketing_opt_in)
    values('${id}',4000,'${status}',${email ? `'${email}'` : "null"},${paid},now()-interval '80 days',${ticked})`);
  await sql(`insert into public.order_items(order_id,product_id,quantity,size,color,price,addons_total) values('${id}','${TEE}',1,'M','Black',4000,0)`);
  return id;
}

const paidOrder = (email, options) => order(email, { status: "delivered", paid: "now()-interval '75 days 1 hour'", ...options });

async function abandoned(email, ticked) {
  const orderId = await order(null, { status: "expired", ticked });
  await scheduleCheckoutRecovery({ orderId, email, recoveryUrl: "https://checkout.stripe.com/r/fixture" });
  return orderId;
}

test.before(async () => {
  await db.setup(`${SHOP_SCHEMA}
    create table public.reviews(id uuid primary key default gen_random_uuid(), order_id uuid);
    insert into public.products(id,slug,name,type) values('${TEE}','tee','Tee','t-shirt');`);
  rest = await startRestServer(sql);
  globalThis.fetch = async (target, init) => {
    const url = String(target instanceof Request ? target.url : target);
    if (url.startsWith(DATABASE_URL)) return nativeFetch(url.replace(DATABASE_URL, rest.url), init);
    assert.ok(url.startsWith("https://api.resend.com/"), `Unexpected request: ${url}`);
    if (url.startsWith("https://api.resend.com/emails")) mails.push(JSON.parse(init.body));
    return Response.json({ id: randomUUID() });
  };
  const stripe = getStripe();
  stripe.coupons.retrieve = async (id) => ({ id, valid: true });
  stripe.promotionCodes.create = async (params) => {
    const entry = { ...params, id: `promo_${randomUUID()}`, active: true };
    promotions.push(entry);
    return entry;
  };
  stripe.promotionCodes.retrieve = async (id) => promotions.find((entry) => entry.id === id);
});

test.beforeEach(() => {
  mails = [];
  promotions.length = 0;
});

test.after(() => {
  globalThis.fetch = nativeFetch;
  rest?.close();
  db.drop();
});

test("the win-back goes only to buyers who agreed to marketing emails", async () => {
  const [ticked, popup, silent, withdrawn, unknown] = ["ticked", "popup", "silent", "withdrawn", "unknown"].map(person);
  await customer(ticked, true);
  await customer(popup, true, "newsletter");
  await customer(silent, null);
  await customer(withdrawn, false, "newsletter");
  await paidOrder(ticked, { ticked: true });
  await paidOrder(popup);
  await paidOrder(silent);
  await paidOrder(withdrawn, { ticked: true });
  await paidOrder(unknown);
  await processDueMarketingEmails();
  for (const email of [ticked, popup]) {
    assert.equal(mailTo(email).length, 1, email);
    assert.match(mailTo(email)[0].text, /agreed to emails about offers/);
  }
  for (const email of [silent, withdrawn, unknown]) {
    assert.equal(mailTo(email).length, 0, email);
    assert.deepEqual(await rowsFor(email, "win_back"), [], email);
  }
  assert.equal(promotions.length, 2);
});

test("a win-back already queued without consent is cancelled, and no code is made", async () => {
  const [silent, unknown] = ["silent", "unknown"].map(person);
  await customer(silent, null);
  for (const email of [silent, unknown]) {
    const id = await paidOrder(email);
    await sql(`insert into public.marketing_emails(flow,step,email,order_id,send_after) values('win_back',4,'${email}','${id}',now()-interval '1 minute')`);
  }
  await processDueMarketingEmails();
  for (const email of [silent, unknown]) {
    assert.deepEqual(await rowsFor(email, "win_back"), [{ step: 4, status: "cancelled", skip_reason: "no_marketing_consent" }]);
    assert.equal(mailTo(email).length, 0);
  }
  assert.equal(promotions.length, 0);
});

test("everyone gets the plain checkout reminder, and only people who agreed get the discount", async () => {
  const [ticked, popup, silent, unknown] = ["ticked", "popup", "silent", "unknown"].map(person);
  await customer(popup, true, "newsletter");
  await customer(silent, null);
  await abandoned(ticked, true);
  await abandoned(popup, false);
  await abandoned(silent, false);
  await abandoned(unknown, false);
  for (const email of [ticked, popup]) assert.deepEqual((await rowsFor(email, "checkout_recovery")).map((row) => row.step), [1, 2], email);
  for (const email of [silent, unknown]) assert.deepEqual((await rowsFor(email, "checkout_recovery")).map((row) => row.step), [1], email);

  const everyone = [ticked, popup, silent, unknown];
  for (const email of everyone) await sql(`update public.marketing_emails set send_after=now()-interval '1 minute' where email='${email}' and step=1`);
  await processDueMarketingEmails();
  for (const email of everyone) {
    assert.equal(mailTo(email).length, 1, email);
    assert.doesNotMatch(mailTo(email)[0].text, /% off|agreed to emails/);
  }
  assert.equal(promotions.length, 0);

  mails = [];
  for (const email of everyone) await makeDue(email);
  await processDueMarketingEmails();
  for (const email of [ticked, popup]) assert.match(mailTo(email)[0].text, /% off with code[\s\S]*agreed to emails about offers/);
  for (const email of [silent, unknown]) assert.equal(mailTo(email).length, 0, email);
  assert.equal(promotions.length, 2);
});

test("a queued checkout discount is cancelled without consent or after an unsubscribe", async () => {
  const [silent, left] = ["silent", "left"].map(person);
  const id = await abandoned(silent, false);
  await sql(`insert into public.marketing_emails(flow,step,email,order_id,recovery_url,send_after)
    values('checkout_recovery',2,'${silent}','${id}','https://checkout.stripe.com/r/fixture',now()-interval '1 minute')`);
  await abandoned(left, true);
  await sql(`insert into public.marketing_suppressions values('${left}','unsubscribed','test')`);
  await makeDue(left);
  await processDueMarketingEmails();
  assert.equal((await rowsFor(silent, "checkout_recovery"))[1].skip_reason, "no_marketing_consent");
  assert.deepEqual((await rowsFor(left, "checkout_recovery")).map((row) => row.skip_reason), ["suppressed_unsubscribed", "suppressed_unsubscribed"]);
  for (const email of [silent, left]) assert.equal(mailTo(email).length, 0, email);
  assert.equal(promotions.length, 0);
});

test("the link in an email stops the discount for someone who ticked the box", async () => {
  const email = person("stopped");
  await abandoned(email, true);
  assert.equal((await suppressMarketing(email, { source: "test" })).error, null);
  await makeDue(email);
  await processDueMarketingEmails();
  assert.deepEqual((await rowsFor(email, "checkout_recovery")).map((row) => row.status), ["cancelled", "cancelled"]);
  assert.equal(mailTo(email).length, 0);
});

test("the review request still goes to buyers who didn't tick the box", async () => {
  const email = person("reviewer");
  const id = await order(email, { status: "delivered", paid: "now()-interval '10 days'" });
  await sql(`update public.orders set delivered_at=now()-interval '3 days 1 hour' where id='${id}'`);
  await processDueMarketingEmails();
  assert.match(mailTo(email)[0].subject, /How's your Tee/);
});

test("win-backs continue beyond a full page without consent", async () => {
  const email = person("later-page");
  await customer(email, true);
  await paidOrder(email);
  await sql(`insert into public.orders(total,status,customer_email,paid_at,created_at)
    select 4000,'delivered','silent'||i||'@example.com',now()-interval '75 days 1 minute',now()-interval '80 days'
    from generate_series(1,200) i`);
  await processDueMarketingEmails();
  assert.equal(mailTo(email).length, 1);
});

test("the abandoned checkout email shows the product photo when an item has no preview, never the print file", async () => {
  const email = person("no-preview");
  const orderId = await abandoned(email, false);
  const print = artworkUrl(`prints/2026-12-20/${randomUUID()}.png`);
  await sql(`update public.order_items set front_artwork_url='${print}' where order_id='${orderId}';
    update public.products set thumbnail_url='/images/catalog/tee.webp' where id='${TEE}'`);
  await makeDue(email);
  await processDueMarketingEmails();
  const [{ html }] = mailTo(email);
  assert.ok(html.includes('src="https://shop.example/images/catalog/tee.webp"'));
  assert.doesNotMatch(html, /prints(\/|%2F)|api\/artwork/);
});
