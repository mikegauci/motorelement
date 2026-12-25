const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { createDatabase } = require("./support/postgres.cjs");

const db = createDatabase("gift_card_spending_db");
const { sql } = db;
const json = async (query) => JSON.parse(await sql(`select to_jsonb(r) from ${query} r`));
const card = (id) => json(`(select * from public.gift_cards where id='${id}')`);
const order = (id) => json(`(select * from public.orders where id='${id}')`);
const holds = async (id) => JSON.parse(await sql(`select coalesce(json_agg(h order by created_at, id), '[]') from public.gift_card_holds h where order_id='${id}'`));
const issue = (amount, { kind = "gift_card", expires = "null" } = {}) =>
  json(`public.issue_gift_card('${randomUUID()}','${randomUUID()}','x','ABCD','${kind}','admin',${amount},${expires})`);
const soon = (days) => `now()+interval '${days} days'`;

async function newOrder(total = 5000, email = null) {
  const id = randomUUID();
  await sql(`insert into public.orders(id,total,customer_email) values('${id}',${total},${email ? `'${email}'` : "null"})`);
  return id;
}
const hold = (orderId, cards, amount, { test: testMode = false, extra = "" } = {}) =>
  sql(`select public.hold_order_gift_cards('${orderId}',array[${cards.map((id) => `'${id}'`)}]::uuid[],${amount},${testMode}${extra})`);
const pay = (id) => sql(`update public.orders set status='paid',paid_at=now() where id='${id}'`);
const capture = async (id) => Number(await sql(`select public.capture_order_gift_cards('${id}')`));
const release = (id) => sql(`select public.release_order_gift_cards('${id}')`);
const refund = (id, amount, key = randomUUID()) => json(`public.refund_order_gift_cards('${key}','${id}',${amount},'staff','Test')`);
const cardRefund = (id, total) => sql(`select public.record_order_card_refund('${id}',${total})`);
const fails = (promise, code) => assert.rejects(promise, new RegExp(`: ${code}`));

async function balance(id, total, held) {
  const row = await card(id);
  assert.deepEqual([row.balance, row.held], [total, held]);
  assert.equal(await sql(`select sum(balance_change)||','||sum(held_change) from public.gift_card_entries where gift_card_id='${id}'`), `${total},${held}`);
}

test.before(async () => {
  await db.setup(`
    create table public.customers(id uuid primary key default gen_random_uuid(), email text unique, name text, anonymised_at timestamptz);
    create table public.orders(id uuid primary key, status text not null default 'pending', channel text not null default 'web',
      total integer not null, amount_discount integer not null default 0, discount_code text,
      amount_refunded integer not null default 0, customer_email text, paid_at timestamptz);`);
  for (const file of ["20261225100526_gift_card_balances", "20261225104923_gift_card_purchases", "20261225174708_gift_card_spending", "20261225190403_gift_card_send_time"])
    db.migrate(`${file}.sql`);
});
test.after(() => db.drop());

test("credit that expires soonest is spent first, then the smallest balance", async () => {
  const [big, small, late, early] = [
    await issue(5000), await issue(1000),
    await issue(1000, { kind: "store_credit", expires: soon(90) }), await issue(1000, { kind: "store_credit", expires: soon(10) }),
  ].map((row) => row.id);
  const id = await newOrder(5000);
  await hold(id, [big, small, late, early], 3500);
  await balance(early, 1000, 1000);
  await balance(late, 1000, 1000);
  await balance(small, 1000, 1000);
  await balance(big, 5000, 500);
  assert.equal((await order(id)).gift_card_amount, 3500);
  await fails(hold(id, [big], 100), "order_not_open");
  assert.equal(await capture(id), 0);
  assert.equal(await capture(id), 0);
  await balance(big, 4500, 0);
  await balance(early, 0, 0);
});

test("a hold is all or nothing", async () => {
  const [a, b] = [(await issue(1000)).id, (await issue(1000)).id];
  const id = await newOrder(5000);
  await fails(hold(id, [a, b], 2001), "insufficient_balance");
  await balance(a, 1000, 0);
  await sql(`select public.set_gift_card_disabled('${randomUUID()}','${b}',true,'staff','Lost')`);
  await fails(hold(id, [a, b], 500), "card_disabled");
  await fails(hold(id, [a, randomUUID()], 500), "card_not_found");
  await fails(hold(id, [a], 5001), "invalid_amount");
  await balance(a, 1000, 0);
  assert.equal((await order(id)).gift_card_amount, 0);
});

