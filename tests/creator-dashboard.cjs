const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { createDatabase } = require("./support/postgres.cjs");
const { startRestServer } = require("./support/postgrest.cjs");
const { jar } = require("./support/nextStubs.cjs");
const { deferred, runDeferred } = require("./support/nextServerStub.cjs");
const { session: staff } = require("./support/authStub.cjs");
const { SHOP_SCHEMA, STORAGE_SCHEMA } = require("./support/shopSchema.cjs");

const DATABASE_URL = "https://db.example";
Object.assign(process.env, {
  STRIPE_SECRET_KEY: "sk_test_fixture",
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
    "next/server": path.resolve(__dirname, "support/nextServerStub.cjs"),
    "next/headers": stubs,
    "next/cache": stubs,
    "@/lib/auth/admin": path.resolve(__dirname, "support/authStub.cjs"),
    "@": path.resolve(__dirname, ".."),
  },
});
const { signedInCreator } = load("../lib/creators/session");
const { creatorDashboard, commissionState, maskEmail, pageNumber } = load("../lib/creators/dashboard");
const { isPersonsClick } = load("../lib/creators/clicks");
const { sendCommissionEmail, sendPayoutEmail } = load("../lib/creators/moneyEmails");
const { sendCreatorStatusEmail } = load("../lib/creators/emails");
const { sendCustomerSignInLink, safeReturnPath } = load("../lib/auth/customerSignIn");
const linkRoute = load("../app/(shop)/c/[code]/route");

const db = createDatabase("creator_dashboard");
const { sql } = db;
const nativeFetch = globalThis.fetch;
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const DASHBOARD = "https://shop.example/account/creator";
const users = new Map();
let rest;
let mails = [];
let databaseDown = false;
let made = 0;

const one = async (query) => JSON.parse(await sql(`select coalesce(json_agg(r), '[]') from (${query}) r`))[0];
const get = (id) => one(`select * from public.creators where id='${id}'`);

async function creator({ status = "approved", testMode = true, email } = {}) {
  made += 1;
  const id = randomUUID();
  const address = email ?? `sam${made}@example.com`;
  await sql(`insert into public.creators(id,name,email,country,instagram,paypal_email,code,test_mode)
    values('${id}','Sam Secret','${address}','MT','sam${made}','paypal${made}@example.com','SAM${1000 + made}',${testMode});`);
  if (status !== "applied") {
    await sql(`update public.creators set status='${status}', promotion_code_id=${status === "rejected" ? "null" : `'promo_${id}'`} where id='${id}'`);
  }
  return get(id);
}

async function order(owner, { products = 41500, deliveredDaysAgo = null } = {}) {
  const id = randomUUID();
  await sql(`insert into public.orders(id,order_number,total,amount_shipping,amount_discount,customer_email,creator_id,stripe_session_id,status,paid_at,delivered_at,shipping_address)
    values('${id}',${770000 + (made += 1)},${products + 750},750,1500,'hidden.buyer@example.com','${owner.id}','cs_${owner.test_mode ? "test" : "live"}_${id}','paid',now(),
      ${deliveredDaysAgo === null ? "null" : `now() - interval '${deliveredDaysAgo} days'`},'{"name":"Alex Hidden","city":"Austin"}')`, "postgres");
  await settle(id);
  return id;
}

const settle = (id) => sql(`select public.settle_creator_commission('${id}',10,30)`);
const refund = async (id, amount, status = "delivered") => {
  await sql(`update public.orders set amount_refunded=${amount}, status='${status}' where id='${id}'`);
  await settle(id);
};
const openPayout = (owner) => one(`select * from public.open_creator_payout('${owner.id}',2500,501,'staff@example.com')`);
const markPaid = (id) => sql(`select public.mark_creator_payout_paid('${id}','PAYPAL-REF','staff@example.com')`);
const view = async (owner, page = 1) => creatorDashboard(await get(owner.id), page);

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

