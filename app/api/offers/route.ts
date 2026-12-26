import { settleCard } from "@/lib/offers/paid";
import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { enforceRateLimits, ipRule, isSameOriginRequest } from "@/lib/api/rateLimit";
import { readJsonBody } from "@/lib/api/imageInput";
import { priceCheckoutItems, CheckoutValidationError } from "@/lib/checkout/pricing";
import { choices, resolveOffer, savedCard } from "@/lib/offers/server";
import { offerPrice, offerShipping } from "@/lib/offers/rules";
import { printFile } from "@/lib/offers/artwork";
import { createCheckoutSession } from "@/lib/stripe/helpers";
import { confirmOfferCard } from "@/lib/offers/charge";
import { getStripe } from "@/lib/stripe/client";
import {
  createPendingOrder,
  setOrderStripeSession,
  transitionOrderStatus,
} from "@/lib/supabase/queries/orders";
import { toShippingCountry } from "@/lib/shop/shipping";
import { siteUrl } from "@/lib/email/layout";
import { withErrorCapture } from "@/lib/observability/server";

const selection = z.object({
  token: z.string().max(150),
  productId: z.uuid(),
  color: z.string(),
  size: z.string(),
  total: z.number().int().positive(),
  last4: z
    .string()
    .regex(/^\d{4}$/)
    .optional(),
});
const conflict = (error: string) => NextResponse.json({ error }, { status: 409 });

async function purchase(request: Request) {
  if (!isSameOriginRequest(request)) return new Response(null, { status: 403 });
  const limited = await enforceRateLimits([
    ipRule(request, "offer", 10, 600, "Please try again later."),
  ]);
  if (limited) return limited;
  const body = await readJsonBody<unknown>(request, 4096);
  if (body.response) return body.response;
  const parsed = selection.safeParse(body.data);
  if (!parsed.success) return conflict("Choose a product and size.");
  const { token, productId, color, size, total, last4 } = parsed.data;
  const offer = await resolveOffer(token);
  if (!offer) return conflict("This offer has expired or was already used.");
  const { order, stage, pending } = offer;
  const stripe = getStripe();
  if (pending) {
    return conflict("A payment is already in progress. Check your email before trying again.");
  }
  const product = (await choices(offer)).find((p) => p.id === productId);
  if (!product?.variants.some((v) => v.size === size && v.color === color))
    return conflict("This option is no longer available. Refresh to see current offers.");
  const card = last4 ? await savedCard(order) : null;
  if (last4 && card?.last4 !== last4)
    return conflict("Your saved card is unavailable. Use Stripe Checkout instead.");
  // Use only server-owned assets, selections and catalogue pricing.
  const [line] = await priceCheckoutItems([
    { productId, color, size, quantity: 1, artwork: { front: offer.source.url } },
  ]).catch((e) => {
    if (e instanceof CheckoutValidationError) return [];
    throw e;
  });
  if (!line || line.drop) return conflict("Product unavailable.");
  const listPrice = line.order.price;
  const { terms } = offer.source;
  const country = order.shippingAddress?.country;
  const shipping = offerShipping(terms, country);
  line.order.price = offerPrice(listPrice, terms);
  line.order.customization.listPrice = listPrice;
  if (total !== line.order.price + shipping || offer.source.expires <= Date.now())
    return conflict("Offer changed. Refresh to review the current price.");
  line.order.frontArtworkUrl = await printFile(offer, product.type, size);
  const { data: child, error } = await createPendingOrder({
    total,
    channel: "web",
    shippingMethod: "standard",
    amountShipping: shipping,
    items: [line.order],
    offer: { parentId: order.id, stage },
  });
  if (!child) {
    if (error?.includes("orders_offer_once")) return conflict("This offer is already in progress.");
    throw new Error(error ?? "Order unavailable");
  }
  const origin = siteUrl();
  let paymentStarted = false;
  try {
    if (card) {
      const receipt = "offer_" + randomBytes(32).toString("hex");
      const stored = await setOrderStripeSession(child.id, receipt);
      if (stored.error) throw new Error(stored.error);
      const intent = await stripe.paymentIntents.create(
        {
          customer: card.customer,
          payment_method: card.method,
          payment_method_types: ["card"],
          amount: total,
          currency: "usd",
          metadata: { offerOrder: child.id, offerParent: order.id },
        },
        { idempotencyKey: "offer-create-" + child.id },
      );
      // An ambiguous network error must never open another payment path.
      paymentStarted = true;
      const confirmed = await confirmOfferCard(stripe, intent.id, child.id);
      if (confirmed) {
        await settleCard(confirmed).catch(() => console.warn("[offers] Awaiting webhook", child.id));
        return NextResponse.json({ url: origin + "/order-confirmation?session_id=" + receipt });
      }
      paymentStarted = false;
    }
    const session = await createCheckoutSession({
      orderId: child.id,
      lines: [line],
      shippingMethod: "standard",
      shippingCountry: toShippingCountry(country) ?? undefined,
      origin,
      expiresInMinutes: 31,
      offer: {
        email: order.customerEmail!,
        cancelUrl: origin + "/offers?token=" + token,
        freeShipping: terms.freeShipping,
      },
    });
    if (!session.url) throw new Error("Missing Stripe URL");
    const stored = await setOrderStripeSession(child.id, session.id);
    if (stored.error) throw new Error(stored.error);
    paymentStarted = true;
    return NextResponse.json({ url: session.url });
  } catch (e) {
    if (!paymentStarted) await transitionOrderStatus(child.id, ["pending"], "cancelled");
    throw e;
  }
}
export const POST = withErrorCapture("checkout", purchase);
