import assert from "node:assert/strict";
import { resolve } from "node:path";
import createJiti from "jiti";
import type { Order } from "../types/order";

const load = createJiti(__filename, { alias: { "@": resolve(__dirname, "..") } });
const { recommendations, offerSource, offerPrice, offerShipping, issueTerms, termsFor }: typeof import("../lib/offers/rules") =
  load("../lib/offers/rules");
const { DEFAULT_OFFER_SETTINGS }: typeof import("../lib/offers/settings") = load("../lib/offers/settings");
const products = ["t-shirt", "poster", "mug", "hoodie", "canvas"].map((type) => ({
  type,
  name: type,
  slug: type,
  id: type,
  variants: [{ color: "White", size: "L", price: 2500 }],
}));
const picks = (purchased: string[], country = "US") =>
  recommendations(products, purchased, purchased[0], country).map((p) => p.type);
assert.deepEqual(picks(["t-shirt"]), ["mug", "poster"]);
assert.deepEqual(picks(["hoodie"]), ["t-shirt", "mug"]);
assert.deepEqual(picks(["mug", "poster"]), ["t-shirt", "hoodie"]);
assert.deepEqual(picks(["t-shirt", "mug", "poster", "hoodie"], "NZ"), []);
assert.deepEqual(
  recommendations(products, ["t-shirt"], "t-shirt", "US", ["t-shirt", "canvas", "hoodie", "mug"]).map((p) => p.type),
  ["canvas", "hoodie"],
);
assert.deepEqual(recommendations(products, ["t-shirt"], "t-shirt", "NZ", ["canvas", "t-shirt"]), []);
const legacy = termsFor({ offerTerms: null }, "confirmation")!;
assert.equal(offerPrice(2499, legacy), 2124);
assert.equal(offerShipping(legacy, "US"), 599);
assert.equal(offerShipping(legacy, "CA"), 999);
for (const country of ["GB", "IE", "DE", "FR", "IT", "ES", "PT", "NL", "BE", "AT", "SE", "DK", "FI", "MT", "CH", "NO"]) {
  assert.equal(offerShipping(legacy, country), 899);
}
for (const country of ["AU", "NZ"]) assert.equal(offerShipping(legacy, country), 1099);
assert.equal(offerShipping({ ...legacy, freeShipping: true }, "CA"), 0);
assert.equal(offerPrice(2499, termsFor({ offerTerms: null }, "artwork")!), 1999);
const settings = structuredClone(DEFAULT_OFFER_SETTINGS);
settings.confirmation.percent = 30;
const issued = issueTerms(null, "confirmation", settings.confirmation);
assert.equal(issued.confirmation?.percent, 30);
settings.confirmation.percent = 5;
assert.equal(issueTerms(issued, "confirmation", settings.confirmation).confirmation?.percent, 30);
settings.artwork.enabled = false;
assert.equal(issueTerms(issued, "artwork", settings.artwork).artwork, undefined);
assert.equal(termsFor({ offerTerms: issued }, "artwork"), null);
assert.equal(issueTerms(null, "artwork", DEFAULT_OFFER_SETTINGS.artwork).confirmation?.percent, 15);
const now = Date.now();
const paidAt = new Date(now).toISOString();
const item = {
  illustrationMode: "ai",
  frontArtworkUrl: "front",
  backArtworkUrl: "back",
  customization: { oppositeSide: "front" },
};
const order = {
  channel: "web",
  paidAt,
  status: "paid",
  customerEmail: "alex@example.com",
  shippingAddress: { country: "US" },
  items: [item],
} as unknown as Order;
assert.equal(offerSource(order, "confirmation", now)?.url, "back");
assert.equal(offerSource(order, "confirmation", now + 48 * 3600000), null);
const shortOffer = { ...order, offerTerms: { confirmation: { percent: 10, freeShipping: true, expiryHours: 2 } } } as Order;
assert.equal(offerSource(shortOffer, "confirmation", now + 3 * 3600000), null);
assert.equal(offerSource(shortOffer, "confirmation", now)?.terms.freeShipping, true);
assert.equal(offerSource({ ...order, offerTerms: {} } as Order, "confirmation", now), null);
for (const changes of [
  { offerParentId: "parent" },
  { amountRefunded: 1 },
  { status: "pending" },
  { channel: "manual" },
]) {
  assert.equal(offerSource({ ...order, ...changes } as Order, "confirmation", now), null);
}
const design = order.items![0];
design.illustrationMode = "designer";
assert.equal(offerSource(order, "confirmation", now), null);
assert.equal(offerSource(order, "artwork", now), null);
design.artworkApprovedAt = paidAt;
assert.ok(offerSource(order, "artwork", now));
design.customization.lineKind = "brand";
assert.equal(offerSource(order, "artwork", now), null);
console.log("Offer pricing, eligibility, artwork selection and recommendations passed");

