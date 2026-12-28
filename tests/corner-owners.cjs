const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const {
  CHOICE, DETAILS, ORIGIN, STAFF, TEE, all, buy, cartItem, disputes, fees, form, itemOf, jar, listFromAccount, liveListings, load, mailTo, mails, one, pay, printFile, sell, send, session, sessions, signIn, signInStaff, signOut, sql, stripeEvent, switchShop, toCheckoutItem, runDeferred,
} = require("./support/cornerShop.cjs");

const linkRoute = load("../app/(shop)/d/[code]/route");
const linkApi = load("../app/api/customers-corner/link/route");
const payoutApi = load("../app/api/customers-corner/payout/route");
const paypalApi = load("../app/api/customers-corner/paypal/route");
const creditApi = load("../app/api/customers-corner/credit/route");
const cartCards = load("../app/api/cart/gift-cards/route");
const payoutActions = load("../app/(admin)/admin/customers-corner/payouts/actions");
const customerActions = load("../app/(admin)/admin/customers/actions");
const { ownerAccount } = load("../lib/customersCorner/earnings");
const { sweepOwnerCommission } = load("../lib/customersCorner/ownerPayouts");
const { settleOrderFees } = load("../lib/customersCorner/listingFees");
const { settleOrderRewards } = load("../lib/orders/settleRewards");
const { refundOrder } = load("../lib/orders/adminOperations");
const { buildGoogleShoppingFeed } = load("../lib/seo/googleShoppingFeed");
const terms = load("../lib/customersCorner/terms");
const { OWNER_SHARE_PERCENT } = load("../lib/customersCorner/fees");
const { orderProfit } = load("../lib/orders/profit");

const OWNER = "sam@example.com";
const BUYER = "ann@example.com";
const LISTED_PRICE = 3700;

async function listed(extra = {}) {
  signInStaff();
  await sell([cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE, ...extra })]);
  const listing = (await liveListings()).at(-1);
  mails.length = 0;
  return listing;
}

const bought = (listing, extra = {}) => cartItem({ listing: { slug: listing.slug, path: "/x" }, ...extra });
const openLink = async (code) => {
  const response = await linkRoute.GET(new Request(`${ORIGIN}/d/${code}`), { params: Promise.resolve({ code }) });
  const cookie = response.cookies?.get?.(terms.OWNER_LINK_COOKIE)?.value;
  if (cookie) jar.set(terms.OWNER_LINK_COOKIE, cookie);
  return { to: response.headers.get("location"), cookie };
};
const commissions = () => all("select * from public.customers_corner_commissions order by created_at");
const owner = () => one("select * from public.customers_corner_owners limit 1");
const deliver = async (orderId, days = 31) => {
  await sql(`update public.orders set status='delivered', delivered_at=now() - interval '${days} days 1 minute' where id='${orderId}'`, "postgres");
  await settleOrderRewards(orderId);
};
async function soldTo(listing, email = BUYER, extra = {}, address = "9 Buyer Street") {
  const made = await buy([bought(listing, extra)]);
  assert.equal(made.status, 200, JSON.stringify(made.body));
  await pay(made.open, email, { settle: false, line1: address });
  await runDeferred();
  return made;
}
const choose = async (body) => {
  const response = await send(payoutApi, "POST", "/api/customers-corner/payout", body);
  return { status: response.status, ...(await response.json()) };
};
const confirmFrom = (mail) => {
  const token = /paypal\?t=([A-Za-z0-9_-]{43})/.exec(mail.text)[1];
  return send(paypalApi, "POST", "/api/customers-corner/paypal", { token });
};

test("the rates in the code match the database", async () => {
  const [rate, days] = (await sql("select private.corner_rate() || ',' || private.corner_payable_days()", "postgres")).split(",").map(Number);
  assert.deepEqual([rate, days], [OWNER_SHARE_PERCENT, terms.OWNER_PAYABLE_DAYS]);
});

