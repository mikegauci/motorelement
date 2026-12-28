const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { createDatabase } = require("./support/postgres.cjs");
const { SHOP_SCHEMA, STORAGE_SCHEMA } = require("./support/shopSchema.cjs");

const db = createDatabase("creator_payouts");
const { sql } = db;
const STAFF = "staff@example.com";
let made = 0;

const rows = async (query, role) => JSON.parse(await sql(`select coalesce(json_agg(r), '[]') from (${query}) r`, role));
const one = async (query) => (await rows(query))[0];

async function creator(extra = "") {
  made += 1;
  const id = randomUUID();
  await sql(`insert into public.creators(id,name,email,country,instagram,paypal_email,code,test_mode)
    values('${id}','Sam','sam.drives${made}@gmail.com','MT','sam${made}','pay${made}@example.com','SAM${1000 + made}',true);
    update public.creators set status='approved', promotion_code_id='promo_${id}' where id='${id}';`);
  if (extra) await sql(`update public.creators set ${extra} where id='${id}'`, "postgres");
  return one(`select * from public.creators where id='${id}'`);
}

async function order(owner, { products = 10000, shipping = 750, discount = 1500, email = "buyer@example.com", deliveredDaysAgo = null, paid = true, session = "cs_test_x" } = {}) {
  const id = randomUUID();
  const delivered = deliveredDaysAgo === null ? "null" : `now() - interval '${deliveredDaysAgo} days'`;
  await sql(`insert into public.orders(id,total,amount_shipping,amount_discount,customer_email,creator_id,stripe_session_id,status,paid_at,delivered_at)
    values('${id}',${products + shipping},${shipping},${discount},${email ? `'${email}'` : "null"},'${owner.id}','${session}_${id}',
      '${paid ? (deliveredDaysAgo === null ? "paid" : "delivered") : "pending"}',${paid ? "now()" : "null"},${delivered})`, "postgres");
  return id;
}

const settle = async (id) => JSON.parse((await sql(`select public.settle_creator_commission('${id}',10,30)`)) || "null");
const refund = (id, amount, status = "delivered") => sql(`update public.orders set amount_refunded=${amount}, status='${status}' where id='${id}'`);
const commission = (id) => one(`select * from public.creator_commissions where order_id='${id}'`);
const balance = (owner) => one(`select pending, ready, sending, paid from public.creator_balances(true,'${owner.id}')`);
const cost = async (id) => Number(await sql(`select creator_commission from public.orders where id='${id}'`));
const open = (owner) => one(`select * from public.open_creator_payout('${owner.id}',2500,501,'${STAFF}')`);
const markPaid = (id) => sql(`select public.mark_creator_payout_paid('${id}',' REF1 ','${STAFF}')`);
const due = async () => (await rows("select * from public.creator_orders_to_settle(true,10) as id")).map((row) => row.id);

test.before(async () => {
  await db.setup(SHOP_SCHEMA + STORAGE_SCHEMA);
  for (const file of ["20261225100526_gift_card_balances", "20261225104923_gift_card_purchases", "20261225174708_gift_card_spending", "20261225190403_gift_card_send_time", "20261225215714_refer_a_friend", "20261226081050_creator_applications", "20261226120000_creator_commissions", "20261227190000_customers_corner_listings", "20261228120000_customers_corner_fees", "20261228170000_customers_corner_commission"]) db.migrate(`${file}.sql`);
});
test.after(() => db.drop());

test("commission is 10% of what was paid for products, once, however often it is settled", async () => {
  const sam = await creator();
  const id = await order(sam);
  const results = await Promise.all(Array.from({ length: 5 }, () => settle(id)));
  assert.equal(results.filter((result) => result.created).length, 1);
  const row = await commission(id);
  assert.deepEqual([row.rate, row.earned, row.amount, row.paid_out, row.payable_at], [10, 850, 850, 0, null]);
  assert.equal(await cost(id), 850);
  await sql(`select public.settle_creator_commission('${id}',20,30)`);
  assert.deepEqual([(await commission(id)).rate, (await commission(id)).amount], [10, 850]);
});

test("unpaid, own, unknown and other-mode orders earn nothing", async () => {
  const sam = await creator();
  const own = sam.email.replace("sam.drives", "Sam.Dri.ves").replace("@gmail", "+shop@gmail");
  const ids = [
    await order(sam, { paid: false }),
    await order(sam, { email: own }),
    await order(sam, { email: null }),
    await order(sam, { session: "cs_live_x" }),
    await order(sam, { products: 1500 }),
  ];
  for (const id of ids) {
    assert.equal(await settle(id), null);
    assert.equal(await commission(id), undefined);
  }
  const waiting = await due();
  assert.ok(ids.every((id) => !waiting.includes(id)));
});

