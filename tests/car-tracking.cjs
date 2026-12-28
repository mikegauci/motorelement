const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { createDatabase } = require("./support/postgres.cjs");
const { startRestServer } = require("./support/postgrest.cjs");
require("./support/nextServerStub.cjs");
const { jar } = require("./support/nextStubs.cjs");
const { SHOP_SCHEMA, STORAGE_SCHEMA } = require("./support/shopSchema.cjs");

const DATABASE_URL = "https://db.example";
Object.assign(process.env, {
  GIFT_CARD_SECRET: "test-only-gift-card-secret-not-for-production",
  STRIPE_SECRET_KEY: "sk_test_fixture",
  STRIPE_WEBHOOK_SECRET: "whsec_fixture",
  MARKETING_UNSUBSCRIBE_SECRET: "test-only-unsubscribe-secret-not-for-production",
  RESEND_API_KEY: "re_fixture",
  SITE_URL: "https://shop.example",
  NEXT_PUBLIC_SUPABASE_URL: DATABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture",
  SUPABASE_SERVICE_ROLE_KEY: "fixture",
  PRINTIFY_API_KEY: "fixture",
  PRINTIFY_SHOP_ID: "1",
  PRINTIFY_DRY_RUN: "true",
  NEXT_PUBLIC_POSTHOG_KEY: "phc_fixture",
  NEXT_PUBLIC_POSTHOG_HOST: "https://us.i.posthog.com",
  POSTHOG_PERSONAL_API_KEY: "phx_fixture",
  POSTHOG_PROJECT_ID: "1",
});
for (const name of ["SUPABASE_SECRET_KEY", "VERCEL_ENV", "ADMIN_ALERT_EMAIL", "DESIGNER_EMAIL", "POSTHOG_API_HOST"]) delete process.env[name];

const captured = [];
let captureFails = false;
require.cache[require.resolve("posthog-node")] = {
  id: "posthog-node",
  loaded: true,
  exports: {
    PostHog: class {
      async captureImmediate(event) {
        if (captureFails) throw new Error("PostHog is down");
        captured.push(event);
      }
      async captureExceptionImmediate() {}
    },
  },
};

const stubs = path.resolve(__dirname, "support/nextStubs.cjs");
const load = require("jiti")(__filename, {
  alias: {
    "next/server": path.resolve(__dirname, "support/nextServerStub.cjs"),
    "next/headers": stubs,
    "next/cache": stubs,
    "@/lib/auth/admin": path.resolve(__dirname, "support/authStub.cjs"),
    "@/lib/shop/productSlugs": path.resolve(__dirname, "../lib/shop/productSlugs.ts"),
    "@": path.resolve(__dirname, ".."),
  },
});
const { getStripe } = load("../lib/stripe/client");
const { DEFAULT_OFFER_SETTINGS } = load("../lib/offers/settings");
const { promotedCars, carForCheckout } = load("../lib/cars/promoted");
const { isCarSlug } = load("../lib/cars/path");
const { getCarResults } = load("../lib/analytics/visitors");
const checkout = load("../app/api/checkout/route");
const stripeWebhook = load("../app/api/webhooks/stripe/route");

const db = createDatabase("car_tracking");
const { sql } = db;
const nativeFetch = globalThis.fetch;
const TEE = randomUUID();
const PHOTO = `${DATABASE_URL}/storage/v1/object/public/car-images/photo.png`;
const VISITOR = "visitor-0001";
const SLUGS = ["toyota-supra", "ford-mustang", "honda-nsx", "toyota-mr2", "toyota-land-cruiser"];
const sessions = new Map();
let rest;
let carsFail = null;
let carReads = 0;
let queries = [];
let ip = 0;

const publish = (count) =>
  sql(`update public.car_pages set published_at = case when sort_order <= ${count} then now() end`);