test("a link opens the design and takes 10% off that owner's designs only", async () => {
  const listing = await listed();
  const other = await (async () => {
    await sell([cartItem({ artworkUrl: await printFile(), cornerListing: { ...CHOICE, first_name: "Kim" } })], "kim@example.com");
    return (await liveListings()).find(({ first_name }) => first_name === "Kim");
  })();
  const { to, cookie } = await openLink(listing.link_code);
  assert.deepEqual([to, cookie], [`${ORIGIN}/customers-corner/toyota/${listing.slug}`, listing.link_code]);

  const cart = await (await linkApi.GET(new Request(`${ORIGIN}/api/customers-corner/link?slug=${listing.slug}&slug=${other.slug}`))).json();
  assert.deepEqual(cart, { link: { name: "Sam", percent: 10, slugs: [listing.slug] } });

  const own = cartItem({ artworkUrl: await printFile() });
  const { open, orderId } = await buy([bought(listing, { quantity: 2 }), bought(other), own]);
  assert.deepEqual(open.params.line_items.map(({ price_data }) => price_data.unit_amount), [3330, LISTED_PRICE, 4000]);
  assert.match(open.params.line_items[0].price_data.product_data.name, /10% off/);
  assert.deepEqual([open.params.allow_promotion_codes, open.params.discounts], [undefined, undefined]);
  const items = await all(`select price, customization from public.order_items where order_id='${orderId}' order by price`);
  assert.deepEqual(items.map(({ price, customization }) => [price, customization.ownerLinkPercent ?? null]), [[3330, 10], [LISTED_PRICE, null], [4000, null]]);
});

test("a broken link, or one of a design taken down, gives nothing", async () => {
  const listing = await listed();
  for (const code of ["nope", "AAAAAAAAAA", "'; drop"]) assert.deepEqual(await openLink(code), { to: `${ORIGIN}/customers-corner`, cookie: undefined });
  await openLink(listing.link_code);
  await sql(`update public.customers_corner_listings set status='taken_down', artwork=null, taken_down_at=now(), taken_down_reason='staff' where id='${listing.id}'`, "postgres");
  assert.equal((await openLink(listing.link_code)).to, `${ORIGIN}/customers-corner`);
  assert.equal((await (await linkApi.GET(new Request(`${ORIGIN}/api/customers-corner/link?slug=${listing.slug}`))).json()).link, null);
  jar.set(terms.OWNER_LINK_COOKIE, "forged-value");
  const { open } = await buy([cartItem({ artworkUrl: await printFile() })]);
  assert.equal(open.params.line_items[0].price_data.unit_amount, 4000);
  assert.equal(open.params.allow_promotion_codes, true);
});

test("the client can't set the link discount itself", async () => {
  const listing = await listed();
  const item = toCheckoutItem(bought(listing));
  const response = await send(load("../app/api/checkout/route"), "POST", "/api/checkout", {
    items: [{ ...item, price: 1, ownerLinkPercent: 90, customization: { ownerLinkPercent: 90 } }], shippingMethod: "standard", shippingCountry: "US",
  });
  const body = await response.json();
  if (response.status === 200) assert.equal(sessions.get(body.url.split("/").pop()).params.line_items[0].price_data.unit_amount, LISTED_PRICE);
  else assert.equal(response.status, 400);
});

test("a gift card uses the same link price", async () => {
  const listing = await listed();
  await openLink(listing.link_code);
  const quote = async () => (await (await send(cartCards, "POST", "/api/cart/gift-cards", { items: [toCheckoutItem(bought(listing))], shippingMethod: "standard", shippingCountry: "US" })).json());
  await sql("update public.gift_card_settings set spending_enabled=true", "postgres");
  const { withWallet } = load("../lib/giftCards/wallet");
  const { NextResponse } = require("./support/nextServerStub.cjs");
  const { encryptGiftCardCode, generateGiftCardCode, hashGiftCardCode } = load("../lib/giftCards/codes");
  const code = generateGiftCardCode();
  const card = await one(`select id from public.issue_gift_card('t:${randomUUID()}','${hashGiftCardCode(code)}','${encryptGiftCardCode(code)}','${code.slice(-4)}','gift_card','admin',1000,null,null,null,null,'x')`);
  const response = withWallet(NextResponse.json({}), { cards: [card.id] });
  jar.set("me_gift_cards", response.cookies.get("me_gift_cards").value);
  const result = await quote();
  assert.equal((result.quote ?? result).subtotal, 3330, JSON.stringify(result));
});

