const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const load = require("jiti")(__filename, {
  alias: {
    "@/lib/shop/productSlugs": path.resolve(__dirname, "../lib/shop/productSlugs.ts"),
    "@": path.resolve(__dirname, ".."),
  },
});
process.env.SITE_URL = "https://shop.example";
process.env.ARTWORK_SIGNING_KEY = "test-only-signing-key-not-for-production";
const { orderProfit } = load("../lib/orders/profit");
const { etsyFinances } = load("../lib/etsy/finances");
const { parseEcbRates, usdRate } = load("../lib/orders/exchangeRates");
const { mergeSources } = load("../lib/analytics/visitors");
const { renderNewOrderAlert } = load("../lib/email/sendNewOrderAlert");
const { renderWeeklySummary } = load("../lib/email/sendWeeklySummary");
const { renderContactReply } = load("../lib/contact/sendContactReply");
const { lastWeek } = load("../lib/admin/weeklySummary");
const { canEditOrder, editableVariants } = load("../lib/orders/edits");

const item = (product_id, line_total, unit_cost, quantity = 1) => ({
  product_id, line_total, unit_cost, quantity, price: line_total / quantity,
});
const order = (changes) => ({
  channel: "web", status: "paid", total: 5000, amount_discount: 500, amount_refunded: 0,
  printify_order_id: "p1", payment_fee: 160, printify_cost: 1800, printify_shipping: 475,
  channel_revenue: null, channel_fees: null, creator_commission: 0, corner_commission: 0,
  order_items: [item("a", 3000, 1200), item("b", 1000, 600)], ...changes,
});

test("web profit uses actual costs and splits them by product", () => {
  const result = orderProfit(order({}));
  assert.equal(result.revenue, 4500);
  assert.equal(result.profit, 4500 - 160 - 1800 - 475);
  assert.equal(result.complete, true);
  assert.ok(Math.abs(result.products.reduce((sum, row) => sum + row.profit, 0) - result.profit) <= 2);
});
test("missing costs fall back to product cost and are flagged", () => {
  const result = orderProfit(order({ payment_fee: null, printify_cost: null, printify_shipping: null }));
  assert.equal(result.productCost, 1800);
  assert.equal(result.complete, false);
});
test("creator and design owner commission come off the order's profit and its products", () => {
  const plain = orderProfit(order({}));
  const paid = orderProfit(order({ creator_commission: 300, corner_commission: 200 }));
  assert.equal(plain.profit - paid.profit, 500);
  const total = (result) => result.products.reduce((sum, product) => sum + product.profit, 0);
  assert.ok(Math.abs(total(plain) - total(paid) - 500) < 0.01);
});