async function startCheckout(extra = {}) {
  const response = await checkout.POST(
    new Request("https://shop.example/api/checkout", {
      method: "POST",
      headers: { origin: "https://shop.example", "content-type": "application/json", "x-forwarded-for": `10.9.0.${(ip += 1)}` },
      body: JSON.stringify({
        items: [{ productId: TEE, size: "M", color: "Black", quantity: 1, illustrationMode: "designer", designer: { artworkSide: "front", customerPhotoUrl: PHOTO } }],
        shippingMethod: "standard",
        shippingCountry: "US",
        analyticsId: VISITOR,
        ...extra,
      }),
    })
  );
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  return { orderId: body.orderId, open: sessions.get(body.url.split("/").pop()) };
}

async function pay(open, eventId = `evt_${randomUUID()}`) {
  Object.assign(open, {
    status: "complete",
    payment_status: "paid",
    payment_intent: open.payment_intent ?? `pi_${randomUUID()}`,
    customer_details: { email: "buyer@example.com", name: "Alex Buyer" },
  });
  const payload = JSON.stringify({ id: eventId, object: "event", type: "checkout.session.completed", data: { object: { id: open.id, object: "checkout.session" } } });
  const signature = getStripe().webhooks.generateTestHeaderString({ payload, secret: "whsec_fixture" });
  return stripeWebhook.POST(
    new Request("https://shop.example/api/webhooks/stripe", { method: "POST", headers: { "stripe-signature": signature }, body: payload })
  );
}

const status = (orderId) => sql(`select status from public.orders where id='${orderId}'`);
const paidEvents = () => captured.filter(({ event }) => event === "order_paid");

test.before(async () => {
  await db.setup(`${SHOP_SCHEMA}${STORAGE_SCHEMA}
    insert into public.products(id,slug,name,type) values('${TEE}','tee','Tee','t-shirt');
    insert into public.product_variants(product_id,size,color,price) values('${TEE}','M','Black',4000);`);
  for (const file of ["20261225100526_gift_card_balances", "20261225104923_gift_card_purchases", "20261225174708_gift_card_spending", "20261225190403_gift_card_send_time", "20261225215714_refer_a_friend", "20261226081050_creator_applications", "20261226101010_creator_clicks", "20261226120000_creator_commissions", "20261227190000_customers_corner_listings", "20261228120000_customers_corner_fees", "20261228170000_customers_corner_commission", "20261226131237_car_pages"]) db.migrate(`${file}.sql`);
  await sql(`insert into public.offer_settings values(1,'${JSON.stringify(DEFAULT_OFFER_SETTINGS).replaceAll("'", "''")}')`, "postgres");
  const image = { src: "/images/gallery/builds/supra-after.jpg", alt: "A car", width: 800, height: 600 };
  const images = JSON.stringify({ before: image, after: image, products: {} });
  for (const [index, slug] of SLUGS.entries()) {
    await sql(`insert into public.car_pages(slug,name,short_name,intro,seo_title,seo_description,gift_copy,generations,images,sort_order)
      values('${slug}','${slug}','${slug}','Intro','Title','Description','Gift','[{"name":"One","tip":"Tip"}]','${images}',${index + 1})`);
  }
  rest = await startRestServer(sql);
  globalThis.fetch = async (target, init) => {
    const url = String(target instanceof Request ? target.url : target);
    if (url.includes("/rest/v1/car_pages")) {
      carReads += 1;
      if (carsFail === "hang") return new Promise(() => {});
      if (carsFail) return Response.json({ message: "Database unavailable" }, { status: 500 });
    }
    if (url.startsWith(DATABASE_URL)) return nativeFetch(url.replace(DATABASE_URL, rest.url), init);
    if (url.startsWith("https://us.posthog.com/")) {
      const { query } = JSON.parse(init.body);
      queries.push(query);
      return Response.json(
        query.query.includes("min(timestamp)")
          ? { columns: ["since", "views"], results: [["2026-12-27 09:00:00", 12]] }
          : { columns: ["car", "visitors", "clicks", "carts", "checkouts", "orders", "revenue"], results: [["toyota-supra", 9, 5, 3, 2, 1, 45.99]] }
      );
    }
    assert.ok(url.startsWith("https://api.resend.com/"), `Unexpected request: ${url}`);
    return Response.json({ id: randomUUID() });
  };
  const stripe = getStripe();
  stripe.checkout.sessions.create = async (params) => {
    const id = `cs_test_${randomUUID()}`;
    const open = {
      id, params, url: `https://checkout.stripe.com/c/${id}`, status: "open", metadata: params.metadata, payment_status: "unpaid", currency: "usd", livemode: false,
      amount_total: params.line_items.reduce((sum, line) => sum + line.price_data.unit_amount * line.quantity, 0) + params.shipping_options[0].shipping_rate_data.fixed_amount.amount,
      total_details: { amount_discount: 0 },
      discounts: [],
    };
    sessions.set(id, open);
    return open;
  };
  stripe.checkout.sessions.retrieve = async (id) => structuredClone({ ...sessions.get(id), params: undefined });
  stripe.paymentIntents.retrieve = async () => ({ status: "succeeded" });
});

