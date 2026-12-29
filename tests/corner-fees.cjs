const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const {
  CHOICE, DETAILS, STAFF, all, buy, cartItem, designerItem, fees, faults, form, itemOf, listFromAccount, listingRoute, liveListings, load, mailTo, one, pay, printFile, rested, sell, send, session, intents, signIn, signInStaff, signOut, sql, stripeEvent, switchShop, takeDown, toCheckoutItem, runDeferred,
} = require("./support/cornerShop.cjs");

const actions = load("../app/(admin)/admin/customers-corner/listings/actions");
const { cartListingFeeCents, cartListingFees, listingFeeCents, splitListingFee } = load("../lib/customersCorner/fees");
const { listingProblems } = load("../lib/customersCorner/details");
const { settleFee, settleOrderFees, sweepListingFees, feeTotals } = load("../lib/customersCorner/listingFees");
const { ownerDesigns } = load("../lib/customersCorner/ownerDesigns");
const { unsafeListingText } = load("../lib/customersCorner/unsafeText");
const { priceCheckoutItems } = load("../lib/checkout/pricing");
const printify = load("../lib/printify/submitOrder");
const { refundOrder, cancelOrder } = load("../lib/orders/adminOperations");
const { getOrderById } = load("../lib/supabase/queries/orders");
const { toCustomerOrderViews } = load("../lib/orders/customerOrderView");
const { renderOrderEmailPreview } = load("../lib/email/sendOrderEmail");

test("fees add up per design and never pass $8", () => {
  assert.deepEqual([["apparel"], ["poster"], ["canvas"], ["poster", "canvas"], ["apparel", "poster"], ["apparel", "poster", "canvas"]].map((types) => listingFeeCents(types)), [500, 250, 250, 500, 750, 800]);
  assert.equal(listingFeeCents(["poster", "canvas"], 500), 300);
  assert.equal(listingFeeCents(["canvas"], 800), 0);
  const design = { generatedCarImageId: "a", cornerListing: CHOICE };
  const items = [
    cartItem({ ...design, quantity: 5 }),
    cartItem({ ...design, size: "L", cornerListing: { ...CHOICE, product_types: ["poster"] } }),
    cartItem({ ...design, lineKind: "bundle" }),
    cartItem({ generatedCarImageId: "b", cornerListing: { ...CHOICE, product_types: ["canvas"] } }),
  ];
  assert.equal(cartListingFees(items).size, 2);
  assert.equal(cartListingFeeCents(items), 1000);
  assert.deepEqual(splitListingFee({ lineTotal: 4800, customization: { listingFee: { types: ["poster", "apparel"], amount: 750 } } }), {
    lineTotal: 4050,
    listingFee: { label: "Customer's Corner listing · T-shirt and hoodie, Poster", amount: 750 },
  });
  assert.equal(listingProblems(CHOICE), null);
  assert.deepEqual(Object.keys(listingProblems({ ...CHOICE, brand: "", year: "94", agreed: false })).sort(), ["agreed", "brand", "year"]);
});

test("unsafe text is held, and real car names aren't", () => {
  for (const change of [{ model: "Fuck Supra" }, { first_name: "Sh1t" }, { model: "call 07911 123456" }, { model: "www.spam.com" }]) {
    assert.ok(unsafeListingText({ model: "Supra", first_name: "Sam", instagram: null, ...change }), JSON.stringify(change));
  }
  for (const model of ["Supra MK4", "911 GT3 RS 4.0", "Wankel RX-7", "R32 GT-R", "240Z", "E30 M3 Sport Evolution"]) {
    assert.equal(unsafeListingText({ model, first_name: "Sam", instagram: "sams.supra" }), null, model);
  }
});

