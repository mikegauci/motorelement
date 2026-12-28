const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { createDatabase } = require("./support/postgres.cjs");
const { SHOP_SCHEMA, STORAGE_SCHEMA } = require("./support/shopSchema.cjs");

const db = createDatabase("corner_commission");
const { sql } = db;
const STAFF = "staff@example.com";
const ADDRESS = { line1: "1 Main St.", postalCode: "ABC 123", country: "MT" };
let made = 0;

const rows = async (query, role) => JSON.parse(await sql(`select coalesce(json_agg(r), '[]') from (${query}) r`, role));
const one = async (query) => (await rows(query))[0];
const json = (value) => `'${JSON.stringify(value).replace(/'/g, "''")}'::jsonb`;

async function customer(email = `owner${(made += 1)}@example.com`) {
  const id = randomUUID();
  await sql(`insert into public.customers(id,email) values('${id}','${email}')`, "postgres");
  return { id, email };
}

async function order({ items, email = "buyer@example.com", customerId = null, shipping = 750, discount = 0, days = null, session = "cs_live_x", paid = true, creator = null, address = null }) {
  const id = randomUUID();
  const lines = items.map((item) => ({ id: randomUUID(), quantity: 1, fee: 0, listing: null, ...item }));
  const products = lines.reduce((sum, line) => sum + line.price * line.quantity + line.fee, 0);
  await sql(`insert into public.orders(id,total,amount_shipping,amount_discount,customer_email,customer_id,creator_id,stripe_session_id,stripe_payment_id,status,paid_at,delivered_at,shipping_address)
    values('${id}',${products + shipping},${shipping},${discount},${email ? `'${email}'` : "null"},${customerId ? `'${customerId}'` : "null"},${creator ? `'${creator}'` : "null"},
      '${session}_${id}','pi_${id}','${paid ? (days === null ? "paid" : "delivered") : "pending"}',${paid ? "now()" : "null"},
      ${days === null ? "null" : `now() - interval '${days} days 1 minute'`},${address ? json(address) : "null"});
    insert into public.order_items(id,order_id,quantity,price,addons_total,customization) values ${lines
      .map((line) => `('${line.id}','${id}',${line.quantity},${line.price},${line.fee},${json(line.listing ? { listing: { id: line.listing } } : {})})`)
      .join(",")};`, "postgres");
  return { id, items: lines.map((line) => line.id) };
}

async function design(owner, options = {}) {
  const own = await order({ items: [{ price: 3000 }], email: owner?.email ?? null, customerId: owner?.id ?? null, ...options });
  const id = randomUUID();
  await sql(`insert into public.customers_corner_listings(id,slug,order_item_id,customer_id,brand,model,first_name,product_types,main_side,two_sided,landscape,artwork,listed_by,owner_agreed_at)
    values('${id}','toyota-supra-${id.slice(0, 8)}','${own.items[0]}',${owner ? `'${owner.id}'` : "null"},'toyota','Supra','Sam','{apparel}','front',false,false,'{}','owner',now())`);
  return id;
}

async function creator() {
  const id = randomUUID();
  made += 1;
  await sql(`insert into public.creators(id,name,email,country,instagram,paypal_email,code,test_mode)
    values('${id}','Cam','cam${made}@example.com','MT','cam${made}','cam${made}@example.com','CAM${1000 + made}',false);
    update public.creators set status='approved', promotion_code_id='promo_${id}' where id='${id}';`);
  return id;
}

async function owned() {
  const owner = await customer();
  return { owner, listing: await design(owner) };
}

const settle = (id) => sql(`select public.settle_corner_commission('${id}')`);
const settleCreator = async (id) => JSON.parse((await sql(`select public.settle_creator_commission('${id}',10,30)`)) || "null");
const commission = (item) => one(`select * from public.customers_corner_commissions where order_item_id='${item}'`);
const creatorCommission = (id) => one(`select * from public.creator_commissions where order_id='${id}'`);
const refund = (id, amount, status = "delivered") => sql(`update public.orders set amount_refunded=${amount}, status='${status}' where id='${id}'`, "postgres");
const ownerRow = (owner, testMode = false) => one(`select * from public.customers_corner_owners where customer_id='${owner.id}' and test_mode=${testMode}`);
const cost = async (id) => Number(await sql(`select corner_commission from public.orders where id='${id}'`));
const due = async (testMode = false) => (await rows(`select * from public.corner_orders_to_settle(${testMode}) as id`)).map((row) => row.id);
const toCredit = async () => (await rows("select * from public.corner_credits_to_settle(false) as id")).map((row) => row.id);
const choose = (owner, method, paypal = null, testMode = false) =>
  sql(`select public.set_corner_payout_method('${owner.id}',${testMode},'${method}'${paypal ? `,'${paypal}','hash-${owner.id}',now() + interval '7 days'` : ""})`);