test.beforeEach(async () => {
  jar.clear();
  captured.length = 0;
  captureFails = false;
  carsFail = null;
  carReads = 0;
  queries = [];
  await publish(5);
});

test.after(() => {
  globalThis.fetch = nativeFetch;
  rest?.close();
  db.drop();
});

test("links need five published cars, and go away when one is unpublished", async () => {
  await publish(0);
  assert.deepEqual(await promotedCars(), []);
  await publish(4);
  assert.deepEqual(await promotedCars(), []);
  await publish(5);
  assert.deepEqual((await promotedCars()).map(({ slug }) => slug), SLUGS);
  assert.equal((await promotedCars())[0].after.alt, "A car");
  await publish(4);
  assert.deepEqual(await promotedCars(), []);
});

test("links are hidden, without an error, when the cars can't be read", async () => {
  carsFail = "error";
  assert.deepEqual(await promotedCars(), []);
});

test("only a published car's address is accepted at checkout", async () => {
  for (const value of [undefined, null, 5, {}, ["toyota-supra"], "", "a", "preview", "Toyota-Supra", "toyota--supra", "a".repeat(81), "sam@example.com", "x' or 1=1"]) {
    assert.equal(isCarSlug(value), false, String(value));
    assert.equal(await carForCheckout(value), null, String(value));
  }
  assert.equal(carReads, 0);
  assert.equal(await carForCheckout("made-up-car"), null);
  assert.equal(await carForCheckout("toyota-supra"), "toyota-supra");
  await publish(4);
  assert.equal(await carForCheckout("toyota-land-cruiser"), null);
  assert.equal(await carForCheckout("toyota-supra"), "toyota-supra");
});

test("a paid order is reported once with its car, and the car changes nothing else", async () => {
  const plain = await startCheckout();
  const { orderId, open } = await startCheckout({ car: "honda-nsx" });
  assert.equal(open.metadata.car, "honda-nsx");
  assert.equal(plain.open.metadata.car, undefined);
  const comparable = ({ params }) => ({ ...params, client_reference_id: null, metadata: null, payment_intent_data: null });
  assert.deepEqual(
    { ...comparable(open), expires_at: null },
    { ...comparable(plain.open), expires_at: null }
  );

  assert.equal((await pay(open)).status, 200);
  assert.equal((await pay(open)).status, 200);
  assert.equal(paidEvents().length, 1);
  const [{ distinctId, properties }] = paidEvents();
  assert.equal(distinctId, VISITOR);
  assert.deepEqual(Object.keys(properties).sort(), ["$process_person_profile", "car", "currency", "order_id", "test_mode", "value"]);
  assert.deepEqual([properties.car, properties.order_id, properties.test_mode], ["honda-nsx", orderId, true]);
  assert.equal(JSON.stringify(properties).includes("buyer@example.com"), false);

  await pay(plain.open);
  assert.equal("car" in paidEvents()[1].properties, false);
});

