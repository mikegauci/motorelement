const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const DATABASE_URL = "https://db.example.supabase.co";
const SITE = "https://shop.example";
Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL: DATABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture",
  SUPABASE_SERVICE_ROLE_KEY: "fixture",
  SITE_URL: SITE,
});
for (const name of ["SUPABASE_SECRET_KEY", "ARTWORK_SIGNING_KEY", "VERCEL_ENV", "VERCEL_URL"]) delete process.env[name];

const stubs = path.resolve(__dirname, "support/nextStubs.cjs");
const load = require("jiti")(__filename, {
  alias: { "next/headers": stubs, "next/cache": stubs, "@/lib/shop/productSlugs": path.resolve(__dirname, "../lib/shop/productSlugs.ts"), "@": path.resolve(__dirname, "..") },
});
const { artworkUrl } = load("../lib/downloads/artwork");
const { toCustomerOrderViews } = load("../lib/orders/customerOrderView");
const { renderOrderEmailPreview } = load("../lib/email/sendOrderEmail");
const { loadReviewableOrder } = load("../lib/reviews/orderReview");
const { getOrderById } = load("../lib/supabase/queries/orders");

const TEE = randomUUID();
const PHOTO = "/images/catalog/tee.webp";
const stored = (file) => `${DATABASE_URL}/storage/v1/object/public/artwork/${file}`;
const PRINT = artworkUrl(`prints/2026-12-20/${randomUUID()}.png`);
const PUBLIC_PRINT = stored("prints/2026-12-01/car.png");
const PREVIEW = stored("mockups/2026-12-20/car.jpg");
let tables;

test.before(() => {
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : (input.url ?? input));
    const rows = tables[url.pathname.replace("/rest/v1/", "")] ?? [];
    const single = new Headers(init?.headers).get("accept")?.includes("vnd.pgrst.object");
    return Response.json(single ? rows[0] : rows);
  };
});

async function order(items, photo = PHOTO) {
  const id = randomUUID();
  tables = {
    products: [{ id: TEE, slug: "tee", name: "Tee", type: "t-shirt", base_price: 3400, thumbnail_url: photo, active: true, visibility: "public" }],
    orders: [{
      id, order_number: 1, status: "delivered", channel: "web", total: 4000, amount_refunded: 0, amount_shipping: 0, amount_discount: 0,
      gift_card_amount: 0, gift_card_refunded: 0, shipping_method: "standard", shipments: [], stripe_session_id: "cs_test_images0001", created_at: "2026-12-20T00:00:00Z",
      order_items: items.map(({ thumbnailUrl, ...item }) => ({
        id: randomUUID(), order_id: id, product_id: TEE, quantity: 1, size: "M", color: "Black", price: 4000, addons_total: 0, line_total: 4000,
        illustration_mode: "ai", front_artwork_url: PRINT, back_artwork_url: PUBLIC_PRINT, customization: { thumbnailUrl }, ...item,
      })),
    }],
  };
  return (await getOrderById(id)).data;
}

async function images(items, photo) {
  const placed = await order(items, photo);
  const [view] = await toCustomerOrderViews([placed]);
  const { html } = await renderOrderEmailPreview(placed, "order_confirmation");
  const review = await loadReviewableOrder(placed.id);
  for (const shown of [JSON.stringify(view.items), html, String(review.thumbnailUrl)]) {
    assert.doesNotMatch(shown, /prints(\/|%2F)|api\/artwork/);
  }
  return { account: view.items.map(({ imageUrl }) => imageUrl), html, review: review.thumbnailUrl };
}

test("an item without a preview shows the product photo, never the print file", async () => {
  const shown = await images([{}]);
  assert.deepEqual(shown.account, [PHOTO]);
  assert.equal(shown.review, PHOTO);
  assert.ok(shown.html.includes(`src="${SITE}${PHOTO}"`));
});

test("an item with no preview and no product photo has no image", async () => {
  const shown = await images([{}], null);
  assert.deepEqual(shown.account, [null]);
  assert.equal(shown.review, null);
});

test("a print file saved as the preview is not shown", async () => {
  for (const thumbnailUrl of [PRINT, PUBLIC_PRINT]) assert.deepEqual((await images([{ thumbnailUrl }])).account, [PHOTO]);
});

test("a normal preview is still shown, and the review prefers it over a product photo", async () => {
  const shown = await images([{}, { thumbnailUrl: PREVIEW }]);
  assert.deepEqual(shown.account, [PHOTO, PREVIEW]);
  assert.equal(shown.review, PREVIEW);
  assert.ok(shown.html.includes(PREVIEW));
});