test("two checkouts racing for one card can't both have it, in any card order", async () => {
  const [a, b] = [(await issue(3000)).id, (await issue(3000)).id];
  const orders = await Promise.all(Array.from({ length: 8 }, () => newOrder(5000)));
  const results = await Promise.allSettled(orders.map((id, index) => hold(id, index % 2 ? [a, b] : [b, a], 5000)));
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  for (const { reason } of results.filter((result) => result.reason)) assert.match(reason.message, /insufficient_balance/);
  assert.equal((await card(a)).held + (await card(b)).held, 5000);
});

test("test cards need test mode and real cards need live mode", async () => {
  const live = (await issue(2000)).id;
  const purchase = randomUUID();
  await sql(`insert into public.gift_card_purchases(id,amount,recipient_name,recipient_email,sender_name,test_mode) values('${purchase}',2000,'a','a@example.com','b',true)`);
  const testCard = (await issue(2000)).id;
  await sql(`select public.complete_gift_card_purchase('${purchase}','${testCard}','pi','b@example.com')`);
  const id = await newOrder();
  await fails(hold(id, [live], 100, { test: true }), "wrong_mode");
  await fails(hold(id, [testCard], 100), "wrong_mode");
  await fails(hold(id, [testCard, live], 100, { test: true }), "wrong_mode");
  await hold(id, [testCard], 100, { test: true });
});

test("release returns the balance once and never undoes a paid order", async () => {
  const a = (await issue(3000)).id;
  const id = await newOrder();
  await hold(id, [a], 3000);
  await release(id);
  await release(id);
  await balance(a, 3000, 0);
  const paid = await newOrder();
  await hold(paid, [a], 3000);
  await pay(paid);
  await release(paid);
  await balance(a, 3000, 3000);
  assert.equal(await capture(paid), 0);
  await balance(a, 0, 0);
});

test("a late payment takes the released balance again, or reports what is missing", async () => {
  const a = (await issue(3000)).id;
  const id = await newOrder();
  await hold(id, [a], 2000);
  await release(id);
  assert.equal(await capture(id), 0);
  assert.equal(await capture(id), 0);
  await balance(a, 1000, 0);
  const second = await newOrder();
  await hold(second, [a], 1000);
  await release(second);
  const third = await newOrder();
  await hold(third, [a], 800);
  assert.equal(await capture(second), 1000);
  assert.equal(await capture(second), 1000);
  await balance(a, 1000, 800);
});

test("capture and release racing never lose or double money", async () => {
  for (let run = 0; run < 5; run += 1) {
    const a = (await issue(1000)).id;
    const id = await newOrder();
    await hold(id, [a], 1000);
    const [, short] = await Promise.all([release(id), capture(id), release(id), capture(id)]);
    assert.equal(short, 0);
    await balance(a, 0, 0);
  }
});

test("refunds go back once, never-expiring cards first, and never above what was spent", async () => {
  const gift = (await issue(2000)).id;
  const credit = (await issue(1000, { kind: "store_credit", expires: soon(5) })).id;
  const id = await newOrder(5000);
  await hold(id, [gift, credit], 3000);
  await fails(refund(id, 100), "refund_too_large");
  await capture(id);
  await pay(id);
  await cardRefund(id, 2000);
  await cardRefund(id, 1500);
  const key = randomUUID();
  await Promise.all([refund(id, 2500, key), refund(id, 2500, key)]);
  let row = await order(id);
  assert.deepEqual([row.amount_refunded, row.gift_card_refunded], [4500, 2500]);
  await balance(gift, 2000, 0);
  await balance(credit, 500, 0);
  assert.ok(Date.parse((await card(credit)).expires_at) > Date.now() + 29 * 86400000);
  await fails(refund(id, 501), "refund_too_large");
  await cardRefund(id, 2000);
  await refund(id, 500);
  row = await order(id);
  assert.deepEqual([row.amount_refunded, row.gift_card_refunded], [5000, 3000]);
  await fails(refund(id, 1), "refund_too_large");
});

