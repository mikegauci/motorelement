const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { createDatabase } = require("./support/postgres.cjs");
const { SHOP_SCHEMA } = require("./support/shopSchema.cjs");

const db = createDatabase("referrals_db");
const { sql } = db;
const json = async (query) => JSON.parse(await sql(`select coalesce(json_agg(r), '[]') from (${query}) r`));
const referral = async (id) => (await json(`select * from public.referrals where id='${id}'`))[0];
const card = async (id) => (await json(`select * from public.gift_cards where id='${id}'`))[0];
const text = (value) => (value === null ? "null" : `'${value}'`);
const person = (name) => `${name}-${randomUUID().slice(0, 8)}@example.com`;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const linkCode = () => Array.from({ length: 8 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join("");
const address = (line1, postalCode = "78701") => JSON.stringify({ line1, postalCode, country: "US" });

async function order(email, changes = {}) {
  const row = {
    id: randomUUID(), customer_email: email, status: "paid", total: 5000, amount_shipping: 500, amount_discount: 0,
    stripe_session_id: `cs_live_${randomUUID()}`, paid_at: new Date().toISOString(),
    shipping_address: address(`${randomUUID().slice(0, 6)} Oak St`), ...changes,
  };
  await sql(`insert into public.orders(${Object.keys(row)}) values(${Object.values(row).map(text)})`);
  return row.id;
}
const update = (id, set) => sql(`update public.orders set ${set} where id='${id}'`);
const deliver = (id) => update(id, "status='delivered', delivered_at=now()");
const linkFor = (email, testMode = false) => sql(`select public.referral_link_code('${email}','${linkCode()}',${testMode})`);
const settle = async (id) => JSON.parse((await sql(`select public.settle_referral('${id}','${randomUUID()}','x','ABCD')`)) || "null");

async function referrer(testMode = false) {
  const email = person("referrer");
  await order(email, { shipping_address: address("1 Main St."), stripe_session_id: `cs_${testMode ? "test" : "live"}_${randomUUID()}` });
  const code = await linkFor(email, testMode);
  return { email, code, id: await sql(`select id from public.referral_links where code='${code}'`) };
}

const claim = (linkId, email, testMode = false) => sql(`select public.claim_referral('${linkId}','${email}',${testMode})`);

async function invite(link, email = person("friend"), testMode = false) {
  const id = await claim(link.id, email, testMode);
  assert.ok(id);
  const code = `FRIEND-${randomUUID().slice(0, 8)}`;
  await sql(`update public.referrals set promotion_code='${code}', promotion_code_id='promo_${code}', code_expires_at=now()+interval '30 days' where id='${id}'`);
  return { id, email, code };
}

async function referred(link, changes = {}, email) {
  const friend = await invite(link, email);
  const orderId = await order(changes.customer_email ?? friend.email, { discount_code: friend.code, amount_discount: 675, ...changes });
  return { ...friend, orderId, result: await settle(orderId) };
}

test.before(async () => {
  await db.setup(SHOP_SCHEMA);
  for (const file of ["20261225100526_gift_card_balances", "20261225104923_gift_card_purchases", "20261225174708_gift_card_spending", "20261225190403_gift_card_send_time", "20261225215714_refer_a_friend"])
    db.migrate(`${file}.sql`);
});
test.after(() => db.drop());

test("only paying customers get a link, and always the same one", async () => {
  const email = person("buyer");
  assert.equal(await linkFor(email), "");
  await order(email, { paid_at: null, status: "pending" });
  assert.equal(await linkFor(email), "");
  await order(email, { channel: "etsy" });
  assert.equal(await linkFor(email), "");
  const refunded = await order(email, { status: "refunded" });
  assert.equal(await linkFor(email), "");
  await update(refunded, "status='paid'");
  const codes = await Promise.all(Array.from({ length: 6 }, () => linkFor(email)));
  assert.equal(new Set(codes).size, 1);
  assert.match(codes[0], /^[A-Z2-9]{8}$/);
  assert.equal(await linkFor(email.toUpperCase().replace("@", "+tag@")), codes[0]);
});

test("old Shopify buyers can refer, but can't be referred", async () => {
  const [buyer, unpaid] = [person("shopify"), person("shopify")];
  await sql(`insert into shopify_history.customers values(1,'${buyer}'),(2,'${unpaid}');
    insert into shopify_history.orders values(1,1,null,4000),(2,2,now(),4000),(3,2,null,0)`, "postgres");
  const code = await linkFor(buyer);
  assert.ok(code);
  assert.equal(await linkFor(unpaid), "");
  const link = await referrer();
  assert.equal(await claim(link.id, buyer), "");
  assert.ok(await claim(link.id, unpaid));
});

test("test orders and live orders are kept apart", async () => {
  const email = person("tester");
  await order(email, { stripe_session_id: `cs_test_${randomUUID()}` });
  assert.equal(await linkFor(email), "");
  assert.ok(await linkFor(email, true));
  assert.ok(await claim((await referrer()).id, email));
});

test("own links, aliases and existing customers are refused", async () => {
  await order("jo.driver@gmail.com");
  const code = await linkFor("jo.driver@gmail.com");
  const id = await sql(`select id from public.referral_links where code='${code}'`);
  for (const alias of ["jo.driver@gmail.com", "JoDriver+two@googlemail.com", " jodriver@gmail.com "]) assert.equal(await claim(id, alias), "");
  const buyer = person("buyer");
  await order(buyer);
  assert.equal(await claim(id, buyer), "");
});

test("a friend belongs to the first referrer until the code expires", async () => {
  const [first, second] = [await referrer(), await referrer()];
  const friend = await invite(first);
  assert.equal(await claim(second.id, friend.email.replace("@", "+again@")), friend.id);
  assert.equal((await referral(friend.id)).link_id, first.id);
  await sql(`update public.referrals set code_expires_at=now()-interval '1 day' where id='${friend.id}'`);
  assert.equal(await claim(second.id, friend.email), friend.id);
  const row = await referral(friend.id);
  assert.deepEqual([row.link_id, row.promotion_code, row.promotion_code_id], [second.id, null, null]);
});

test("a code works for its owner until they have ordered", async () => {
  const friend = await invite(await referrer());
  const owner = () => sql(`select public.referral_code_email('promo_${friend.code}')`);
  assert.equal(await owner(), friend.email);
  await order(friend.email);
  assert.equal(await owner(), "");
});

test("delivery releases $10 once, even when many calls arrive together", async () => {
  const { id, orderId, result } = await referred(await referrer());
  assert.deepEqual([result.from, result.to], ["invited", "pending"]);
  assert.equal((await settle(orderId)).to, "pending");
  await deliver(orderId);
  const results = await Promise.all(Array.from({ length: 12 }, () => settle(orderId)));
  assert.equal(results.filter((entry) => entry.from === "pending" && entry.to === "released").length, 1);
  const row = await referral(id);
  const credit = await card(row.gift_card_id);
  assert.deepEqual([credit.balance, credit.kind, credit.source, credit.order_id], [1000, "store_credit", "referral", orderId]);
  const days = (Date.parse(credit.expires_at) - Date.now()) / 86400000;
  assert.ok(days > 364 && days < 367);
  assert.equal(await sql(`select count(*) from public.gift_cards where order_id='${orderId}'`), "1");
});

test("a delivery seen before the payment step still pays once", async () => {
  const friend = await invite(await referrer());
  const orderId = await order(friend.email, { discount_code: friend.code, status: "delivered" });
  assert.equal((await settle(orderId)).to, "released");
  assert.equal((await settle(orderId)).to, "released");
});

test("orders that don't earn credit are blocked with a reason", async () => {
  const link = await referrer();
  assert.equal((await referred(link, { customer_email: link.email })).result.reason, "self_referral");
  assert.equal((await referred(link, { total: 4174 })).result.reason, "below_minimum");
  assert.equal((await referred(link, { total: 4175 })).result.to, "pending");
  const returning = person("returning");
  await order(returning, { paid_at: "2026-01-01T00:00:00Z" });
  assert.equal((await referred(link, { customer_email: returning })).result.reason, "existing_customer");
  const { orderId } = await referred(link, { customer_email: link.email });
  await deliver(orderId);
  assert.equal((await settle(orderId)).to, "blocked");
});

test("the same delivery address waits for a decision", async () => {
  const link = await referrer();
  const same = { shipping_address: address("1 main st", "78 701") };
  const [approved, rejected] = [await referred(link, same), await referred(link, same)];
  assert.deepEqual([approved.result.to, approved.result.reason], ["review", "same_address"]);
  await deliver(approved.orderId);
  await deliver(rejected.orderId);
  assert.equal((await settle(approved.orderId)).to, "review");
  assert.equal(await sql(`select public.decide_referral('${approved.id}',true,'staff')`), approved.orderId);
  assert.equal(await sql(`select public.decide_referral('${approved.id}',false,'staff')`), "");
  assert.equal((await settle(approved.orderId)).to, "released");
  await sql(`select public.decide_referral('${rejected.id}',false,'staff')`);
  assert.deepEqual([(await settle(rejected.orderId)).to, (await referral(rejected.id)).reason], ["blocked", "rejected"]);
});

test("a refund cancels the credit unless $30 of products is left", async () => {
  const link = await referrer();
  const kept = await referred(link);
  await update(kept.orderId, "amount_refunded=825");
  assert.equal((await settle(kept.orderId)).to, "pending");
  await update(kept.orderId, "amount_refunded=826");
  await deliver(kept.orderId);
  assert.equal((await settle(kept.orderId)).to, "cancelled");
  const cancelled = await referred(link);
  await update(cancelled.orderId, "status='cancelled'");
  assert.equal((await settle(cancelled.orderId)).to, "cancelled");
  await deliver(cancelled.orderId);
  assert.equal((await settle(cancelled.orderId)).to, "cancelled");
  assert.equal((await referral(cancelled.id)).gift_card_id, null);
});

test("a refund after release freezes what is unspent and reports the rest", async () => {
  const { id, orderId } = await referred(await referrer());
  await deliver(orderId);
  await settle(orderId);
  const { gift_card_id: cardId } = await referral(id);
  const hold = JSON.parse(await sql(`select to_json(h) from public.hold_gift_card('${randomUUID()}','${cardId}',400) h`));
  await sql(`select public.capture_gift_card_hold('${hold.id}')`);
  await update(orderId, "status='refunded', amount_refunded=4325");
  const results = await Promise.all(Array.from({ length: 6 }, () => settle(orderId)));
  assert.equal(results.filter((entry) => entry.from === "released" && entry.to === "cancelled").length, 1);
  assert.equal((await referral(id)).spent, 400);
  assert.deepEqual([(await card(cardId)).status, (await card(cardId)).balance], ["disabled", 600]);
});

test("a refund and a delivery that arrive together never leave usable credit", async () => {
  const link = await referrer();
  for (let round = 0; round < 6; round += 1) {
    const { id, orderId } = await referred(link);
    await deliver(orderId);
    await Promise.all([
      settle(orderId),
      update(orderId, "amount_refunded=4325").then(() => settle(orderId)),
      settle(orderId),
    ]);
    const row = await referral(id);
    assert.equal(row.status, "cancelled");
    if (row.gift_card_id) assert.equal((await card(row.gift_card_id)).status, "disabled");
  }
});

test("a referrer earns at most 10 rewards in a year, even at the same moment", async () => {
  const link = await referrer();
  const all = [];
  for (let count = 0; count < 13; count += 1) all.push(await referred(link));
  await Promise.all(all.map(({ orderId }) => deliver(orderId)));
  const results = await Promise.all(all.map(({ orderId }) => settle(orderId)));
  assert.equal(results.filter((entry) => entry.to === "released").length, 10);
  assert.equal(results.filter((entry) => entry.reason === "yearly_limit").length, 3);
  await sql(`update public.referrals set released_at=now()-interval '13 months' where link_id='${link.id}'`, "postgres");
  const next = await referred(link);
  await deliver(next.orderId);
  assert.equal((await settle(next.orderId)).to, "released");
});

test("a code can only count for one order", async () => {
  const friend = await invite(await referrer());
  const [a, b] = [await order(friend.email, { discount_code: friend.code }), await order(friend.email, { discount_code: friend.code })];
  const results = await Promise.all([settle(a), settle(b)]);
  assert.equal(results.filter(Boolean).length, 1);
});

test("credit from a test referral can't be spent on a live order", async () => {
  const link = await referrer(true);
  const friend = await invite(link, person("friend"), true);
  const orderId = await order(friend.email, { discount_code: friend.code, stripe_session_id: `cs_test_${randomUUID()}`, status: "delivered" });
  await settle(orderId);
  const { gift_card_id: cardId } = await referral(friend.id);
  const next = await order(null, { status: "pending", paid_at: null, stripe_session_id: null });
  const hold = (testMode) => sql(`select public.hold_order_gift_cards('${next}',array['${cardId}']::uuid[],500,${testMode})`);
  await assert.rejects(hold(false), /wrong_mode/);
  await hold(true);
});

test("the sweep finds missed work once and leaves settled referrals alone", async () => {
  const pending = async () => (await sql("select public.referral_orders_to_settle(false)")).split("\n").filter(Boolean);
  for (const id of await pending()) await settle(id);
  assert.deepEqual(await pending(), []);
  const friend = await invite(await referrer());
  const orderId = await order(friend.email, { discount_code: friend.code });
  assert.deepEqual(await pending(), [orderId]);
  await settle(orderId);
  assert.deepEqual(await pending(), []);
  await deliver(orderId);
  assert.deepEqual(await pending(), [orderId]);
  await settle(orderId);
  await update(orderId, "amount_refunded=4325");
  assert.deepEqual(await pending(), [orderId]);
  await settle(orderId);
  assert.deepEqual(await pending(), []);
});

test("anonymising a customer erases their emails and drops unpaid rewards", async () => {
  const link = await referrer();
  await sql(`insert into public.customers(email) values('${link.email}')`);
  const { id, orderId } = await referred(link);
  await sql(`update public.customers set email='gone-${id}@invalid', anonymised_at=now() where email='${link.email}'`);
  assert.deepEqual(await json(`select email, email_key from public.referral_links where id='${link.id}'`), [{ email: null, email_key: null }]);
  assert.equal((await referral(id)).reason, "referrer_deleted");
  await deliver(orderId);
  assert.equal((await settle(orderId)).to, "cancelled");
  assert.equal(await claim(link.id, person("late")), "");
});

test("customers can't read or change referrals, and staff code can't write rewards directly", async () => {
  for (const role of ["anon", "authenticated"]) {
    for (const table of ["referrals", "referral_links", "referral_settings"]) {
      await assert.rejects(sql(`select * from public.${table}`, role), /permission denied/);
    }
    for (const call of ["referral_link_code('a@b.co','ABCDEFGH',false)", "claim_referral(gen_random_uuid(),'a@b.co',false)", "referral_code_email('x')",
      "same_inbox('a','b')", "settle_referral(gen_random_uuid(),'a','b','ABCD')", "decide_referral(gen_random_uuid(),true,'x')",
      "referral_orders_to_settle(false)", "is_test_gift_card(gen_random_uuid())"]) {
      await assert.rejects(sql(`select public.${call}`, role), /permission denied/);
    }
  }
  await assert.rejects(sql("update public.referrals set status='pending'"), /permission denied/);
  await assert.rejects(sql("insert into public.referral_links(code) values('ABCDEFGH')"), /permission denied/);
  assert.equal(await sql("select bool_and(relrowsecurity) from pg_class where relname in ('referrals','referral_links','referral_settings')", "postgres"), "t");
  assert.equal(await sql("select enabled from public.referral_settings"), "f");
});