function signIn(email, { confirmed = true, amr = [{ method: "otp", timestamp: 1 }], admin = false, claimedEmail = email, sub } = {}) {
  const user = {
    id: randomUUID(),
    aud: "authenticated",
    email,
    email_confirmed_at: confirmed ? "2026-12-01T00:00:00Z" : undefined,
    app_metadata: admin ? { role: "admin" } : {},
    user_metadata: { email: claimedEmail, role: "admin" },
  };
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const token = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: sub ?? user.id, email: claimedEmail, exp: expires, amr, session_id: randomUUID() })}.${Buffer.from("signature").toString("base64url")}`;
  users.set(token, user);
  jar.clear();
  jar.set("sb-db-auth-token", JSON.stringify({ access_token: token, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: expires, user: { ...user, email: claimedEmail } }));
  return user;
}

const visit = (code, headers = { "user-agent": PHONE }, method = "GET") =>
  linkRoute.GET(new Request(`https://shop.example/c/${code}`, { headers, method }), { params: Promise.resolve({ code }) });
const clicksOf = async (owner) => (await one(`select * from public.creator_click_totals('${owner.id}')`)).total;

test.before(async () => {
  await db.setup(SHOP_SCHEMA + STORAGE_SCHEMA);
  await sql("create function public.read_shopify_history(email_filter text, page_number int, reviews_only boolean) returns jsonb language sql as $$ select '{\"total\":0}'::jsonb $$", "postgres");
  for (const file of ["20261225100526_gift_card_balances", "20261225104923_gift_card_purchases", "20261225174708_gift_card_spending", "20261225190403_gift_card_send_time", "20261225215714_refer_a_friend", "20261226081050_creator_applications", "20261226101010_creator_clicks", "20261226120000_creator_commissions", "20261227190000_customers_corner_listings", "20261228120000_customers_corner_fees", "20261228170000_customers_corner_commission"]) db.migrate(`${file}.sql`);
  rest = await startRestServer(sql);
  globalThis.fetch = async (target, init) => {
    const url = String(target instanceof Request ? target.url : target);
    if (url.startsWith(`${DATABASE_URL}/auth/v1/user`)) {
      const user = users.get(new Headers(init.headers).get("authorization")?.replace("Bearer ", ""));
      return user ? Response.json(user) : Response.json({ code: 401, msg: "Bad token" }, { status: 401 });
    }
    if (url.startsWith(`${DATABASE_URL}/auth/v1/admin/generate_link`)) {
      return Response.json({ id: randomUUID(), app_metadata: {}, action_link: "https://db.example/x", hashed_token: "h".repeat(40), verification_type: "magiclink" });
    }
    if (url.startsWith(DATABASE_URL)) {
      if (databaseDown) return Response.json({ message: "Down" }, { status: 503 });
      return nativeFetch(url.replace(DATABASE_URL, rest.url), init);
    }
    assert.ok(url.startsWith("https://api.resend.com/emails"), `Unexpected request: ${url}`);
    mails.push(JSON.parse(init.body));
    return Response.json({ id: randomUUID() });
  };
});

test.beforeEach(() => {
  jar.clear();
  mails = [];
  databaseDown = false;
  deferred.length = 0;
  Object.assign(staff, { user: null, staff: false });
});

test.after(() => {
  globalThis.fetch = nativeFetch;
  rest?.close();
  db.drop();
});

test("a creator sees only their own dashboard, whatever the browser claims", async () => {
  const [sam, kim] = [await creator(), await creator()];
  await order(kim);
  signIn(sam.email);
  assert.equal((await signedInCreator()).id, sam.id);
  signIn(sam.email.toUpperCase());
  assert.equal((await signedInCreator()).id, sam.id);
  signIn(sam.email, { claimedEmail: kim.email });
  assert.equal((await signedInCreator()).id, sam.id);
  assert.equal((await view(sam)).orders.total, 0);
  assert.equal((await view(kim)).orders.total, 1);
});

test("signed-out visitors, ordinary customers and unverified emails get nothing", async () => {
  const sam = await creator();
  assert.equal(await signedInCreator(), null);
  signIn("customer@example.com");
  assert.equal(await signedInCreator(), null);
  signIn("customer@example.com", { claimedEmail: sam.email });
  assert.equal(await signedInCreator(), null);
  signIn(sam.email, { confirmed: false });
  assert.equal(await signedInCreator(), null);
  signIn(sam.email);
  users.clear();
  assert.equal(await signedInCreator(), null);
});

test("a password session can't open a dashboard, because anyone can sign up with someone's email", async () => {
  const sam = await creator();
  for (const amr of [[{ method: "password", timestamp: 1 }], ["password"], ["otp", "password"], []]) {
    signIn(sam.email, { amr });
    assert.equal(await signedInCreator(), null, JSON.stringify(amr));
  }
  signIn(sam.email, { sub: randomUUID() });
  assert.equal(await signedInCreator(), null);
});