test("a fee paid with the order lists the design once, however often Stripe calls", async () => {
  const { orderId, open } = await sell([cartItem({ artworkUrl: await printFile(), quantity: 2, cornerListing: { ...CHOICE, product_types: ["apparel", "poster", "canvas"], price: 1 } })]);
  const line = open.params.line_items.find(({ price_data }) => /Customer's Corner listing/.test(price_data.product_data.name));
  assert.deepEqual([line.price_data.unit_amount, line.quantity], [800, 1]);
  const item = await itemOf(orderId);
  assert.deepEqual([item.line_total, item.addons_total, item.customization.listingFee], [8800, 800, { types: ["apparel", "poster", "canvas"], amount: 800 }]);
  const [fee] = await fees();
  assert.deepEqual([fee.status, fee.amount, fee.paid_with, fee.test_mode, fee.first_name, fee.instagram], ["live", 800, "order", true, "Sam", "sams.supra"]);
  const [listing] = await liveListings();
  assert.deepEqual([listing.order_item_id, listing.listed_by, listing.brand, listing.year, listing.first_name], [item.id, "owner", "toyota", 1994, "Sam"]);

  await pay(open);
  await rested();
  await settleOrderFees(orderId);
  await sweepListingFees();
  assert.equal((await liveListings()).length, 1);
  assert.equal(mailTo("sam@example.com", /live|Customer's Corner/i).length, 1);
  assert.equal(mailTo("owner@example.com", /New design/).length, 1);

  const { data: order } = await getOrderById(orderId);
  const { payload } = await printify.submitOrder(order);
  assert.equal(payload.lineItems.length, 1);
  assert.ok(!/listing|corner/i.test(JSON.stringify(payload)));
  const [view] = await toCustomerOrderViews([order]);
  assert.deepEqual([view.items[0].lineTotal, view.items[0].listingFee.amount], [8000, 800]);
});

test("the fee and details are checked on the server", async () => {
  const artworkUrl = await printFile();
  const price = (cornerListing) => priceCheckoutItems([toCheckoutItem(cartItem({ artworkUrl, cornerListing }))]);
  await assert.rejects(price({ ...CHOICE, agreed: false }), /photo is yours/);
  await assert.rejects(price({ ...CHOICE, model: " " }), /Enter the model/);
  await assert.rejects(price({ ...CHOICE, brand: "spaceship" }), /Choose a brand/);
  await assert.rejects(price({ ...CHOICE, product_types: ["mug"] }));
  const [bundle] = await priceCheckoutItems([toCheckoutItem(cartItem({ artworkUrl })), { ...toCheckoutItem(cartItem({ artworkUrl, size: "L", lineKind: "bundle", bundleSourceRef: artworkUrl })), cornerListing: CHOICE }]).then((lines) => lines.slice(1));
  assert.deepEqual([bundle.cornerListing, bundle.order.addonsTotal], [undefined, 0]);
});

test("while the shop is off, only staff can pay to list a design", async () => {
  const item = cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE });
  const available = async () => (await (await listingRoute.GET()).json()).available;
  assert.equal(await available(), true);
  signOut();
  assert.equal(await available(), false);
  const refused = await buy([item]);
  assert.deepEqual([refused.status, /isn't taking new designs/.test(refused.body.error)], [400, true]);
  signIn("sam@example.com");
  assert.equal((await listFromAccount({ itemId: randomUUID(), types: ["poster"], details: DETAILS })).status, 403);
  await switchShop(true);
  signOut();
  assert.equal(await available(), true);
  assert.equal((await buy([item])).status, 200);
  assert.equal((await listFromAccount({ itemId: randomUUID(), types: ["poster"], details: DETAILS })).status, 401);
  process.env.VERCEL_ENV = "preview";
  assert.equal(await available(), false);
});

test("a design that can't be published never stops the order, and is tried again", async () => {
  faults.storage = true;
  const { orderId } = await sell([cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE })]);
  assert.equal((await one(`select status from public.orders where id='${orderId}'`)).status, "paid");
  assert.deepEqual([(await fees())[0].status, (await liveListings()).length], ["paid", 0]);
  faults.storage = false;
  await sweepListingFees();
  assert.equal((await fees())[0].status, "paid", "a fee rests after a try");
  await rested();
  await sweepListingFees();
  assert.deepEqual([(await fees())[0].status, (await liveListings()).length], ["live", 1]);

  faults.storage = true;
  await sell([cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE })], "ann@example.com");
  for (let tries = 0; tries < 4; tries += 1) {
    await rested();
    await sweepListingFees();
  }
  assert.deepEqual([(await fees())[1].status, mailTo("owner@example.com", /needs a look/).length], ["review", 1]);
});