const confirm = (owner) => sql(`select public.confirm_corner_paypal('hash-${owner.id}')`);
const open = async (owner) => one(`select * from public.open_corner_payout('${(await ownerRow(owner)).id}',2500,'${STAFF}')`);
const markPaid = (id) => sql(`select public.mark_corner_payout_paid('${id}',' REF1 ','${STAFF}')`);
const decide = (id, status, reason = null) => sql(`select public.decide_corner_commission('${id}','${status}',${reason ? `'${reason}'` : "null"},'${STAFF}')`);
const dispute = (id, status, name = "dp_1") => sql(`select public.record_order_dispute('pi_${id}','${name}','${status}')`);

async function balance(owner, testMode = false) {
  const row = await ownerRow(owner, testMode);
  const { pending, ready, sending, paid, credited } = await one(`select * from public.corner_balances(${testMode},'${row.id}')`);
  return { pending, ready, sending, paid, credited };
}

async function credit(owner, testMode = false) {
  const { id } = await ownerRow(owner, testMode);
  const code = randomUUID();
  return JSON.parse(await sql(`select public.settle_corner_credit('${id}','${code}','${code}','WXYZ')`));
}

async function card(owner, testMode = false) {
  const { gift_card_id: id } = await ownerRow(owner, testMode);
  return id && one(`select * from public.gift_cards where id='${id}'`);
}

async function sale(listing, options = {}) {
  const sold = await order({ items: [{ price: 10000, listing }], days: 31, ...options });
  await settle(sold.id);
  return sold;
}

test.before(async () => {
  await db.setup(SHOP_SCHEMA + STORAGE_SCHEMA);
  for (const file of ["20261225100526_gift_card_balances", "20261225104923_gift_card_purchases", "20261225174708_gift_card_spending", "20261225190403_gift_card_send_time", "20261225215714_refer_a_friend", "20261226081050_creator_applications", "20261226120000_creator_commissions", "20261227190000_customers_corner_listings", "20261228120000_customers_corner_fees", "20261228170000_customers_corner_commission"]) {
    db.migrate(`${file}.sql`);
  }
});
test.after(() => db.drop());

test("the owner earns 10% of what was paid for their item, once, however often it is settled", async () => {
  const { owner, listing } = await owned();
  const sold = await order({ items: [{ price: 3000, quantity: 2, listing }, { price: 4000, fee: 500 }], discount: 1050 });
  await Promise.all(Array.from({ length: 5 }, () => settle(sold.id)));
  const row = await commission(sold.items[0]);
  assert.deepEqual([row.rate, row.quantity, row.earned, row.amount, row.status, row.payable_at], [10, 2, 540, 540, "ok", null]);
  assert.equal(await commission(sold.items[1]), undefined);
  assert.equal(await cost(sold.id), 540);
  assert.deepEqual(await balance(owner), { pending: 540, ready: 0, sending: 0, paid: 0, credited: 0 });
});

test("each listed item has its own commission, for its own owner", async () => {
  const [a, b] = [await owned(), await owned()];
  const sold = await order({ items: [{ price: 3000, listing: a.listing }, { price: 5000, listing: b.listing }, { price: 2000, listing: a.listing }] });
  await settle(sold.id);
  assert.equal((await balance(a.owner)).pending, 500);
  assert.equal((await balance(b.owner)).pending, 500);
  assert.equal(await cost(sold.id), 1000);
  const { id } = await ownerRow(a.owner);
  assert.deepEqual(await rows(`select listing_id, sold, pending, ready, earned from public.corner_design_sales(false,'${id}')`),
    [{ listing_id: a.listing, sold: 2, pending: 500, ready: 0, earned: 500 }]);
});