test("a sale earns the owner 10% once, emails them without buyer details, and counts as a cost", async () => {
  const listing = await listed();
  const { orderId, open } = await soldTo(listing);
  await pay(open, BUYER, { line1: "9 Buyer Street" });
  await sweepOwnerCommission();
  const [row, ...more] = await commissions();
  assert.deepEqual([more.length, row.amount, row.rate, row.status, row.test_mode], [0, 370, 10, "ok", true]);
  const sent = mailTo(OWNER, /bought your/);
  assert.equal(sent.length, 1);
  assert.match(sent[0].subject, /\$3\.70/);
  const { order_number: number } = await one(`select order_number from public.orders where id='${orderId}'`);
  const text = `${sent[0].subject} ${sent[0].html} ${sent[0].text}`;
  for (const secret of [BUYER, "Buyer Street", orderId, `#${number}`, "Austin"]) assert.ok(!text.includes(secret), secret);
  const order = await one(`select *, (select json_agg(i) from public.order_items i where i.order_id=o.id) as order_items from public.orders o where id='${orderId}'`);
  assert.equal(orderProfit({ creator_commission: 0, printify_cost: null, payment_fee: null, printify_shipping: null, channel_revenue: null, channel_fees: null, ...order }).commission, 370);
});

test("the owner's own order earns nothing, and one to their address waits for staff", async () => {
  const listing = await listed();
  await soldTo(listing, OWNER);
  assert.deepEqual(await commissions(), []);
  await soldTo(listing, BUYER, {}, "1 Hidden Road");
  const [row] = await commissions();
  assert.equal(row.status, "review");
  assert.deepEqual([mailTo("owner@example.com", /needs your review/).length, mailTo(OWNER, /bought your/).length], [1, 0]);
  await sweepOwnerCommission();
  assert.equal(mailTo("owner@example.com", /needs your review/).length, 1);

  signInStaff();
  assert.equal((await payoutActions.decideSaleAction(null, form({ id: row.id, status: "cancelled", reason: "" }))).ok, false);
  assert.equal((await payoutActions.decideSaleAction(null, form({ id: row.id, status: "ok" }))).ok, true);
  assert.deepEqual([(await commissions())[0].status, mailTo(OWNER, /bought your/).length], ["ok", 1]);
  assert.equal((await payoutActions.decideSaleAction(null, form({ id: row.id, status: "ok" }))).ok, false);
});

test("staff refunds and Stripe disputes change the commission", async () => {
  const listing = await listed();
  const { orderId, open } = await soldTo(listing);
  const refund = await refundOrder({ orderId, amount: 1850, reason: "Asked to", cancelPrintify: false }, STAFF);
  assert.equal(refund.ok, true, refund.error);
  assert.equal((await commissions())[0].amount, 185);

  const dispute = { id: "dp_1", object: "dispute", charge: `ch_${open.id}`, payment_intent: open.payment_intent, status: "needs_response", amount: 100, reason: "fraudulent" };
  disputes.push(dispute);
  await stripeEvent("charge.dispute.created", dispute);
  assert.deepEqual([(await commissions())[0].on_hold, (await commissions())[0].amount], [true, 185]);
  dispute.status = "lost";
  await stripeEvent("charge.dispute.closed", dispute);
  assert.deepEqual([(await commissions())[0].on_hold, (await commissions())[0].amount], [false, 0]);
});