async function paymentChecks() {
  process.env.STRIPE_SECRET_KEY = "sk_test_mock";
  const { Stripe, getStripe }: typeof import("../lib/stripe/client") = load("../lib/stripe/client");
  const { confirmOfferCard }: typeof import("../lib/offers/charge") = load("../lib/offers/charge");
  const { createCheckoutSession }: typeof import("../lib/stripe/helpers") =
    load("../lib/stripe/helpers");
  const stripe = getStripe();
  const original = {
    orderId: "test",
    lines: [],
    shippingMethod: "standard" as const,
    origin: "https://example.com",
  };
  Object.assign(stripe.checkout.sessions, { create: async (params: Record<string, unknown>) => params });
  const checkout = await createCheckoutSession({
    ...original,
    offer: { email: "test@example.com", cancelUrl: "https://example.com/offers" },
  });
  assert.equal(checkout.customer_email, "test@example.com");
  assert.equal(checkout.allow_promotion_codes, undefined);
  const freeShipping = await createCheckoutSession({
    ...original,
    offer: { email: "test@example.com", cancelUrl: "https://example.com/offers", freeShipping: true },
  });
  const [rate] = (freeShipping.shipping_options ?? []) as { shipping_rate_data?: { fixed_amount?: { amount: number } } }[];
  assert.equal(rate?.shipping_rate_data?.fixed_amount?.amount, 0);
  for (const { country, amount, canadaAllowed, usAllowed } of [
    { country: "US" as const, amount: 599, canadaAllowed: false, usAllowed: true },
    { country: "CA" as const, amount: 999, canadaAllowed: true, usAllowed: false },
  ]) {
    const session = await createCheckoutSession({
      ...original,
      shippingCountry: country,
      offer: { email: "test@example.com", cancelUrl: "https://example.com/offers" },
    });
    const [option] = (session.shipping_options ?? []) as { shipping_rate_data?: { fixed_amount?: { amount: number } } }[];
    const allowed: string[] = session.shipping_address_collection?.allowed_countries ?? [];
    assert.equal(option?.shipping_rate_data?.fixed_amount?.amount, amount);
    assert.equal(allowed.includes("CA"), canadaAllowed);
    assert.equal(allowed.includes("US"), usAllowed);
  }
  const signedIn = await createCheckoutSession({
    ...original,
    buyer: { id: "buyer", email: "test@example.com" },
  });
  assert.equal(signedIn.saved_payment_method_options?.payment_method_save, "enabled");
  const intent = { id: "pi_test", status: "succeeded" };
  Object.assign(stripe.paymentIntents, { confirm: async () => intent });
  assert.equal(await confirmOfferCard(stripe, "pi_test", "order"), intent);
  const decline = new Stripe.errors.StripeCardError({
    type: "card_error",
    message: "authentication required",
  });
  Object.assign(stripe.paymentIntents, {
    confirm: async () => {
      throw decline;
    },
    cancel: async () => ({ status: "canceled" }),
  });
  assert.equal(await confirmOfferCard(stripe, "pi_test", "order"), null);
  Object.assign(stripe.paymentIntents, { cancel: async () => ({ status: "processing" }) });
  await assert.rejects(confirmOfferCard(stripe, "pi_test", "order"), /authentication required/);
  Object.assign(stripe.paymentIntents, {
    confirm: async () => {
      throw new Error("timeout");
    },
  });
  await assert.rejects(confirmOfferCard(stripe, "pi_test", "order"), /timeout/);
  console.log(
    "Mock Stripe consent, discount isolation, payment, authentication fallback and timeout checks passed",
  );
}
paymentChecks().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