test("staff need a verified staff session, and see only a dashboard of their own", async () => {
  const sam = await creator();
  const password = { admin: true, amr: [{ method: "password", timestamp: 1 }] };
  staff.user = signIn(sam.email, password);
  assert.equal(await signedInCreator(), null);
  staff.staff = true;
  assert.equal((await signedInCreator()).id, sam.id);
  staff.user = signIn("staff@example.com", password);
  assert.equal(await signedInCreator(), null);
});

test("only active and paused creators of this Stripe mode have a dashboard", async () => {
  for (const [options, allowed] of [
    [{ status: "applied" }, false],
    [{ status: "rejected" }, false],
    [{ testMode: false }, false],
    [{ status: "paused" }, true],
    [{}, true],
  ]) {
    const row = await creator(options);
    signIn(row.email);
    assert.equal(Boolean(await signedInCreator()), allowed, JSON.stringify(options));
  }
  const both = await creator({ testMode: false });
  const testRow = await creator({ email: both.email });
  signIn(both.email);
  assert.equal((await signedInCreator()).id, testRow.id);

  const gone = await creator({ status: "paused" });
  await sql(`select public.erase_creator('${gone.id}','staff@example.com')`);
  signIn(gone.email);
  assert.equal(await signedInCreator(), null);
});

test("figures follow orders, refunds and payouts", async () => {
  const sam = await creator();
  const empty = await view(sam);
  assert.deepEqual([empty.balance, empty.orders.rows, empty.payouts, empty.active], [{ pending: 0, ready: 0, owedBack: 0, sending: 0, paid: 0 }, [], [], true]);

  await order(sam);
  const partly = await order(sam, { deliveredDaysAgo: 40 });
  await order(sam, { deliveredDaysAgo: 10 });
  await refund(partly, 10000);
  let now = await view(sam);
  assert.deepEqual(now.balance, { pending: 8000, ready: 3000, owedBack: 0, sending: 0, paid: 0 });
  assert.deepEqual(now.orders.rows.map((row) => [row.state, row.commission, row.original]).sort(), [["pending", 4000, null], ["pending", 4000, null], ["ready", 3000, 4000]]);
  assert.equal(now.orders.rows.filter((row) => row.readyFrom).length, 1);

  const payout = await openPayout(sam);
  now = await view(sam);
  assert.deepEqual([now.balance.sending, now.balance.ready, now.payouts[0].paid], [3000, 0, false]);
  await markPaid(payout.id);
  await refund(partly, 40750, "refunded");
  now = await view(sam);
  assert.deepEqual(now.balance, { pending: 8000, ready: 0, owedBack: 3000, sending: 0, paid: 3000 });
  assert.deepEqual([now.payouts[0].amount, now.payouts[0].paid], [3000, true]);
  assert.equal(now.orders.rows.filter((row) => row.state === "comes_off").length, 1);
});

test("nothing sent to the page can identify a customer or shows the full PayPal email", async () => {
  const sam = await creator();
  const id = await order(sam, { deliveredDaysAgo: 40 });
  await markPaid((await openPayout(sam)).id);
  await sql(`select public.set_creator_commission_cancelled('${await order(sam)}','Buyer Alex complained','staff@example.com')`);
  const dashboard = await view(sam);
  const sent = JSON.stringify(dashboard);
  const { order_number: number } = await one(`select order_number from public.orders where id='${id}'`);
  for (const secret of [id, sam.id, number, "hidden", "Alex", "Austin", "PAYPAL-REF", "staff@", "complained", sam.paypal_email, sam.email, "Secret"]) {
    assert.ok(!sent.includes(String(secret)), `${secret} is on the page`);
  }
  assert.deepEqual(Object.keys(dashboard.orders.rows[0]).sort(), ["commission", "day", "original", "readyFrom", "state"]);
  assert.ok(dashboard.orders.rows.every((row) => /^\d{4}-\d\d-\d\d$/.test(row.day)));
  assert.equal(dashboard.paypal, "p•••@example.com");
  assert.equal(dashboard.payouts[0].paypal, "p•••@example.com");
});

