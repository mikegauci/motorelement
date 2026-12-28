const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { createDatabase } = require("./support/postgres.cjs");
const { startRestServer } = require("./support/postgrest.cjs");
require("./support/nextStubs.cjs");
const { session } = require("./support/authStub.cjs");
const { SHOP_SCHEMA, STORAGE_SCHEMA } = require("./support/shopSchema.cjs");

const DATABASE_URL = "https://db.example";
Object.assign(process.env, {
  MARKETING_UNSUBSCRIBE_SECRET: "test-only-unsubscribe-secret-not-for-production",
  GIFT_CARD_SECRET: "test-only-gift-card-secret-not-for-production",
  CRON_SECRET: "cron_fixture",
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
const dates = load("../lib/giftReminders/dates");
const { giftOccasions, orderByDay } = load("../lib/shop/giftIdeas");
const { setRemindersEnabled } = load("../lib/giftReminders/settings");
const { setGiftCardSales } = load("../lib/giftCards/sales");
const { processGiftReminders } = load("../lib/giftReminders/send");
const { eraseGiftRemindersAction, setGiftRemindersAction } = load("../app/(admin)/admin/gift-reminders/actions");
const signUpRoute = load("../app/api/gift-reminders/route");
const manageRoute = load("../app/api/gift-reminders/manage/route");
const stopRoute = load("../app/api/gift-reminders/stop/route");
const cron = load("../app/api/cron/marketing-emails/route");

const db = createDatabase("gift_reminders");
const { sql } = db;
const nativeFetch = globalThis.fetch;
let rest;
let mails = [];
let mailFails = false;
let ip = 0;

const json = async (query) => JSON.parse(await sql(`select coalesce(json_agg(r), '[]') from (${query}) r`));
const count = async (query) => Number(await sql(`select count(*) from ${query}`));
const person = (name) => `${name}-${randomUUID().slice(0, 8)}@example.com`;
const mailTo = (email) => mails.filter((mail) => [mail.to].flat().includes(email));
const tokenIn = (mail) => /gifts\/reminders\?t=(\S+)/.exec(mail.text)[1];
const birthday = (month, day, label = "Dad's birthday") => ({ occasion: "birthday", month, day, label });

function post(route, url, body, headers = {}) {
  return route.POST(
    new Request(`https://shop.example${url}`, {
      method: "POST",
      headers: { origin: "https://shop.example", "content-type": "application/json", "x-forwarded-for": `10.9.${Math.floor(ip / 250)}.${(ip += 1) % 250}`, ...headers },
      body: JSON.stringify(body),
    })
  );
}
async function call(route, url, body, headers) {
  const response = await post(route, url, body, headers);
  return { status: response.status, body: await response.json() };
}
const signUp = (email, list, extra = {}) => call(signUpRoute, "/api/gift-reminders", { email, dates: list, ...extra });
const manage = (token, change) => call(manageRoute, "/api/gift-reminders/manage", { token, ...change });
const datesOf = (email) =>
  json(`select d.* from public.gift_reminder_dates d join public.gift_reminder_subscribers s on s.id=d.subscriber_id where s.email='${email}' order by d.created_at, d.id`);

async function confirmed(list, { name = "buyer", since = "2027-01-01T12:00Z" } = {}) {
  const email = person(name);
  assert.equal((await signUp(email, list)).status, 200);
  const token = tokenIn(mailTo(email)[0]);
  assert.equal((await manage(token, { action: "confirm" })).status, 200);
  await sql(`update public.gift_reminder_dates set confirmed_at='${since}' where subscriber_id='${token.split(".")[0]}'`, "postgres");
  mails = mails.filter((mail) => !mailTo(email).includes(mail));
  return { email, token, id: token.split(".")[0] };
}

async function runOn(t, day, hour = 15) {
  t.mock.timers.reset();
  t.mock.timers.enable({ apis: ["Date"], now: new Date(`${day}T${String(hour).padStart(2, "0")}:00:00Z`) });
  const result = await processGiftReminders();
  t.mock.timers.reset();
  return result;
}

test.before(async () => {
  await db.setup(SHOP_SCHEMA + STORAGE_SCHEMA);
  for (const file of ["20261225100526_gift_card_balances", "20261225104923_gift_card_purchases", "20261225174708_gift_card_spending", "20261225190403_gift_card_send_time", "20261225215714_refer_a_friend", "20261225234500_gift_reminders", "20261226081050_creator_applications", "20261226120000_creator_commissions", "20261226194447_shared_designs", "20261226210000_shared_design_ownership", "20261226221500_share_after_order", "20261227190000_customers_corner_listings", "20261228120000_customers_corner_fees", "20261228170000_customers_corner_commission"]) db.migrate(`${file}.sql`);
  rest = await startRestServer(sql);
  globalThis.fetch = async (target, init) => {
    const url = String(target instanceof Request ? target.url : target);
    if (url.startsWith(DATABASE_URL)) return nativeFetch(url.replace(DATABASE_URL, rest.url), init);
    assert.ok(url.startsWith("https://api.resend.com/emails"), `Unexpected request: ${url}`);
    if (mailFails) return Response.json({ name: "application_error", message: "Down" }, { status: 500 });
    const headers = new Headers(init.headers);
    const key = headers.get("idempotency-key");
    if (!key || !mails.some((sent) => sent.key === key)) mails.push({ ...JSON.parse(init.body), key });
    return Response.json({ id: randomUUID() });
  };
});
test.beforeEach(async () => {
  mails = [];
  mailFails = false;
  Object.assign(session, { user: null, staff: false });
  await sql("delete from public.gift_reminder_subscribers");
  await setRemindersEnabled(true, "staff@example.com");
  await setGiftCardSales(true, "staff@example.com");
});
test.after(() => {
  globalThis.fetch = nativeFetch;
  rest?.close();
  db.drop();
});

test("moving holidays land on the right day each year", () => {
  const on = (occasion, year) => dates.nextHoliday(occasion, `${year}-01-01`);
  assert.deepEqual([2027, 2028, 2029].map((year) => on("fathers_day", year)), ["2027-06-20", "2028-06-18", "2029-06-17"]);
  assert.deepEqual([2027, 2028, 2029].map((year) => on("mothers_day", year)), ["2027-05-09", "2028-05-14", "2029-05-13"]);
  assert.deepEqual([2027, 2028, 2029].map((year) => on("black_friday", year)), ["2027-11-26", "2028-11-24", "2029-11-23"]);
  assert.equal(dates.nextHoliday("christmas", "2026-12-25"), "2026-12-25");
  assert.equal(dates.nextHoliday("christmas", "2026-12-26"), "2027-12-25");
});

test("February 29 falls on February 28 outside leap years", () => {
  const leap = { occasion: "birthday", month: 2, day: 29 };
  assert.equal(dates.nextOccurrence(leap, "2027-01-01"), "2027-02-28");
  assert.equal(dates.nextOccurrence(leap, "2028-01-01"), "2028-02-29");
  assert.equal(dates.nextOccurrence(leap, "2027-03-01"), "2028-02-29");
});

test("the gift page starts with the next holiday, and every reminder leads to a real occasion", () => {
  assert.equal(giftOccasions("2026-12-24")[0].slug, "christmas");
  assert.equal(giftOccasions("2026-12-25")[0].slug, "valentines-day");
  assert.equal(giftOccasions("2027-05-10")[0].slug, "fathers-day");
  assert.equal(giftOccasions("2027-05-10").length, 10);
  assert.equal(orderByDay("2027-06-20"), "2027-06-06");
});

test("nothing is sent until the address is confirmed, and only then at 21 and 10 days", async (t) => {
  const email = person("new");
  assert.deepEqual(await signUp(email.toUpperCase(), [{ occasion: "fathers_day" }, birthday(3, 12)]), { status: 200, body: { ok: true } });
  const [mail] = mailTo(email);
  assert.equal(mail.subject, "Confirm your gift reminders");
  assert.ok(!mail.text.includes("Dad") && !mail.html.includes("Dad"));
  await runOn(t, "2027-02-19");
  assert.equal(mailTo(email).length, 1);

  const token = tokenIn(mail);
  assert.equal((await manage(token, { action: "confirm" })).status, 200);
  for (const [day, sent] of [["2027-02-18", 0], ["2027-02-19", 1], ["2027-02-19", 1], ["2027-02-20", 1], ["2027-03-01", 1], ["2027-03-02", 2], ["2027-03-03", 2], ["2027-03-12", 2]]) {
    await runOn(t, day);
    assert.equal(mailTo(email).length - 1, sent, day);
  }
  const [, first, second] = mailTo(email);
  assert.equal(first.subject, "Dad's birthday is in 3 weeks");
  assert.match(first.text, /Order by Friday, February 26, 2027/);
  assert.equal(first.headers["List-Unsubscribe"], `<https://shop.example/api/gift-reminders/stop?t=${token}>`);
  assert.equal(second.subject, "Dad's birthday is in 10 days");
  assert.match(second.text, /Send a gift card: https:\/\/shop\.example\/gift-cards/);

  await runOn(t, "2027-05-30");
  assert.equal(mailTo(email).at(-1).subject, "Father's Day is in 3 weeks");
  await runOn(t, "2028-02-20");
  assert.equal(mailTo(email).at(-1).subject, "Dad's birthday is in 3 weeks");
});

test("overlapping runs send each reminder once", async (t) => {
  const { email } = await confirmed([birthday(3, 12)]);
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-02-19T15:00:00Z") });
  await Promise.all([processGiftReminders(), processGiftReminders(), processGiftReminders()]);
  t.mock.timers.reset();
  assert.equal(mailTo(email).length, 1);
  assert.equal(await count("public.gift_reminder_emails"), 1);
});

test("the marketing schedule sends due reminders", async (t) => {
  const { email } = await confirmed([birthday(3, 12)]);
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-02-19T15:00:00Z") });
  const response = await cron.GET(new Request("https://shop.example/api/cron/marketing-emails", { headers: { authorization: "Bearer cron_fixture" } }));
  t.mock.timers.reset();
  const body = await response.json();
  assert.deepEqual([response.status, body.giftReminders.sent], [200, 1], JSON.stringify(body));
  assert.equal(mailTo(email).length, 1);
});

test("missed days are caught up for a week, then skipped", async (t) => {
  const late = await confirmed([birthday(3, 12)]);
  await runOn(t, "2027-02-26");
  assert.equal(mailTo(late.email)[0].subject, "Dad's birthday is in 2 weeks");
  const tooLate = await confirmed([birthday(3, 12)]);
  await runOn(t, "2027-02-27");
  assert.equal(mailTo(tooLate.email).length, 0);
  await runOn(t, "2027-03-09");
  assert.equal(mailTo(tooLate.email)[0].subject, "Dad's birthday is in 3 days");
  const missed = await confirmed([birthday(3, 12)]);
  await runOn(t, "2027-03-10");
  assert.equal(mailTo(missed.email).length, 0);
});

test("dates added less than 21 or 10 days ahead skip what has passed", async (t) => {
  const fifteen = await confirmed([birthday(3, 12)], { since: "2027-02-25T09:00Z" });
  const five = await confirmed([birthday(3, 12)], { since: "2027-03-07T09:00Z" });
  for (const day of ["2027-02-25", "2027-03-02", "2027-03-07", "2027-03-12"]) await runOn(t, day);
  assert.deepEqual(mailTo(fifteen.email).map((mail) => mail.subject), ["Dad's birthday is in 10 days"]);
  assert.equal(mailTo(five.email).length, 0);
  await runOn(t, "2028-02-20");
  assert.equal(mailTo(five.email).length, 1);
  const date = { occasion: "birthday", month: 3, day: 12 };
  assert.equal(dates.nextReminderDay(date, "2027-02-25T09:00Z", "2027-02-25"), "2027-03-02");
  assert.equal(dates.nextReminderDay(date, "2027-03-07T09:00Z", "2027-03-07"), "2028-02-20");
});

test("February 29 reminders go out in every year", async (t) => {
  const { email } = await confirmed([birthday(2, 29)]);
  await runOn(t, "2027-02-07");
  assert.match(mailTo(email)[0].text, /February 28, 2027/);
  await runOn(t, "2028-02-08");
  assert.match(mailTo(email)[1].text, /February 29, 2028/);
});

test("reminders wait for daytime and for the switch", async (t) => {
  const { email } = await confirmed([birthday(3, 12)]);
  await runOn(t, "2027-02-19", 13);
  await setRemindersEnabled(false, "staff@example.com");
  await runOn(t, "2027-02-19");
  assert.equal(mailTo(email).length, 0);
  await setRemindersEnabled(true, "staff@example.com");
  await runOn(t, "2027-02-20");
  assert.equal(mailTo(email).length, 1);
});

test("a failed email is retried, and an interrupted one is never sent twice", async (t) => {
  const { email } = await confirmed([birthday(3, 12)]);
  mailFails = true;
  await runOn(t, "2027-02-19", 14);
  const [row] = await json("select * from public.gift_reminder_emails");
  assert.deepEqual([row.status, row.attempts], ["scheduled", 1]);
  mailFails = false;
  await sql("update public.gift_reminder_emails set created_at='2027-02-19T14:00Z'", "postgres");
  await runOn(t, "2027-02-19", 15);
  assert.equal(mailTo(email).length, 1);

  await sql("update public.gift_reminder_emails set status='sending', updated_at='2027-02-19T15:00Z'", "postgres");
  await runOn(t, "2027-02-19", 16);
  assert.equal(mailTo(email).length, 1);
  await sql("update public.gift_reminder_emails set status='sending', updated_at='2027-02-19T15:00Z'", "postgres");
  mails = [];
  await runOn(t, "2027-02-21");
  assert.equal(mails.length, 0);
  assert.equal(await sql("select status from public.gift_reminder_emails"), "failed");
});

test("editing a date moves its reminders, and removing and adding it back sends nothing again", async (t) => {
  const { email, token, id } = await confirmed([birthday(3, 12)]);
  await runOn(t, "2027-02-19");
  const [date] = await datesOf(email);
  assert.equal((await manage(token, { action: "save", id: date.id, date: birthday(3, 12, "Papa") })).status, 200);
  assert.equal(new Date((await datesOf(email))[0].confirmed_at).getUTCFullYear(), 2027);
  await runOn(t, "2027-02-20");
  assert.equal(mailTo(email).length, 1);

  assert.equal((await manage(token, { action: "save", id: date.id, date: birthday(4, 20, "Papa") })).status, 200);
  await runOn(t, "2027-03-02");
  assert.equal(mailTo(email).length, 1);
  await runOn(t, "2027-03-30");
  assert.equal(mailTo(email)[1].subject, "Papa is in 3 weeks");

  await manage(token, { action: "remove", id: date.id });
  await manage(token, { action: "save", id: null, date: birthday(4, 20, "Papa") });
  await sql(`update public.gift_reminder_dates set confirmed_at='2027-03-30T16:00Z' where subscriber_id='${id}'`, "postgres");
  await runOn(t, "2027-03-31");
  assert.equal(mailTo(email).length, 2);
});

test("stopping deletes everything, from the page and from the mail app", async (t) => {
  const page = await confirmed([birthday(3, 12)]);
  assert.equal((await manage(page.token, { action: "stop" })).status, 200);
  assert.equal((await manage(page.token, { action: "save", id: null, date: birthday(3, 12) })).status, 404);
  const oneClick = await confirmed([birthday(3, 12)]);
  const response = await stopRoute.POST(new Request(`https://shop.example/api/gift-reminders/stop?t=${oneClick.token}`, { method: "POST", body: "List-Unsubscribe=One-Click", headers: { "content-type": "application/x-www-form-urlencoded" } }));
  assert.equal(response.status, 200);
  assert.equal(await count("public.gift_reminder_subscribers"), 0);
  assert.equal(await count("public.gift_reminder_dates"), 0);
  const link = stopRoute.GET(new Request(`https://shop.example/api/gift-reminders/stop?t=${oneClick.token}`));
  assert.equal(link.headers.get("location"), `https://shop.example/gifts/reminders?t=${oneClick.token}`);
  await runOn(t, "2027-02-19");
  assert.equal(mails.length, 0);
});

test("a stranger can't add dates to a confirmed address, or use a changed link", async (t) => {
  const { email, token, id } = await confirmed([birthday(3, 12)]);
  const other = await confirmed([birthday(5, 1)]);
  assert.equal((await signUp(email, [birthday(3, 13, "Not mine")])).status, 200);
  await runOn(t, "2027-02-19");
  await runOn(t, "2027-02-20");
  assert.deepEqual(mailTo(email).map((mail) => mail.subject), ["Confirm your gift reminders", "Dad's birthday is in 3 weeks"]);
  assert.equal((await manage(`${id}.${other.token.split(".")[1]}`, { action: "stop" })).status, 403);
  const [theirs] = await datesOf(other.email);
  assert.equal((await manage(token, { action: "save", id: theirs.id, date: birthday(1, 1) })).status, 404);
  await manage(token, { action: "remove", id: theirs.id });
  assert.equal((await datesOf(other.email)).length, 1);
});

test("asking again for confirmed dates sends the link, not a new confirmation", async () => {
  const { email, token } = await confirmed([birthday(3, 12)]);
  await signUp(email, [birthday(3, 12)]);
  assert.equal(mailTo(email)[0].subject, "Your gift reminders");
  assert.equal(tokenIn(mailTo(email)[0]), token);
  assert.equal((await datesOf(email)).length, 1);
});

test("the form refuses bad dates, links, strangers and bots", async () => {
  const email = person("bad");
  for (const bad of [birthday(2, 30), birthday(13, 1), birthday(4, 31), birthday(3, 12, "win at evil.com"), birthday(3, 12, "<b>hi</b>"), birthday(3, 12, "x".repeat(41)), { occasion: "other", month: 3, day: 3, label: "" }, { occasion: "easter" }])
    assert.equal((await signUp(email, [bad])).status, 400, JSON.stringify(bad));
  assert.equal((await signUp(email, [])).status, 400);
  assert.equal((await signUp("nope", [birthday(3, 12)])).status, 400);
  assert.equal((await signUp(email, Array.from({ length: 11 }, (_, index) => birthday(1, index + 1)))).status, 400);
  assert.equal((await call(signUpRoute, "/api/gift-reminders", { email, dates: [birthday(3, 12)] }, { origin: "https://evil.example" })).status, 403);
  assert.equal((await signUp(email, [birthday(3, 12)], { website: "x" })).status, 200);
  assert.equal((await signUp(email, [birthday(2, 30)])).body.error, "That day isn't in that month.");
  assert.equal(mails.length, 0);
  assert.equal(await count("public.gift_reminder_subscribers"), 0);
});

test("one inbox gets at most 3 confirmation emails a day, however it is written", async () => {
  const name = `flood${randomUUID().slice(0, 6)}`;
  const statuses = [];
  for (const email of [`${name}@gmail.com`, `${name}+a@gmail.com`, `f.${name.slice(1)}@googlemail.com`, `${name}+b@gmail.com`])
    statuses.push((await signUp(email, [birthday(3, 12)])).status);
  assert.deepEqual(statuses, [200, 200, 200, 429]);
  assert.equal(mails.length, 3);
});

test("while reminders are off only staff can sign up, but links still work", async () => {
  const { token, email } = await confirmed([birthday(3, 12)]);
  await setRemindersEnabled(false, "staff@example.com");
  assert.equal((await signUp(person("off"), [birthday(3, 12)])).status, 410);
  assert.equal((await manage(token, { action: "save", id: null, date: { occasion: "christmas" } })).status, 200);
  assert.equal((await datesOf(email)).length, 2);
  Object.assign(session, { user: { id: randomUUID(), email: "staff@example.com" }, staff: true });
  assert.equal((await signUp(person("staff"), [birthday(3, 12)])).status, 200);
});

test("an address can hold 20 dates", async () => {
  const { email, token } = await confirmed(Array.from({ length: 10 }, (_, index) => birthday(1, index + 1)));
  for (let day = 11; day <= 19; day += 1) assert.equal((await manage(token, { action: "save", id: null, date: birthday(1, day) })).status, 200);
  await signUp(email, [birthday(2, 1), birthday(2, 2)]);
  assert.equal((await manage(token, { action: "confirm" })).status, 409);
  const waiting = (await datesOf(email)).filter((date) => !date.confirmed_at);
  await manage(token, { action: "remove", id: waiting[0].id });
  assert.equal((await manage(token, { action: "confirm" })).status, 200);
  assert.equal((await manage(token, { action: "save", id: null, date: birthday(2, 3) })).status, 409);
  const [first] = await datesOf(email);
  assert.equal((await manage(token, { action: "save", id: first.id, date: birthday(1, 15) })).status, 409);
});

test("sign-ups nobody confirms are deleted after 7 days, even while reminders are off", async (t) => {
  const { email } = await confirmed([birthday(3, 12)]);
  await signUp(email, [birthday(4, 1)]);
  const stale = person("stale");
  const fresh = person("fresh");
  await signUp(stale, [birthday(3, 12)]);
  await signUp(fresh, [birthday(3, 12)]);
  const age = (address, days) => sql(`update public.gift_reminder_dates set created_at=now()-interval '${days} days' where subscriber_id=(select id from public.gift_reminder_subscribers where email='${address}'); update public.gift_reminder_subscribers set updated_at=now()-interval '${days} days' where email='${address}'`, "postgres");
  await age(email, 8);
  await age(stale, 8);
  await age(fresh, 6);
  await setRemindersEnabled(false, "staff@example.com");
  await runOn(t, "2027-01-05");
  assert.equal((await datesOf(email)).length, 1);
  assert.equal(await count(`public.gift_reminder_subscribers where email='${stale}'`), 0);
  assert.equal((await datesOf(fresh)).length, 1);
});

test("anonymising a customer erases their reminders", async () => {
  const name = `erase${randomUUID().slice(0, 6)}`;
  assert.equal((await signUp(`${name}+gifts@gmail.com`, [birthday(3, 12)])).status, 200);
  const other = await confirmed([birthday(3, 12)]);
  await sql(`insert into public.customers(email) values('${name}@gmail.com')`);
  await sql(`update public.customers set email='anonymised+${name}@invalid', anonymised_at=now() where email='${name}@gmail.com'`);
  assert.deepEqual((await json("select email from public.gift_reminder_subscribers")).map((row) => row.email), [other.email]);
});

test("addresses that bounced or complained get nothing, but a marketing unsubscribe doesn't stop reminders", async (t) => {
  const [unsubscribed, bounced] = [await confirmed([birthday(3, 12)]), await confirmed([birthday(3, 12)])];
  await sql(`insert into public.marketing_suppressions values('${unsubscribed.email}','unsubscribed','test'),('${bounced.email}','bounced','test')`);
  await runOn(t, "2027-02-19");
  assert.equal(mailTo(unsubscribed.email).length, 1);
  assert.equal(mailTo(bounced.email).length, 0);
  assert.equal((await signUp(bounced.email, [birthday(5, 5)])).status, 200);
  assert.equal(mailTo(bounced.email).length, 0);
});

test("the 10 day email doesn't mention gift cards while they are off, and Black Friday promises no sale", async (t) => {
  const { email } = await confirmed([birthday(3, 12), { occasion: "black_friday" }]);
  await setGiftCardSales(false, "staff@example.com");
  await runOn(t, "2027-03-02");
  assert.ok(!/gift card/i.test(mailTo(email)[0].text));
  await runOn(t, "2027-11-05");
  assert.equal(mailTo(email)[1].subject, "Black Friday is in 3 weeks");
  assert.ok(!/sale|discount|% off/i.test(mailTo(email)[1].text));
});

test("staff can switch reminders and erase an address", async () => {
  const { email } = await confirmed([birthday(3, 12)]);
  const form = (values) => Object.entries(values).reduce((data, [key, value]) => (data.set(key, value), data), new FormData());
  assert.equal((await setGiftRemindersAction(null, form({ enabled: "false" }))).ok, false);
  Object.assign(session, { user: { id: randomUUID(), email: "staff@example.com" }, staff: true });
  assert.equal((await setGiftRemindersAction(null, form({ enabled: "false" }))).ok, true);
  assert.equal((await eraseGiftRemindersAction(null, form({ email }))).ok, true);
  assert.equal((await eraseGiftRemindersAction(null, form({ email }))).ok, false);
  assert.equal(await count("public.gift_reminder_subscribers"), 0);
});

test("customers' browsers can't read or change reminders, and dates change only through the functions", async () => {
  for (const role of ["anon", "authenticated"]) {
    for (const table of ["settings", "subscribers", "dates", "emails"])
      await assert.rejects(sql(`select * from public.gift_reminder_${table}`, role), /42501/);
    await assert.rejects(sql(`select public.request_gift_reminders('a@example.com','[]')`, role), /42501/);
    await assert.rejects(sql(`select public.clean_gift_reminders()`, role), /42501/);
  }
  await assert.rejects(sql("update public.gift_reminder_dates set confirmed_at=now()"), /42501/);
  await assert.rejects(sql("insert into public.gift_reminder_subscribers(email) values('a@example.com')"), /42501/);
  assert.equal(await count("pg_class where relname like 'gift_reminder_%' and relkind='r' and relrowsecurity"), 4);
});