test("own purchases, unpaid orders and orders without an email earn nothing", async () => {
  const owner = await customer("sam.drives@gmail.com");
  const listing = await design(owner);
  const nobody = await design(null);
  const items = [{ price: 5000, listing }];
  const ids = [
    await order({ items, email: "S.amdrives+gift@googlemail.com" }),
    await order({ items, customerId: owner.id }),
    await order({ items, email: null }),
    await order({ items, paid: false }),
    await order({ items: [{ price: 5000, listing: nobody }] }),
    await order({ items: [{ price: 5000 }] }),
  ];
  for (const { id, items: [item] } of ids) {
    await settle(id);
    assert.equal(await commission(item), undefined);
  }
  const waiting = await due();
  assert.ok(ids.every(({ id }) => !waiting.includes(id)));
});

test("test sales earn test money only, and a live sale never earns on a test design", async () => {
  const { owner, listing } = await owned();
  const sold = await sale(listing, { session: "cs_test_x" });
  assert.equal((await commission(sold.items[0])).test_mode, true);
  assert.equal(await ownerRow(owner), undefined);
  await choose(owner, "credit", null, true);
  assert.deepEqual(await credit(owner, true), { added: 1000, taken: 0 });
  assert.equal(await sql(`select public.is_test_gift_card('${(await card(owner, true)).id}')`), "t");

  const tester = await customer();
  const testListing = await design(tester, { session: "cs_test_x" });
  const live = await sale(testListing);
  assert.equal(await commission(live.items[0]), undefined);
});

test("an order to an address the owner used waits for staff", async () => {
  const owner = await customer();
  const listing = await design(owner, { address: ADDRESS });
  const same = { ...ADDRESS, line1: "1 main st" };
  const [approved, rejected] = [await sale(listing, { address: same }), await sale(listing, { address: same })];
  await choose(owner, "credit");
  assert.equal((await commission(approved.items[0])).status, "review");
  assert.deepEqual(await balance(owner), { pending: 2000, ready: 0, sending: 0, paid: 0, credited: 0 });
  assert.deepEqual(await credit(owner), { added: 0, taken: 0 });

  assert.equal(await decide((await commission(approved.items[0])).id, "ok"), approved.id);
  assert.equal(await decide((await commission(rejected.items[0])).id, "cancelled", "Same person"), rejected.id);
  assert.equal(await decide((await commission(rejected.items[0])).id, "cancelled", "Same person"), "");
  assert.deepEqual(await balance(owner), { pending: 0, ready: 1000, sending: 0, paid: 0, credited: 0 });
  assert.equal(await cost(rejected.id), 0);
});

test("part refunds are shared by price, and full refunds cancel", async () => {
  const { owner, listing } = await owned();
  const sold = await order({ items: [{ price: 6000, listing }, { price: 4000 }], days: 31 });
  await settle(sold.id);
  await refund(sold.id, 5000);
  assert.ok((await due()).includes(sold.id));
  await settle(sold.id);
  assert.equal((await commission(sold.items[0])).amount, 300);
  await refund(sold.id, 10750, "refunded");
  await settle(sold.id);
  assert.deepEqual([(await commission(sold.items[0])).amount, await cost(sold.id), (await balance(owner)).ready], [0, 0, 0]);
  assert.ok(!(await due()).includes(sold.id));

  const early = await order({ items: [{ price: 6000, listing }] });
  await refund(early.id, 6750, "refunded");
  await settle(early.id);
  assert.equal((await commission(early.items[0])).amount, 0);
});

test("money is ready 30 days after delivery and follows a corrected date", async () => {
  const { owner, listing } = await owned();
  const sold = await order({ items: [{ price: 10000, listing }] });
  await settle(sold.id);
  for (const [days, pending, ready] of [[29, 1000, 0], [30, 0, 1000], [2, 1000, 0]]) {
    await sql(`update public.orders set status='delivered', delivered_at=now() - interval '${days} days 1 minute' where id='${sold.id}'`, "postgres");
    assert.ok((await due()).includes(sold.id));
    await settle(sold.id);
    assert.deepEqual(await balance(owner), { pending, ready, sending: 0, paid: 0, credited: 0 }, `${days} days`);
  }
});

test("a dispute holds the money, a win releases it and a loss cancels it, in any order", async () => {
  const { owner, listing } = await owned();
  const [won, lost] = [await sale(listing), await sale(listing)];
  assert.equal(await dispute(won.id, "open"), won.id);
  await dispute(lost.id, "open");
  assert.ok((await due()).includes(won.id));
  await settle(won.id);
  await settle(lost.id);
  assert.deepEqual([(await balance(owner)).pending, (await balance(owner)).ready], [2000, 0]);
  await dispute(won.id, "won");
  await dispute(lost.id, "lost");
  assert.equal(await dispute(won.id, "open"), "");
  await settle(won.id);
  await settle(lost.id);
  assert.deepEqual([(await balance(owner)).pending, (await balance(owner)).ready], [0, 1000]);
  assert.equal(await dispute(randomUUID(), "open"), "");
});