test("orders come 20 to a page, and odd page numbers are safe", async () => {
  const sam = await creator();
  await sql(`insert into public.creator_commissions(creator_id,test_mode,rate,earned,amount,created_at)
    select '${sam.id}',true,10,n,n,now() - make_interval(days => n) from generate_series(1,45) n`, "postgres");
  const [first, last, beyond] = [await view(sam, 1), await view(sam, 3), await view(sam, 99)];
  assert.deepEqual([first.orders.rows.length, first.orders.rows[0].commission, first.orders.pages], [20, 1, 3]);
  assert.deepEqual([last.orders.rows.length, beyond.orders.page], [5, 3]);
  assert.deepEqual(["2", "0", "-1", "1e9", "x", ["2"], undefined].map(pageNumber), [2, 1, 1, 1, 1, 1, 1]);
});

test("paused creators keep their history and get the lower minimum", async () => {
  const sam = await creator();
  await order(sam, { deliveredDaysAgo: 40 });
  await sql(`update public.creators set status='paused' where id='${sam.id}'`);
  const dashboard = await view(sam);
  assert.deepEqual([dashboard.active, dashboard.minimum, dashboard.balance.ready, dashboard.orders.total], [false, 501, 4000, 1]);
});

test("order states and masking", () => {
  const row = { amount: 100, paid_out: 0, payable_at: null, cancelled_at: null };
  const past = "2020-01-01T00:00:00Z";
  for (const [change, state] of [
    [{}, "pending"],
    [{ payable_at: "2999-01-01T00:00:00Z" }, "pending"],
    [{ payable_at: past }, "ready"],
    [{ paid_out: 100, payable_at: past }, "in_payout"],
    [{ amount: 0 }, "refunded"],
    [{ amount: 0, cancelled_at: past }, "cancelled"],
    [{ amount: 0, cancelled_at: past, paid_out: 100 }, "comes_off"],
  ]) assert.equal(commissionState({ ...row, ...change }), state);
  assert.deepEqual([maskEmail("a@x.com"), maskEmail(null), maskEmail("broken")], ["a•••@x.com", null, "•••"]);
});

test("people's clicks count, bots, previews and prefetches don't", async () => {
  const click = (agent, headers = {}, method = "GET") => isPersonsClick(new Request("https://shop.example/c/SAM", { method, headers: { ...(agent && { "user-agent": agent }), ...headers } }));
  for (const agent of [
    PHONE,
    `${PHONE} Instagram 360.0.0.30.109 (iPhone14,5; iOS 18_1; en_US)`,
    `${PHONE} musical_ly_37.1.0 BytedanceWebview/d8a21c6`,
    `${PHONE} [FBAN/FBIOS;FBAV/480.0.0]`,
    "Mozilla/5.0 (Linux; Android 13; CUBOT P80) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36",
  ]) assert.equal(click(agent), true, agent);
  for (const agent of [
    null,
    "curl/8.0",
    "WhatsApp/2.24.1 A",
    "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
    "Mozilla/5.0 (Linux; Android 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Mobile Safari/537.36 (compatible; Bytespider; spider-feedback@bytedance.com)",
    "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 HeadlessChrome/130.0 Safari/537.36",
  ]) assert.equal(click(agent), false, String(agent));
  assert.equal(click(PHONE, { "sec-purpose": "prefetch;prerender" }), false);
  assert.equal(click(PHONE, {}, "HEAD"), false);
});

test("a click is counted after the redirect, with nothing about the visitor", async () => {
  const sam = await creator();
  const response = await visit(sam.code.toLowerCase());
  assert.equal(response.status, 307);
  assert.match(response.headers.get("set-cookie"), new RegExp(sam.code));
  assert.equal(await clicksOf(sam), 0);
  await runDeferred();
  assert.equal(await clicksOf(sam), 1);
  await Promise.all(Array.from({ length: 10 }, () => visit(sam.code)));
  await Promise.all(deferred.splice(0).map((run) => run()));
  assert.equal(await clicksOf(sam), 11);
  assert.deepEqual(Object.keys(await one("select * from public.creator_clicks limit 1")).sort(), ["clicks", "creator_id", "day"]);

  await visit(sam.code, { "user-agent": "Twitterbot/1.0" });
  await visit("NOBODY99");
  assert.equal(deferred.length, 0);
  await sql(`update public.creators set status='paused' where id='${sam.id}'`);
  await visit(sam.code);
  await runDeferred();
  await sql(`select public.record_creator_click('${sam.id}')`);
  assert.equal(await clicksOf(sam), 11);
});