test("choosing PayPal needs a confirmed address, and store credit is added at once", async () => {
  const listing = await listed();
  const { orderId } = await soldTo(listing);
  await deliver(orderId);
  await sweepOwnerCommission();
  await sweepOwnerCommission();
  const [ready] = mailTo(OWNER, /is ready/);
  assert.match(ready.text, /Choose how you want it/);
  assert.equal(mailTo(OWNER, /is ready/).length, 1);

  signOut();
  assert.equal((await choose({ method: "credit" })).status, 401);
  signIn(OWNER);
  session.method = "password";
  assert.equal((await choose({ method: "credit" })).status, 401);
  assert.deepEqual([(await ownerAccount()).proven, (await ownerAccount()).earnings], [false, null]);
  delete session.method;
  assert.equal((await choose({ method: "paypal", paypalEmail: "nope" })).status, 400);
  assert.equal((await choose({ method: "paypal", paypalEmail: "Pay@Example.com" })).result, "confirm");
  assert.deepEqual([(await owner()).payout_method, (await owner()).paypal_email], [null, null]);
  const [mail] = mailTo(OWNER, /Confirm your PayPal/);
  assert.equal((await confirmFrom(mail)).status, 200);
  assert.equal((await confirmFrom(mail)).status, 410);
  assert.deepEqual([(await owner()).payout_method, (await owner()).paypal_email], ["paypal", "pay@example.com"]);
  const account = await ownerAccount();
  assert.equal(account.earnings.paypal, "p•••@example.com");
  assert.ok(!JSON.stringify({ ...account, links: [...account.links], sales: [...account.sales] }).match(/pay@example|ann@|order/i));
  assert.deepEqual([account.earnings.ready, account.sales.get(listing.id).sold, account.links.get(listing.id)], [370, 1, `${ORIGIN}/d/${listing.link_code}`]);

  assert.equal((await choose({ method: "credit" })).result, "saved");
  const { gift_card_id: cardId } = await owner();
  assert.equal((await one(`select balance from public.gift_cards where id='${cardId}'`)).balance, 370);
  assert.equal((await ownerAccount()).earnings.credited, 370);
  await sql("update public.gift_card_settings set spending_enabled=true", "postgres");
  const use = await send(creditApi, "POST", "/api/customers-corner/credit", {});
  assert.deepEqual([use.status, use.cookies.get("me_gift_cards")?.value.length > 0], [200, true]);
  signIn("eve@example.com");
  assert.equal((await send(creditApi, "POST", "/api/customers-corner/credit", {})).status, 404);
  assert.equal((await choose({ method: "credit" })).status, 404);
});

test("emails about money stop after a bounce or a staff block, not after a marketing unsubscribe", async () => {
  const listing = await listed();
  for (const [reason, count] of [["unsubscribed", 1], ["bounced", 1], ["admin", 1]]) {
    await sql(`delete from public.marketing_suppressions; insert into public.marketing_suppressions(email,reason) values('${OWNER}','${reason}')`, "postgres");
    await soldTo(listing);
    assert.equal(mailTo(OWNER, /bought your/).length, count, reason);
  }
  await sql("delete from public.marketing_suppressions", "postgres");
});