test("money waits until the owner chooses, and PayPal needs confirming and $25", async () => {
  const { owner, listing } = await owned();
  await sale(listing);
  assert.deepEqual(await credit(owner), { added: 0, taken: 0 });
  await assert.rejects(open(owner), /not_paypal/);
  assert.equal(await choose(owner, "paypal", " Sam@PayPal.example "), "confirm");
  assert.equal((await ownerRow(owner)).payout_method, null);
  assert.notEqual(await confirm(owner), "");
  assert.equal(await confirm(owner), "");
  assert.deepEqual([(await ownerRow(owner)).payout_method, (await ownerRow(owner)).paypal_email], ["paypal", "sam@paypal.example"]);
  await assert.rejects(open(owner), /below_minimum/);
  const second = await sale(listing, { items: [{ price: 15000, listing }] });

  const opened = await Promise.all([open(owner), open(owner), open(owner)]);
  assert.equal(new Set(opened.map(({ id }) => id)).size, 1);
  assert.deepEqual([opened[0].amount, opened[0].paypal_email], [2500, "sam@paypal.example"]);
  assert.equal((await balance(owner)).sending, 2500);
  assert.equal(await sql(`select public.cancel_corner_payout('${opened[0].id}')`), "t");
  assert.equal((await balance(owner)).ready, 2500);

  const { id } = await open(owner);
  assert.deepEqual((await Promise.all([markPaid(id), markPaid(id)])).filter(Boolean), [id]);
  assert.equal(await sql(`select public.cancel_corner_payout('${id}')`), "f");
  await refund(second.id, 15750, "refunded");
  await settle(second.id);
  assert.deepEqual(await balance(owner), { pending: 0, ready: -1500, sending: 0, paid: 2500, credited: 0 });
  assert.equal(await cost(second.id), 1500);
  await sale(listing, { items: [{ price: 40000, listing }] });
  assert.equal((await open(owner)).amount, 2500);
});

test("an expired PayPal link does nothing, and switching to credit drops it", async () => {
  const owner = await customer();
  await choose(owner, "paypal", "a@example.com");
  await sql(`update public.customers_corner_owners set new_paypal_expires_at=now() where customer_id='${owner.id}'`, "postgres");
  assert.equal(await confirm(owner), "");
  await choose(owner, "paypal", "a@example.com");
  assert.equal(await choose(owner, "credit"), "saved");
  assert.equal(await confirm(owner), "");
  assert.equal((await ownerRow(owner)).payout_method, "credit");
});

test("ready sales go to one store credit code that never expires", async () => {
  const { owner, listing } = await owned();
  await sale(listing);
  await choose(owner, "credit");
  const results = await Promise.all([credit(owner), credit(owner), credit(owner)]);
  assert.equal(results.reduce((sum, { added }) => sum + added, 0), 1000);
  const first = await card(owner);
  assert.deepEqual([first.balance, first.source, first.kind, first.expires_at, first.customer_id], [1000, "corner", "store_credit", null, owner.id]);
  await sale(listing);
  assert.ok((await toCredit()).includes((await ownerRow(owner)).id));
  await credit(owner);
  const second = await card(owner);
  assert.deepEqual([second.id, second.balance], [first.id, 2000]);
  assert.deepEqual(await balance(owner), { pending: 0, ready: 0, sending: 0, paid: 0, credited: 2000 });
  assert.ok(!(await toCredit()).includes((await ownerRow(owner)).id));
});

test("a refund takes back unspent credit, and what was spent comes off later earnings", async () => {
  const { owner, listing } = await owned();
  const [a, b] = [await sale(listing), await sale(listing)];
  await choose(owner, "credit");
  await credit(owner);
  const { id } = await card(owner);
  await sql(`select public.adjust_gift_card('spend-${id}','${id}',-1700,null,'Spent')`);
  await refund(a.id, 10750, "refunded");
  await settle(a.id);
  assert.deepEqual(await credit(owner), { added: 0, taken: 300 });
  assert.deepEqual(await credit(owner), { added: 0, taken: 0 });
  assert.equal((await card(owner)).balance, 0);
  assert.equal((await balance(owner)).ready, -700);
  await sale(listing);
  assert.deepEqual(await credit(owner), { added: 300, taken: 0 });
  assert.deepEqual([(await card(owner)).balance, (await balance(owner)).ready], [300, 0]);
  assert.equal((await commission(b.items[0])).paid_out, 1000);
  assert.equal((await commission(a.items[0])).paid_out, 0);
});