test("a designer order goes live only once the artwork is approved", async () => {
  const { orderId } = await sell([designerItem({ cornerListing: CHOICE })]);
  assert.equal((await one(`select status from public.orders where id='${orderId}'`)).status, "awaiting_artwork");
  await rested();
  await sweepListingFees();
  assert.deepEqual([(await fees())[0].status, (await liveListings()).length], ["paid", 0]);
  const [design] = await ownerDesigns("sam@example.com");
  assert.deepEqual([design.state, design.openTypes], ["waiting", []]);
  await sql(`update public.order_items set front_artwork_url='${await printFile()}', artwork_approved_at=now() where order_id='${orderId}'; update public.orders set status='in_production' where id='${orderId}'`, "postgres");
  await rested();
  await settleOrderFees(orderId);
  assert.deepEqual([(await fees())[0].status, (await liveListings()).length], ["live", 1]);
});

test("unsafe details wait for staff, who can correct them or turn them down", async () => {
  const unsafe = { ...CHOICE, model: "Fuck Supra" };
  await sell([cartItem({ artworkUrl: await printFile(), cornerListing: unsafe })]);
  let [fee] = await fees();
  assert.deepEqual([fee.status, (await liveListings()).length, mailTo("owner@example.com", /needs a look/).length], ["review", 0, 1]);
  await rested();
  await sweepListingFees();
  assert.equal((await fees())[0].status, "review");
  signOut();
  assert.equal((await actions.approveFeeAction(null, form({ ...DETAILS, id: fee.id }))).ok, false);
  assert.equal((await actions.rejectFeeAction({ id: fee.id })).ok, false);
  signInStaff();
  await assert.rejects(actions.approveFeeAction(null, form({ ...DETAILS, id: fee.id })), (error) => /NEXT_REDIRECT/.test(`${error.digest ?? error.message}`));
  [fee] = await fees();
  assert.deepEqual([fee.status, (await liveListings())[0].model], ["live", "Supra MK4"]);

  await sell([cartItem({ artworkUrl: await printFile(), cornerListing: unsafe })], "ann@example.com");
  const second = (await fees())[1];
  assert.equal((await actions.rejectFeeAction({ id: second.id })).ok, true);
  assert.equal((await actions.rejectFeeAction({ id: second.id })).ok, false);
  assert.deepEqual([(await fees())[1].status, mailTo("owner@example.com", /Refund a listing fee of \$5\.00/).length], ["not_listed", 1]);
});

test("only one staff decision wins, and failed publication returns to review", async () => {
  const { approveFee, rejectFee } = load("../lib/customersCorner/listingFees");
  const { listingDetailsSchema } = load("../lib/customersCorner/details");
  const details = listingDetailsSchema.omit({ product_types: true }).parse(DETAILS);
  await sell([cartItem({ artworkUrl: await printFile(), cornerListing: { ...CHOICE, model: "Fuck Supra" } })]);
  const [{ id }] = await fees();
  faults.storage = true;
  await assert.rejects(approveFee(id, details));
  assert.equal((await fees())[0].status, "review");
  faults.storage = false;
  const results = await Promise.allSettled([approveFee(id, details), rejectFee(id)]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const approved = results[0].status === "fulfilled";
  assert.equal((await fees())[0].status, approved ? "live" : "not_listed");
  assert.equal((await liveListings()).length, approved ? 1 : 0);
});

test("a full fee refund while preparing previews blocks publication", async (t) => {
  const { approveFee } = load("../lib/customersCorner/listingFees");
  const { listingDetailsSchema } = load("../lib/customersCorner/details");
  const artwork = load("../lib/customersCorner/artwork");
  const prepare = artwork.createListingArtwork;
  const details = listingDetailsSchema.omit({ product_types: true }).parse(DETAILS);
  await sell([cartItem({ artworkUrl: await printFile(), cornerListing: { ...CHOICE, model: "Fuck Supra" } })]);
  const [{ id }] = await fees();
  t.mock.method(artwork, "createListingArtwork", async (...args) => {
    const preview = await prepare(...args);
    await sql(`update public.customers_corner_fees set amount_refunded=amount, status='not_listed' where id='${id}'`);
    return preview;
  });
  await assert.rejects(approveFee(id, details), /changed/);
  assert.equal((await fees())[0].status, "not_listed");
  assert.equal((await liveListings()).length, 0);
});

test("a test payment never puts a design in the open shop", async () => {
  await switchShop(true);
  signOut();
  await sell([cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE })]);
  const [fee] = await fees();
  assert.deepEqual([fee.status, /test card/.test(fee.reason), (await liveListings()).length], ["review", true, 0]);
  signInStaff();
  assert.equal((await actions.approveFeeAction(null, form({ ...DETAILS, id: fee.id }))).ok, false);
  assert.deepEqual(await feeTotals(), []);
});