test("a cancelled, refunded order loses only the payment fee", () => {
  const result = orderProfit(order({ status: "cancelled", amount_refunded: 4500 }));
  assert.equal(result.profit, -160);
});
test("a cancelled Etsy order is not counted again when it is re-entered", () => {
  const result = orderProfit(order({ channel: "etsy", status: "cancelled", channel_revenue: 5766, channel_fees: 658 }));
  assert.deepEqual([result.revenue, result.fees, result.profit, result.complete], [0, 0, 0, true]);
});
test("an Etsy order counts no profit until its sale price is known", () => {
  const result = orderProfit(order({ channel: "etsy", channel_revenue: null }));
  assert.deepEqual([result.profit, result.known, result.complete], [0, false, false]);
  assert.ok(result.products.every((row) => row.profit === 0));
});
test("etsy revenue excludes sales tax and counts every fee once", () => {
  const money = (amount) => ({ amount, divisor: 100 });
  const sold = 1796923153;
  const entry = (entry_id, ledger_type, amount, reference_id, created_timestamp = sold) => ({
    entry_id, ledger_type, amount, reference_id, created_timestamp,
  });
  const ledger = [
    entry(1, "transaction", -208, "77"),
    entry(2, "sales_tax", -192, "55"),
    entry(3, "PAYMENT_PROCESSING_FEE", -166, "99"),
    entry(4, "renew_sold_auto", -19, "88"),
    entry(4, "renew_sold_auto", -19, "88"),
    entry(5, "renew_sold_auto", -19, "88", sold + 90000),
    entry(6, "transaction", -333, "78"),
  ];
  const result = etsyFinances("55", { create_timestamp: sold, transactions: [{ transaction_id: 77, listing_id: 88 }] },
    [{ amount_fees: money(166), amount_net: money(3034), shop_currency: "EUR" }], ledger);
  assert.equal(result.currency, "EUR");
  assert.equal(result.revenue.toFixed(2), "32.00");
  assert.equal(result.fees.toFixed(2), "3.93");
});
test("exchange rates use the last published day", () => {
  const rates = parseEcbRates(
    `<Cube><Cube time="2026-12-21"><Cube currency="USD" rate="1.20"/><Cube currency="GBP" rate="0.80"/></Cube>` +
    `<Cube time="2026-12-18"><Cube currency="USD" rate="1.10"/></Cube></Cube>`
  );
  assert.equal(usdRate("EUR", "2026-12-20", rates), 1.1);
  assert.equal(usdRate("EUR", "2026-12-23", rates), 1.2);
  assert.equal(usdRate("GBP", "2026-12-21", rates).toFixed(2), "1.50");
  assert.throws(() => usdRate("XXX", "2026-12-21", rates));
});
test("sources merge www, own-site and Stripe visits", () => {
  const row = (label, visitors, revenue = 0) => ({ label, visitors, designs: 0, carts: 0, orders: 0, revenue });
  const rows = mergeSources([row("www.instagram.com", 2), row("instagram.com", 3), row("$direct", 9),
    row("checkout.stripe.com", 1), row("shop.example", 1, 4500)], "shop.example");
  assert.deepEqual(rows.map((r) => [r.label, r.visitors, r.revenue]),
    [["Direct", 9, 0], ["instagram.com", 5, 0], ["Unknown", 2, 4500]]);
});
test("last week runs Monday to Sunday", () => {
  for (const now of ["2026-12-21T07:00:00Z", "2026-12-27T23:00:00Z"]) {
    const range = lastWeek(new Date(now));
    assert.equal(range.from, "2026-12-14T00:00:00.000Z");
    assert.equal(range.to, "2026-12-20T23:59:59.999Z");
  }
});
test("orders lock once Printify has them", () => {
  const old = new Date(Date.now() - 3600000).toISOString();
  const base = { status: "paid", paidAt: old, printifyOrderId: "", combinedShipping: false };
  assert.equal(canEditOrder(base), true);
  assert.equal(canEditOrder({ ...base, paidAt: new Date().toISOString() }), false);
  assert.equal(canEditOrder({ ...base, printifyOrderId: "p1" }), false);
  assert.equal(canEditOrder({ ...base, status: "shipped" }), false);
  assert.equal(canEditOrder({ ...base, status: "awaiting_artwork" }), true);
});
test("dearer and unavailable options are not offered", () => {
  const variant = (printifyVariantId, price, changes = {}) => ({
    printifyVariantId, price, color: "Black", enabled: true, available: true, printifyRemoved: false, ...changes,
  });
  const variants = [variant(1, 2500), variant(2, 2500, { color: "White" }), variant(3, 2900), variant(4, 2500, { available: false })];
  const line = { printifyVariantId: 1, price: 2000, color: "Black", customization: {} };
  assert.deepEqual(editableVariants(line, variants).map((v) => v.printifyVariantId), [1, 2]);
  assert.deepEqual(editableVariants({ ...line, customization: { lineKind: "brand" } }, variants).map((v) => v.printifyVariantId), [1]);
});
test("emails escape customer text and link to the order", () => {
  const alert = renderNewOrderAlert({
    id: "abc", orderNumber: 1007, status: "paid", printifyOrderId: "p1", printifyStatus: null, total: 4500, amountDiscount: 0,
    shippingMethod: "standard", customerEmail: "b@example.com", shippingAddress: { name: "<b>Sam</b>", country: "US" },
    items: [{ productId: "a", size: "M", color: "Black", quantity: 1, illustrationMode: "ai", customization: {} }],
  }, new Map([["a", "T-shirt"]]));
  assert.match(alert.html, /https:\/\/shop\.example\/admin\/orders\/abc/);
  assert.doesNotMatch(alert.html, /<b>Sam/);
  assert.match(alert.text, /approve it in Printify/);
  const reply = renderContactReply({ subject: "Size", message: "<script>x</script>" }, "Hello <i>you</i>");
  assert.equal(reply.subject, "Re: Size");
  assert.doesNotMatch(reply.html, /<script>x|<i>you/);
});
test("weekly summary shows both weeks and survives missing visitors", () => {
  const week = (visitors, orders, revenue, profit) => ({ visitors, orders, revenue, profit });
  const { subject, text } = renderWeeklySummary({
    from: "2026-12-14", to: "2026-12-20", current: week(null, 1, 4500, -250), previous: week(80, 2, 9000, 3000),
    sources: [], ordersToCheck: 1, newMessages: 0, ordersMissingCosts: 1,
  });
  assert.equal(subject, "Your week: $45.00 in sales, 1 order");
  assert.match(text, /Visitors: Not available/);
  assert.match(text, /Profit: −\$2\.50 \(week before: \$30\.00\)/);
});