test("parallel refunds stop at the amount spent", async () => {
  const a = (await issue(1000)).id;
  const id = await newOrder(1000);
  await hold(id, [a], 1000);
  await capture(id);
  const results = await Promise.allSettled(Array.from({ length: 6 }, () => refund(id, 300)));
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 3);
  assert.equal((await order(id)).gift_card_refunded, 900);
  await balance(a, 900, 0);
});

test("code uses are counted across open and paid checkouts", async () => {
  const a = (await issue(9000)).id;
  const code = `,300,'SAVE','promo_${randomUUID()}',1`;
  const [first, second] = [await newOrder(), await newOrder()];
  const results = await Promise.allSettled([hold(first, [a], 100, { extra: code }), hold(second, [a], 100, { extra: code })]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  const [won, lost] = results[0].status === "fulfilled" ? [first, second] : [second, first];
  assert.deepEqual([(await order(won)).amount_discount, (await order(won)).discount_code], [300, "SAVE"]);
  await fails(hold(lost, [a], 100, { extra: code }), "code_used_up");
  await release(won);
  await hold(lost, [a], 100, { extra: code });
  await capture(lost);
  await pay(lost);
  await fails(hold(await newOrder(), [a], 100, { extra: code }), "code_used_up");
});

test("first-order codes need an email with no other order", async () => {
  const a = (await issue(9000)).id;
  const extra = () => `,300,'WELCOME','promo_${randomUUID()}',1,true`;
  await fails(hold(await newOrder(), [a], 100, { extra: extra() }), "not_first_order");
  const open = await newOrder(5000, "New@example.com");
  await hold(open, [a], 100, { extra: extra() });
  const second = await newOrder(5000, "new@example.com");
  await fails(hold(second, [a], 100, { extra: extra() }), "not_first_order");
  await release(open);
  await hold(second, [a], 100, { extra: extra() });
  await pay(second);
  await fails(hold(await newOrder(5000, "new@example.com"), [a], 100, { extra: extra() }), "not_first_order");
});

test("a dispute freezes the card and winning unfreezes only that freeze", async () => {
  const purchase = randomUUID();
  await sql(`insert into public.gift_card_purchases(id,amount,recipient_name,recipient_email,sender_name) values('${purchase}',2000,'a','a@example.com','b')`);
  const dispute = (status, key = randomUUID()) => json(`public.set_gift_card_dispute('${purchase}','${status}','${key}')`);
  await fails(dispute("open"), "purchase_not_completed");
  const id = (await issue(2000)).id;
  await sql(`select public.complete_gift_card_purchase('${purchase}','${id}','pi2','b@example.com')`);
  const key = randomUUID();
  await dispute("open", key);
  await dispute("open", key);
  assert.equal((await card(id)).status, "disabled");
  await fails(hold(await newOrder(), [id], 100), "card_disabled");
  assert.equal((await dispute("won")).dispute_status, "won");
  assert.equal((await card(id)).status, "active");
  await sql(`select public.set_gift_card_disabled('${randomUUID()}','${id}',true,'staff','Fraud')`);
  await dispute("open");
  await dispute("won");
  assert.equal((await card(id)).status, "disabled");
  await sql(`select public.set_gift_card_disabled('${randomUUID()}','${id}',false,'staff','OK')`);
  await dispute("lost");
  assert.equal((await card(id)).status, "disabled");
  await sql(`select public.refund_gift_card_purchase('${purchase}',2000)`);
  await dispute("won");
  assert.equal((await card(id)).status, "disabled");
});

test("customers can't call the functions and spending starts off", async () => {
  assert.equal(await sql("select spending_enabled from public.gift_card_settings"), "f");
  for (const call of [
    `hold_order_gift_cards('${randomUUID()}',array[]::uuid[],1,false)`, `capture_order_gift_cards('${randomUUID()}')`,
    `release_order_gift_cards('${randomUUID()}')`, `refund_order_gift_cards('k','${randomUUID()}',1)`,
    `record_order_card_refund('${randomUUID()}',1)`, `set_gift_card_dispute('${randomUUID()}','won','k')`, `promotion_code_uses('x')`,
  ]) for (const role of ["anon", "authenticated"]) await assert.rejects(sql(`select public.${call}`, role), /permission denied/);
});