test("refunding or cancelling the order first stops the listing, without a second refund", async () => {
  const made = await sell([designerItem({ cornerListing: CHOICE })]);
  const cancelled = await cancelOrder({ orderId: made.orderId, reason: "Asked to" }, STAFF);
  assert.equal(cancelled.ok, true, cancelled.error);
  await rested();
  await runDeferred();
  assert.deepEqual([(await fees())[0].status, mailTo("owner@example.com", /Refund a listing fee/).length], ["not_listed", 0]);

  const live = await sell([cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE })], "ann@example.com");
  assert.equal((await liveListings()).length, 1);
  const refund = (amount) => refundOrder({ orderId: live.orderId, amount, reason: "Asked to", cancelPrintify: false }, STAFF);
  assert.equal((await refund(1000)).ok, true);
  assert.equal((await liveListings()).length, 1);
  const rest = await refund(live.open.amount_total - 1000);
  assert.equal(rest.ok, true, rest.error);
  assert.equal((await liveListings()).length, 0);
});

test("an owner lists a past order from the account, and adds products up to $8", async () => {
  const { orderId } = await sell([cartItem({ artworkUrl: await printFile() })]);
  const item = await itemOf(orderId);
  signIn("sam@example.com");
  await switchShop(true);
  const [design] = await ownerDesigns("sam@example.com");
  assert.deepEqual([design.state, design.openTypes, design.suggested.first_name], ["none", ["apparel", "poster", "canvas"], "Sam"]);
  assert.equal((await listFromAccount({ itemId: item.id, types: ["apparel"] })).status, 400);
  assert.equal((await listFromAccount({ itemId: item.id, types: ["apparel"], details: DETAILS, agreed: false })).status, 400);
  await switchShop(false);
  signIn("sam@example.com", { staff: true });

  const first = await listFromAccount({ itemId: item.id, types: ["apparel"], details: DETAILS });
  assert.deepEqual([first.status, first.open.amount_total, first.open.params.customer_email], [200, 500, "sam@example.com"]);
  const again = await listFromAccount({ itemId: item.id, types: ["apparel"], details: DETAILS });
  assert.deepEqual([first.open.status, (await fees()).length], ["expired", 1]);
  await pay(again.open);
  await pay(again.open);
  assert.deepEqual([(await fees())[0].status, (await liveListings())[0].product_types], ["live", ["apparel"]]);
  assert.equal((await one(`select total from public.orders where id='${orderId}'`)).total, 4599);

  assert.equal((await listFromAccount({ itemId: item.id, types: ["apparel"] })).status, 400);
  const more = await listFromAccount({ itemId: item.id, types: ["poster", "canvas"] });
  assert.equal(more.open.amount_total, 300);
  await pay(more.open);
  const [listing] = await liveListings();
  assert.deepEqual([listing.product_types, (await liveListings()).length], [["apparel", "poster", "canvas"], 1]);
  assert.deepEqual((await ownerDesigns("sam@example.com"))[0].openTypes, []);
});

test("nobody can list, see or take down someone else's design", async () => {
  const { orderId } = await sell([cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE })]);
  const plain = await sell([cartItem({ artworkUrl: await printFile() })]);
  const [listing] = await liveListings();
  signIn("eve@example.com", { staff: true });
  assert.deepEqual(await ownerDesigns("eve@example.com"), []);
  const stolen = await listFromAccount({ itemId: (await itemOf(plain.orderId)).id, types: ["poster"], details: DETAILS, email: "sam@example.com" });
  assert.equal(stolen.status, 400);
  assert.equal((await takeDown(listing.id)).status, 404);
  assert.equal((await send(listingRoute, "DELETE", "/api/customers-corner/listing", { listingId: listing.id }, { origin: "https://evil.example" })).status, 403);
  signOut();
  assert.equal((await takeDown(listing.id)).status, 401);
  signIn("sam@example.com");
  assert.equal((await takeDown(listing.id)).status, 200);
  assert.deepEqual(await liveListings(), []);
  assert.equal((await takeDown(listing.id)).status, 404);
  assert.equal((await ownerDesigns("sam@example.com")).find(({ itemId }) => itemId === listing.order_item_id).state, "taken_down");
  assert.equal((await one(`select status from public.orders where id='${orderId}'`)).status, "paid");
});