test("payout review uses the signed amount saved at opening, even after a later refund", () => {
  const { payoutContribution } = load("../lib/creators/commissionState");
  const refund = { amount: 0, paid_out: 4000, payable_at: null };
  const earned = { amount: 7000, paid_out: 0, payable_at: "2020-01-01" };
  assert.equal(payoutContribution(refund) + payoutContribution(earned), 3000);
  assert.equal(payoutContribution({ ...refund, paid_out: 0 }, -4000), -4000);
  assert.equal(payoutContribution({ ...earned, amount: 5500, paid_out: 7000 }, 7000), 7000);
  assert.equal(payoutContribution({ ...earned, payable_at: null }), 0);
});

test("read all pages, limit eligible emails only and refuse partial reports", async () => {
  const { allRows } = load("../lib/supabase/pages");
  const rows = Array.from({ length: 1025 }, (_, i) => i);
  const read = async (from, to) => ({ data: rows.slice(from, to + 1), error: null });
  assert.deepEqual(await allRows("metrics", read), rows);
  assert.deepEqual(await allRows("retry", read, { accept: n => n >= 1000, limit: 20 }), rows.slice(1000, 1020));
  await assert.rejects(allRows("metrics", (a, b) => a ? Promise.resolve({ error: { message: "offline" }, data: null }) : read(a, b)), /offline/);
});

test("weekly reports count every order and generation job across the database row limit", async () => {
  const { getDashboardMetrics } = load("../lib/supabase/queries/metrics");
  const orders = Array.from({ length: 1021 }, (_, id) => ({
    id, channel: "web", status: "paid", total: 500, amount_discount: 0, amount_refunded: 0,
    created_at: "2026-12-20T12:00:00Z", paid_at: "2026-12-20T12:00:00Z", order_items: [],
    creator_commission: 0, corner_commission: 0, payment_fee: 25,
  }));
  const jobs = Array.from({ length: 1003 }, () => ({ kind: "car", status: "completed", est_cost_usd: 0.1 }));
  const client = {
    from(table) {
      const rows = table === "orders" ? orders : jobs;
      return {
        select() { return this; }, order() { return this; }, eq() { return this; },
        gte() { return this; }, lte() { return this; },
        limit: async () => ({ data: [], count: 0 }),
        range: async (start, end) => ({ data: rows.slice(start, end + 1), error: null }),
      };
    },
  };
  const { data } = await getDashboardMetrics(lastWeek(new Date("2026-12-21")), client);
  assert.equal(data.paidOrders, orders.length);
  assert.equal(data.generation.jobs, jobs.length);
  assert.equal(data.profit, 475 * orders.length - 10 * jobs.length);
});