test("a failed count never breaks the link", async () => {
  const sam = await creator();
  assert.equal((await visit(sam.code)).status, 307);
  databaseDown = true;
  await runDeferred();
  const response = await visit(sam.code);
  assert.deepEqual([response.status, response.headers.get("location")], [307, "https://shop.example/"]);
  databaseDown = false;
  assert.equal(await clicksOf(sam), 0);
});

test("clicks show 30 days, the total and when counting began", async () => {
  const sam = await creator();
  await sql(`insert into public.creator_clicks select '${sam.id}', (now() at time zone 'utc')::date - ago, n from (values (0,1),(29,2),(30,4),(200,8)) v(ago,n)`, "postgres");
  const today = new Date().toISOString().slice(0, 10);
  assert.deepEqual((await view(sam)).clicks, { recent: 3, total: 15, since: today });
  await sql("update public.creator_settings set clicks_since='2026-12-01'", "postgres");
  await sql(`update public.creators set created_at='2026-11-01' where id='${sam.id}'`, "postgres");
  assert.equal((await view(sam)).clicks.since, "2026-12-01");
});

test("click counts are closed to customers and go when a creator is erased", async () => {
  const sam = await creator({ status: "paused" });
  await sql(`insert into public.creator_clicks values('${sam.id}','2026-12-26',5)`, "postgres");
  for (const role of ["anon", "authenticated"]) {
    await assert.rejects(sql("select * from public.creator_clicks", role), /permission denied/);
    await assert.rejects(sql(`select public.record_creator_click('${sam.id}')`, role), /permission denied/);
    await assert.rejects(sql(`select * from public.creator_click_totals('${sam.id}')`, role), /permission denied/);
  }
  await assert.rejects(sql("update public.creator_clicks set clicks=99"), /permission denied/);
  await sql(`select public.erase_creator('${sam.id}','staff@example.com')`);
  assert.equal(await clicksOf(sam), 0);
});

test("creators without an order get a sign-in link, applicants don't", async () => {
  const [sam, paused, waiting] = [await creator(), await creator({ status: "paused" }), await creator({ status: "applied" })];
  assert.equal(await sendCustomerSignInLink(sam.email, "/account/creator"), "sent");
  assert.equal(mails[0].to, sam.email);
  assert.match(mails[0].text, /earnings/);
  assert.match(mails[0].text, /next=%2Faccount%2Fcreator/);
  assert.equal(await sendCustomerSignInLink(paused.email), "sent");
  assert.equal(await sendCustomerSignInLink(waiting.email, "/account/creator"), "no_orders");
  assert.equal(await sendCustomerSignInLink("nobody@example.com", "/account/creator"), "no_orders");
  assert.equal(mails.length, 2);
  assert.equal(safeReturnPath("/account/creator"), "/account/creator");
});

test("approval, order and payout emails link to the dashboard", async () => {
  const sam = await creator();
  await sendCreatorStatusEmail(sam);
  const id = await order(sam, { deliveredDaysAgo: 40 });
  await sendCommissionEmail(await one(`select * from public.creator_commissions where order_id='${id}'`));
  const payout = await openPayout(sam);
  await markPaid(payout.id);
  await sendPayoutEmail(await one(`select * from public.creator_payouts where id='${payout.id}'`));
  assert.equal(mails.length, 3);
  for (const mail of mails) for (const body of [mail.text, mail.html]) assert.ok(body.includes(DASHBOARD), mail.subject);
  for (const mail of mails.slice(0, 2)) assert.ok(mail.text.includes(`https://shop.example/c/${sam.code}`), mail.subject);
});

test("the old Shopify account redirect leaves the dashboard alone", async () => {
  const { default: config } = await import("../next.config.mjs");
  const { pathToRegexp } = require("next/dist/compiled/path-to-regexp");
  const redirects = (await (typeof config === "function" ? (await config("phase-test", { defaultConfig: {} })) : config).redirects()).map(({ source }) => pathToRegexp(source));
  const redirected = (url) => redirects.some((pattern) => pattern.test(url));
  assert.deepEqual(["/account/creator", "/account", "/account/orders", "/account/orders/123", "/account/creators"].map(redirected), [false, false, true, true, true]);
});