test("refunds reduce or cancel the commission before it is paid", async () => {
  const sam = await creator();
  const id = await order(sam, { deliveredDaysAgo: 31 });
  await settle(id);
  await refund(id, 3500);
  assert.ok((await due()).includes(id));
  await settle(id);
  assert.deepEqual([(await commission(id)).amount, (await balance(sam)).ready], [500, 500]);
  await refund(id, 9250, "refunded");
  await settle(id);
  assert.deepEqual([(await commission(id)).amount, await cost(id), (await balance(sam)).ready], [0, 0, 0]);
  assert.ok(!(await due()).includes(id));

  const early = await order(sam);
  await refund(early, 9250, "refunded");
  await settle(early);
  assert.equal((await commission(early)).amount, 0);
});

test("commission is payable 30 days after delivery and follows a corrected delivery date", async () => {
  const sam = await creator();
  const id = await order(sam, { products: 41500 });
  await settle(id);
  assert.deepEqual(await balance(sam), { pending: 4000, ready: 0, sending: 0, paid: 0 });
  for (const [days, pending, ready] of [[29, 4000, 0], [30, 0, 4000], [2, 4000, 0]]) {
    await sql(`update public.orders set status='delivered', delivered_at=now() - interval '${days} days 1 minute' where id='${id}'`);
    assert.ok((await due()).includes(id));
    await settle(id);
    assert.deepEqual(await balance(sam), { pending, ready, sending: 0, paid: 0 }, `${days} days`);
  }
});

test("orders from before commission existed are picked up", async () => {
  const id = await order(await creator(), { deliveredDaysAgo: 3 });
  assert.ok((await due()).includes(id));
  await settle(id);
  assert.ok(!(await due()).includes(id));
});

test("a payout needs $25, or just over $5 once paused", async () => {
  const sam = await creator();
  await settle(await order(sam, { products: 26400, deliveredDaysAgo: 40 }));
  await assert.rejects(open(sam), /below_minimum/);
  await settle(await order(sam, { products: 1600, deliveredDaysAgo: 40 }));
  assert.equal((await open(sam)).amount, 2500);

  const leaving = await creator();
  await settle(await order(leaving, { products: 6500, deliveredDaysAgo: 40 }));
  await sql(`update public.creators set status='paused' where id='${leaving.id}'`);
  await assert.rejects(open(leaving), /below_minimum/);
  await settle(await order(leaving, { products: 1600, deliveredDaysAgo: 40 }));
  assert.equal((await open(leaving)).amount, 510);
});

test("double clicks open one payout and mark it paid once", async () => {
  const sam = await creator();
  await settle(await order(sam, { products: 41500, deliveredDaysAgo: 40 }));
  const opened = await Promise.all([open(sam), open(sam), open(sam)]);
  assert.equal(new Set(opened.map((payout) => payout.id)).size, 1);
  const [{ id }] = opened;
  const marked = await Promise.all([markPaid(id), markPaid(id), markPaid(id)]);
  assert.deepEqual(marked.filter(Boolean), [id]);
  const paid = await one(`select * from public.creator_payouts where id='${id}'`);
  assert.deepEqual([paid.status, paid.amount, paid.paypal_reference, paid.paypal_email], ["paid", 4000, "REF1", sam.paypal_email]);
  await assert.rejects(open(sam), /below_minimum/);
  assert.equal(await sql(`select public.cancel_creator_payout('${id}')`), "f");
  assert.deepEqual(await balance(sam), { pending: 0, ready: 0, sending: 0, paid: 4000 });
});

test("a refund after a payout comes off the next one", async () => {
  const sam = await creator();
  const first = await order(sam, { products: 41500, deliveredDaysAgo: 40 });
  await settle(first);
  await markPaid((await open(sam)).id);
  await refund(first, 40750, "refunded");
  await settle(first);
  assert.deepEqual([(await balance(sam)).ready, await cost(first)], [-4000, 4000]);
  await settle(await order(sam, { products: 71500, deliveredDaysAgo: 40 }));
  assert.equal((await balance(sam)).ready, 3000);
  const next = await open(sam);
  assert.equal(next.amount, 3000);
  assert.deepEqual((await rows(`select amount from public.creator_payout_items where payout_id='${next.id}' order by amount`)).map((row) => row.amount), [-4000, 7000]);
  assert.equal(await cost(first), 0);
  await markPaid(next.id);
  assert.deepEqual(await balance(sam), { pending: 0, ready: 0, sending: 0, paid: 7000 });
});