test("credit held by an open checkout is not taken back", async () => {
  const { owner, listing } = await owned();
  const sold = await sale(listing);
  await choose(owner, "credit");
  await credit(owner);
  const { id } = await card(owner);
  const hold = await one(`select * from public.hold_gift_card('hold-${id}','${id}',800)`);
  await refund(sold.id, 10750, "refunded");
  await settle(sold.id);
  assert.deepEqual(await credit(owner), { added: 0, taken: 200 });
  await sql(`select public.release_gift_card_hold('${hold.id}')`);
  assert.deepEqual(await credit(owner), { added: 0, taken: 800 });
});

test("credit is taken back even after switching to PayPal, but money paid by PayPal is not", async () => {
  const { owner, listing } = await owned();
  const byCredit = await sale(listing);
  await choose(owner, "credit");
  await credit(owner);
  await choose(owner, "paypal", "sam@example.com");
  await confirm(owner);
  const byPaypal = await sale(listing, { items: [{ price: 30000, listing }] });
  await markPaid((await open(owner)).id);
  await refund(byPaypal.id, 30750, "refunded");
  await settle(byPaypal.id);
  assert.deepEqual(await credit(owner), { added: 0, taken: 0 });
  await refund(byCredit.id, 10750, "refunded");
  await settle(byCredit.id);
  assert.deepEqual(await credit(owner), { added: 0, taken: 1000 });
  assert.equal((await balance(owner)).ready, -3000);
});

test("one item never pays an owner and a creator, whichever is settled first", async () => {
  for (const first of [settle, settleCreator]) {
    const { listing } = await owned();
    const cam = await creator();
    const sold = await order({ items: [{ price: 6000, listing }, { price: 3500, fee: 500 }], discount: 1000, creator: cam, days: 31 });
    await first(sold.id);
    await settleCreator(sold.id);
    await settle(sold.id);
    assert.equal((await commission(sold.items[0])).amount, 540);
    assert.deepEqual([(await creatorCommission(sold.id)).earned, (await creatorCommission(sold.id)).amount], [360, 360]);
    await refund(sold.id, 4500);
    await settleCreator(sold.id);
    assert.equal((await commission(sold.items[0])).amount, 270);
    assert.equal((await creatorCommission(sold.id)).amount, 180);
    assert.ok(!(await rows("select * from public.creator_orders_to_settle(false,10) as id")).some(({ id }) => id === sold.id));
  }
});

test("a creator earns nothing on an order of only listed designs, until staff cancel the owner's part", async () => {
  const { owner, listing } = await owned();
  const cam = await creator();
  const sold = await order({ items: [{ price: 6000, listing }], creator: cam });
  assert.equal(await settleCreator(sold.id), null);
  assert.ok(!(await rows("select * from public.creator_orders_to_settle(false,10) as id")).some(({ id }) => id === sold.id));
  const { id } = await commission(sold.items[0]);
  await decide(id, "cancelled", "Broke the rules");
  assert.deepEqual(await settleCreator(sold.id), { created: true });
  assert.equal((await creatorCommission(sold.id)).amount, 600);
  await decide(id, "ok");
  await settleCreator(sold.id);
  assert.deepEqual([(await creatorCommission(sold.id)).amount, (await balance(owner)).pending], [0, 600]);

  const own = await order({ items: [{ price: 6000, listing }], email: owner.email, creator: cam });
  await settleCreator(own.id);
  assert.equal((await creatorCommission(own.id)).amount, 600);
});

test("commission stays after a take-down", async () => {
  const { owner, listing } = await owned();
  const sold = await order({ items: [{ price: 10000, listing }] });
  await sql(`update public.customers_corner_listings set status='taken_down', artwork=null, taken_down_at=now(), taken_down_reason='staff' where id='${listing}'`);
  await settle(sold.id);
  assert.equal((await balance(owner)).pending, 1000);
});