test("a changed car in the Stripe metadata is ignored", async () => {
  const { open } = await startCheckout({ car: "honda-nsx" });
  open.metadata.car = "Buyer <buyer@example.com>";
  assert.equal((await pay(open)).status, 200);
  assert.equal("car" in paidEvents()[0].properties, false);
});

test("checkout and payment still work when tracking fails", async () => {
  for (const failure of ["error", "hang"]) {
    carsFail = failure;
    const { orderId, open } = await startCheckout({ car: "toyota-supra" });
    assert.equal(open.metadata.car, undefined, failure);
    carsFail = null;
    assert.equal((await pay(open)).status, 200);
    assert.notEqual(await status(orderId), "pending", failure);
  }
  captureFails = true;
  const { orderId, open } = await startCheckout({ car: "toyota-supra" });
  assert.equal((await pay(open)).status, 200);
  assert.notEqual(await status(orderId), "pending");
  const junk = await startCheckout({ car: { slug: "toyota-supra" }, analyticsId: 4 });
  assert.equal(junk.open.metadata.car, undefined);
});

test("results leave out test orders and other sites, and say when counting began", async () => {
  const result = await getCarResults({ from: "2026-12-27T00:00:00.000Z", to: null });
  assert.equal(result.status, "ok");
  assert.equal(result.data.since, "2026-12-27");
  assert.deepEqual(result.data.rows, [{ car: "toyota-supra", visitors: 9, clicks: 5, carts: 3, checkouts: 2, orders: 1, revenue: 4599 }]);
  const main = queries.find(({ query }) => query.includes("GROUP BY car"));
  assert.match(main.query, /test_mode.*!= 'true'/);
  assert.equal(main.values.host, "shop.example");
});

test("the browser remembers the last car for one visit, and follows the cookie choice", async () => {
  const visit = ({ consent = null, internal = false, storage = new Map() } = {}) => {
    const store = (map) => ({ getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: (key) => map.delete(key) });
    globalThis.window = { sessionStorage: store(storage), localStorage: store(new Map(internal ? [["me_internal", "1"]] : [])) };
    globalThis.document = { cookie: consent ? `me_consent=${consent}` : "" };
    const fresh = require("jiti")(__filename, { cache: false, requireCache: false, alias: { "posthog-js": stubs, "@": path.resolve(__dirname, "..") } });
    return { storage, ...fresh("../lib/analytics/carSource") };
  };
  try {
    const undecided = visit();
    undecided.rememberCar("toyota-supra");
    undecided.rememberCar("honda-nsx");
    undecided.rememberCar("Not a slug");
    assert.equal(undecided.carSource(), "honda-nsx");
    assert.equal(undecided.storage.size, 0);
    assert.equal(visit({ storage: undecided.storage }).carSource(), null);

    const accepted = visit({ consent: "accepted" });
    accepted.rememberCar("honda-nsx");
    assert.deepEqual([...accepted.storage], [["me_car", "honda-nsx"]]);
    assert.equal(visit({ consent: "accepted", storage: accepted.storage }).carSource(), "honda-nsx");
    accepted.applyCarSourceConsent("rejected");
    assert.equal(accepted.storage.size, 0);
    assert.equal(accepted.carSource(), null);

    const later = visit();
    later.rememberCar("toyota-mr2");
    later.applyCarSourceConsent("accepted");
    assert.deepEqual([...later.storage], [["me_car", "toyota-mr2"]]);

    const rejected = visit({ consent: "rejected" });
    rejected.rememberCar("toyota-supra");
    assert.equal(rejected.carSource(), null);

    const staff = visit({ internal: true });
    staff.rememberCar("toyota-supra");
    assert.equal(staff.carSource(), null);
    assert.equal(visit({ consent: "accepted", storage: new Map([["me_car", "<script>"]]) }).carSource(), null);
  } finally {
    delete globalThis.window;
    delete globalThis.document;
  }
});