test("a PayPal payout is fixed, sent by hand and marked as paid", async () => {
  const listing = await listed();
  const { orderId } = await soldTo(listing, BUYER, { quantity: 7 });
  await deliver(orderId);
  signIn(OWNER);
  await choose({ method: "paypal", paypalEmail: "pay@example.com" });
  await confirmFrom(mailTo(OWNER, /Confirm your PayPal/)[0]);
  assert.equal((await sweepOwnerCommission(new Date("2027-01-04T10:00:00Z"))).payoutList, "sent");
  assert.equal((await sweepOwnerCommission(new Date("2027-01-04T11:00:00Z"))).payoutList, "not_due");
  assert.equal(mailTo("owner@example.com", /Pay 1 design owner this month: \$25\.90/).length, 1);

  const { id } = await owner();
  signOut();
  assert.equal((await payoutActions.openOwnerPayoutAction(null, form({ id }))).ok, false);
  signInStaff();
  assert.equal((await payoutActions.openOwnerPayoutAction(null, form({ id }))).ok, true);
  const [payout] = await all("select * from public.customers_corner_payouts");
  assert.deepEqual([payout.amount, payout.status, payout.paypal_email], [2590, "open", "pay@example.com"]);
  const { customer_id: customerId } = await owner();
  const blocked = await customerActions.anonymiseCustomerAction(null, form({ id: customerId, confirmEmail: OWNER }));
  assert.match(blocked.error, /open Customer's Corner payout/);
  assert.equal((await payoutActions.markOwnerPayoutPaidAction(null, form({ id: payout.id, reference: "ABC" }))).ok, true);
  assert.equal((await payoutActions.markOwnerPayoutPaidAction(null, form({ id: payout.id, reference: "ABC" }))).ok, false);
  assert.equal(mailTo(OWNER, /We sent you \$25\.90/).length, 1);
});

test("the feed has only live, ticked designs, and only while the shop is on", async () => {
  const listing = await listed();
  const feed = async () => (await buildGoogleShoppingFeed()).match(/<item>.*?<\/item>/g)?.filter((item) => item.includes("customers-corner")) ?? [];
  await switchShop(true);
  assert.deepEqual(await feed(), []);
  await sql(`update public.customers_corner_listings set google_shopping=true where id='${listing.id}'`, "postgres");
  const items = await feed();
  assert.equal(items.length, 2);
  assert.match(items[0], /<g:price>37\.00 USD<\/g:price>/);
  assert.match(items[0], /<g:color>Black<\/g:color>/);
  assert.match(items[0], new RegExp(`<g:image_link>${ORIGIN}/customers-corner/images/${listing.slug}/t-shirt_black_front\\.jpg<`));
  assert.match(items[0], /<g:shipping>/);
  const ids = items.map((item) => /<g:id>(.*?)</.exec(item)[1]);
  assert.equal(new Set(ids).size, 2);
  assert.ok(ids.every((id) => id.length <= 50) && /<g:item_group_id>(.*?)</.exec(items[0])[1].length <= 50);
  assert.ok(!/storage|prints\//.test(items.join("")));
  await switchShop(false);
  assert.deepEqual(await feed(), []);
});

test("anonymising while a listing payment is open closes it, and a late payment is flagged for a refund", async () => {
  const { orderId } = await sell([cartItem({ artworkUrl: await printFile() })]);
  const { customer_id: customerId } = await one(`select customer_id from public.orders where id='${orderId}'`);
  signIn(OWNER, { staff: true });
  const { open } = await listFromAccount({ itemId: (await itemOf(orderId)).id, types: ["poster"], details: DETAILS });
  signInStaff();
  assert.equal((await customerActions.anonymiseCustomerAction(null, form({ id: customerId, confirmEmail: OWNER }))).ok, true);
  assert.deepEqual([open.status, (await fees()).length], ["expired", 0]);
  await pay(open);
  assert.equal(mailTo("owner@example.com", /unknown listing fee/).length, 1);
});

test("anonymising with an unpaid order flags the listing fee once the order is paid", async () => {
  const { open, orderId } = await buy([cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE })]);
  await sql(`delete from public.customers_corner_fees`, "postgres");
  await pay(open);
  await settleOrderFees(orderId);
  const [fee, ...more] = await fees();
  assert.deepEqual([more.length, fee.status, fee.refund_due, fee.amount], [0, "not_listed", false, 500]);
  assert.equal(mailTo("owner@example.com", /Refund a listing fee of \$5\.00/).length, 1);
});

test("anonymising an owner removes their link, payment details and unpaid commission", async () => {
  const listing = await listed();
  await soldTo(listing);
  const { customer_id: customerId } = await owner();
  signInStaff();
  assert.equal((await customerActions.anonymiseCustomerAction(null, form({ id: customerId, confirmEmail: OWNER }))).ok, true);
  assert.equal((await openLink(listing.link_code)).to, `${ORIGIN}/customers-corner`);
  const [row] = await commissions();
  assert.deepEqual([row.status, row.amount, (await owner()).erased_at !== null], ["cancelled", 0, true]);
});