test("anonymising drops unpaid commission and PayPal details, keeps payout records and needs open payouts finished", async () => {
  const { owner, listing } = await owned();
  const anonymise = () => sql(`update public.customers set anonymised_at=now(), email='gone+${owner.id}@invalid' where id='${owner.id}'`, "postgres");
  const paid = await sale(listing, { items: [{ price: 30000, listing }] });
  await choose(owner, "paypal", "sam@example.com");
  await confirm(owner);
  const { id } = await open(owner);
  const waiting = await order({ items: [{ price: 10000, listing }] });
  await settle(waiting.id);
  await assert.rejects(anonymise(), /corner_payout_open/);
  await markPaid(id);
  await anonymise();
  const row = await ownerRow(owner);
  assert.deepEqual([row.payout_method, row.paypal_email, row.erased_at !== null], [null, null, true]);
  const payout = await one(`select * from public.customers_corner_payouts where id='${id}'`);
  assert.deepEqual([payout.amount, payout.paypal_email, payout.paypal_reference], [3000, null, "REF1"]);
  assert.deepEqual([(await commission(waiting.items[0])).amount, (await commission(paid.items[0])).amount], [0, 3000]);
  assert.equal(await decide((await commission(waiting.items[0])).id, "ok"), "");
  await assert.rejects(choose(owner, "credit"), /owner_not_found/);
  const later = await order({ items: [{ price: 10000, listing }] });
  await settle(later.id);
  assert.equal(await commission(later.items[0]), undefined);
});

test("anonymising flags paid listing fees whose design never went live", async () => {
  const fee = async (owner, item, status, paidWith, extra = {}) => {
    const id = randomUUID();
    await sql(`insert into public.customers_corner_fees(id,order_item_id,customer_id,paid_with,product_types,amount,amount_refunded,brand,model,first_name,status,paid_at,test_mode)
      values('${id}','${item}','${owner.id}','${paidWith}','{apparel}',500,${extra.refunded ?? 0},'toyota','Supra','Sam','${status}',${status === "pending" ? "null" : "now()"},false)`);
    return id;
  };
  const owner = await customer();
  const make = (options) => order({ items: [{ price: 3000 }], customerId: owner.id, email: owner.email, ...options });
  const [a, b, c, d, e, f] = [await make(), await make(), await make(), await make(), await make(), await make({ paid: false })];
  const ids = {
    paid: await fee(owner, a.items[0], "paid", "account"),
    review: await fee(owner, b.items[0], "review", "order"),
    refunded: await fee(owner, c.items[0], "review", "account", { refunded: 500 }),
    live: await fee(owner, d.items[0], "live", "order"),
    openPage: await fee(owner, e.items[0], "pending", "account"),
    unpaidOrder: await fee(owner, f.items[0], "pending", "order"),
  };
  await sql(`update public.customers set anonymised_at=now() where id='${owner.id}'`, "postgres");
  const left = Object.fromEntries((await rows("select id, status, refund_due, first_name from public.customers_corner_fees")).map((row) => [row.id, row]));
  assert.deepEqual([left[ids.paid].status, left[ids.paid].refund_due, left[ids.paid].first_name], ["not_listed", true, null]);
  assert.deepEqual([left[ids.review].status, left[ids.review].refund_due], ["not_listed", true]);
  assert.equal(left[ids.refunded].refund_due, false);
  assert.deepEqual([left[ids.live].status, left[ids.live].refund_due], ["live", false]);
  assert.equal(left[ids.openPage], undefined);
  assert.equal(left[ids.unpaidOrder], undefined);
});

test("only the service role can read the money tables, and nobody can write them directly", async () => {
  const { owner, listing } = await owned();
  await sale(listing);
  for (const table of ["customers_corner_owners", "customers_corner_commissions", "customers_corner_payouts", "customers_corner_payout_items"]) {
    for (const role of ["anon", "authenticated"]) await assert.rejects(sql(`select * from public.${table}`, role), /permission denied/);
    await sql(`select * from public.${table}`);
    await assert.rejects(sql(`delete from public.${table}`), /permission denied/);
  }
  await assert.rejects(sql("update public.customers_corner_commissions set amount=0"), /permission denied/);
  await assert.rejects(sql(`update public.customers_corner_owners set paypal_email='x@example.com' where customer_id='${owner.id}'`), /permission denied/);
  await assert.rejects(sql("select link_code from public.customers_corner_listings", "anon"), /permission denied/);
  for (const role of ["anon", "authenticated"]) {
    await assert.rejects(sql(`select public.settle_corner_commission('${randomUUID()}')`, role), /permission denied/);
    await assert.rejects(sql("select * from public.corner_balances(false)", role), /permission denied/);
  }
});