test("someone who bought a listed design can't list it", async () => {
  await sell([cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE })]);
  const [{ slug }] = await liveListings();
  const bought = cartItem({ size: "M", listing: { slug, path: "/x" }, cornerListing: CHOICE });
  assert.equal(cartListingFeeCents([bought]), 0);
  const { orderId } = await sell([bought], "buyer@example.com");
  assert.equal((await fees()).length, 1);
  assert.deepEqual(await ownerDesigns("buyer@example.com"), []);
  signIn("buyer@example.com", { staff: true });
  assert.equal((await listFromAccount({ itemId: (await itemOf(orderId)).id, types: ["poster"], details: DETAILS })).status, 400);
});

test("an account fee refunded in Stripe before the design is live stops it", async () => {
  const { orderId } = await sell([cartItem({ artworkUrl: await printFile() })]);
  signIn("sam@example.com", { staff: true });
  const { open } = await listFromAccount({ itemId: (await itemOf(orderId)).id, types: ["poster"], details: { ...DETAILS, model: "Fuck Supra" } });
  await pay(open);
  assert.equal((await fees())[0].status, "review");
  const { latest_charge: charge } = intents.get(open.payment_intent);
  await stripeEvent("charge.refunded", { ...charge, object: "charge", amount_refunded: 250, refunded: true });
  assert.deepEqual([(await fees())[0].status, (await fees())[0].amount_refunded, (await liveListings()).length], ["not_listed", 250, 0]);
});

test("unpaid fees are cleared, and an expired account checkout leaves nothing", async () => {
  const waiting = await buy([cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE })]);
  assert.equal(waiting.status, 200);
  await sweepListingFees();
  assert.equal((await fees()).length, 1);
  await sql("update public.customers_corner_fees set created_at=now() - interval '46 days'", "postgres");
  await sweepListingFees();
  assert.equal((await fees()).length, 0);

  const { orderId } = await sell([cartItem({ artworkUrl: await printFile() })]);
  signIn("sam@example.com", { staff: true });
  const { open } = await listFromAccount({ itemId: (await itemOf(orderId)).id, types: ["poster"], details: DETAILS });
  await stripeEvent("checkout.session.expired", { ...open, params: undefined, object: "checkout.session" });
  assert.equal((await fees()).length, 0);
});

test("two runs at once publish a design once", async () => {
  const { open, orderId } = await buy([cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE })]);
  await pay(open, "sam@example.com", { settle: false });
  const [fee] = await fees();
  await Promise.all([settleFee(fee.id), settleFee(fee.id), settleOrderFees(orderId)]);
  await runDeferred();
  assert.deepEqual([(await fees())[0].status, (await liveListings()).length], ["live", 1]);
  assert.equal(mailTo("owner@example.com", /New design/).length, 1);
});

test("anonymising the owner clears what they typed", async () => {
  await sell([designerItem({ cornerListing: CHOICE })]);
  await sql("update public.customers set anonymised_at=now()", "postgres");
  const [fee] = await fees();
  assert.deepEqual([fee.status, fee.first_name, fee.instagram, fee.model, fee.customer_id], ["not_listed", null, null, null, null]);
});

test("the order email shows the fee on its own line", async () => {
  const { orderId } = await sell([cartItem({ artworkUrl: await printFile(), cornerListing: CHOICE })]);
  const [mail] = mailTo("sam@example.com", /order/i);
  assert.match(mail.text, /Tee .*\$40\.00\n {2}Customer's Corner listing · T-shirt and hoodie: \$5\.00/);
  assert.ok(mailTo("owner@example.com", /order/i).some(({ text }) => /Customer's Corner listing · T-shirt and hoodie \$5\.00/.test(text)));
  assert.ok(await renderOrderEmailPreview((await getOrderById(orderId)).data, "order_confirmation"));
});

test("only the service role can touch fees", async () => {
  await sell([designerItem({ cornerListing: CHOICE })]);
  for (const role of ["anon", "authenticated"]) {
    await assert.rejects(sql("select id from public.customers_corner_fees", role), /42501/);
    await assert.rejects(sql("select public.publish_corner_fee(gen_random_uuid(), 1, '{}')", role), /42501/);
    await assert.rejects(sql("select public.due_corner_fees()", role), /42501/);
    await assert.rejects(sql("select * from public.corner_fee_totals()", role), /42501/);
  }
});