test("a refund while a payout is open doesn't change what was sent", async () => {
  const sam = await creator();
  const id = await order(sam, { products: 41500, deliveredDaysAgo: 40 });
  await settle(id);
  const payout = await open(sam);
  await refund(id, 10000);
  await settle(id);
  await markPaid(payout.id);
  assert.deepEqual(await balance(sam), { pending: 0, ready: -1000, sending: 0, paid: 4000 });
});

test("cancelling an unsent payout puts the money back", async () => {
  const sam = await creator();
  const id = await order(sam, { products: 41500, deliveredDaysAgo: 40 });
  await settle(id);
  const payout = await open(sam);
  await refund(id, 5000);
  await settle(id);
  assert.equal(await sql(`select public.cancel_creator_payout('${payout.id}')`), "t");
  assert.equal(await markPaid(payout.id), "");
  assert.deepEqual([await balance(sam), await cost(id)], [{ pending: 0, ready: 3500, sending: 0, paid: 0 }, 3500]);
});

test("refunds and payouts at the same moment never lose or double count money", async () => {
  const sam = await creator();
  const ids = [];
  for (let index = 0; index < 6; index += 1) {
    ids.push(await order(sam, { products: 41500, deliveredDaysAgo: 40 }));
    await settle(ids[index]);
  }
  await Promise.all([
    ...ids.slice(0, 3).map((id) => refund(id, 40750, "refunded").then(() => settle(id))),
    open(sam).then((payout) => markPaid(payout.id)),
    open(sam),
    ...ids.slice(3).map((id) => settle(id)),
  ]);
  const totals = await balance(sam);
  assert.equal(totals.paid + totals.sending + totals.ready, 12000);
  const wrong = await one(`select count(*)::int n from public.creator_commissions c where creator_id='${sam.id}'
    and paid_out <> coalesce((select sum(amount) from public.creator_payout_items where commission_id=c.id),0)`);
  assert.equal(wrong.n, 0);
});

test("staff can cancel and restore a commission", async () => {
  const sam = await creator();
  const id = await order(sam, { products: 41500, deliveredDaysAgo: 40 });
  await settle(id);
  const cancel = (reason) => sql(`select public.set_creator_commission_cancelled('${id}',${reason},'${STAFF}')`);
  assert.equal(await cancel("'Chargeback'"), "t");
  assert.equal(await cancel("'Again'"), "f");
  await settle(id);
  const row = await commission(id);
  assert.deepEqual([row.amount, row.cancel_reason, row.cancelled_by], [0, "Chargeback", STAFF]);
  assert.equal(await cancel("null"), "t");
  assert.equal((await commission(id)).amount, 4000);
});

test("erasing removes personal data but keeps the payout records", async () => {
  const sam = await creator();
  const erase = (row) => sql(`select public.erase_creator('${row.id}','${STAFF}')`);
  const id = await order(sam, { products: 41500, deliveredDaysAgo: 40 });
  await settle(id);
  const payout = await open(sam);
  await settle(await order(sam));
  await assert.rejects(erase(sam), /still_active/);
  await sql(`update public.creators set status='paused' where id='${sam.id}'`);
  await assert.rejects(erase(sam), /payout_open/);
  await markPaid(payout.id);
  await erase(sam);
  const erased = await one(`select * from public.creators where id='${sam.id}'`);
  assert.deepEqual([erased.status, erased.name, erased.email, erased.paypal_email, erased.instagram, erased.code], ["erased", "Erased creator", null, null, null, sam.code]);
  const kept = await one(`select * from public.creator_payouts where id='${payout.id}'`);
  assert.deepEqual([kept.amount, kept.paypal_reference, kept.paypal_email], [4000, "REF1", null]);
  assert.deepEqual(await balance(sam), { pending: 0, ready: 0, sending: 0, paid: 4000 });
  assert.equal(await settle(await order(sam)), null);

  const applicant = await creator("status='applied', promotion_code_id=null");
  await erase(applicant);
  assert.equal(await one(`select id from public.creators where id='${applicant.id}'`), undefined);
});

test("only old rejected applications are deleted", async () => {
  const age = (days) => `status='rejected', promotion_code_id=null, decided_at=now() - interval '${days} days'`;
  const [old, recent, active] = [await creator(age(190)), await creator(age(170)), await creator("decided_at=now() - interval '400 days'")];
  assert.equal(await sql("select public.delete_old_creator_applications()"), "1");
  const left = (await rows("select id from public.creators")).map((row) => row.id);
  assert.deepEqual([old, recent, active].map((row) => left.includes(row.id)), [false, true, true]);
});
