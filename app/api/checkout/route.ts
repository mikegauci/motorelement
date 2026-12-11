import { NextResponse } from "next/server";
import { CHECKOUT_EXPIRY_MINUTES, createCheckoutSession } from "@/lib/stripe/helpers";
import {
  CheckoutValidationError,
  dropStockMessage,
  orderTotal,
  priceCheckoutItems,
} from "@/lib/checkout/pricing";
import { claimDropStock } from "@/lib/supabase/queries/drops";
import { DROP_CHECKOUT_EXPIRY_MINUTES } from "@/lib/drops/phase";
import {
  createPendingOrder,
  setOrderStripeSession,
  updateOrderStatus,
} from "@/lib/supabase/queries/orders";
import {
  enforceRateLimits,
  ipRule,
  isSameOriginRequest,
} from "@/lib/api/rateLimit";
import { readJsonBody } from "@/lib/api/imageInput";
import { captureServerError, withErrorCapture } from "@/lib/observability/server";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 128 * 1024;
const RATE_LIMIT = 20;
const RATE_WINDOW_SEC = 15 * 60;

async function handleCheckout(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const limited = await enforceRateLimits([
    ipRule(
      request,
      "checkout",
      RATE_LIMIT,
      RATE_WINDOW_SEC,
      "Too many checkout attempts. Please try again later."
    ),
  ]);
  if (limited) return limited;

  const parsed = await readJsonBody<{ items?: unknown; marketingOptIn?: unknown }>(request, MAX_BODY_BYTES);
  if (parsed.response) return parsed.response;

  let lines;
  try {
    lines = await priceCheckoutItems(parsed.data?.items);
  } catch (err) {
    if (err instanceof CheckoutValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("[checkout] Pricing failed:", err instanceof Error ? err.message : err);
    await captureServerError(err, "checkout", { step: "pricing" });
    return NextResponse.json(
      { error: "Could not price your cart. Please try again." },
      { status: 502 }
    );
  }

  const { data: order, error: orderError } = await createPendingOrder({
    total: orderTotal(lines),
    channel: "web",
    marketingOptIn: parsed.data?.marketingOptIn === true,
    items: lines.map((line) => line.order),
  });
  if (!order) {
    console.error("[checkout] Pending order insert failed:", orderError);
    await captureServerError(orderError, "checkout", { step: "pending_order" });
    return NextResponse.json({ error: "Checkout failed" }, { status: 500 });
  }

  if (lines.some((line) => line.drop?.stockCap != null)) {
    const { data: overCap, error: claimError } = await claimDropStock(order.id);
    if (!overCap || overCap.length > 0) {
      await updateOrderStatus(order.id, "cancelled");
      if (!overCap) {
        console.error("[checkout] Drop stock claim failed:", claimError);
        await captureServerError(claimError, "checkout", { step: "drop_stock", orderId: order.id });
        return NextResponse.json({ error: "Checkout failed" }, { status: 500 });
      }
      const first = overCap[0];
      const name =
        lines.find((line) => line.product.id === first.productId)?.product.name ?? "This drop";
      const left = Math.max(
        0,
        first.stockCap -
          (first.taken -
            lines
              .filter((line) => line.product.id === first.productId)
              .reduce((sum, line) => sum + line.order.quantity, 0))
      );
      return NextResponse.json({ error: dropStockMessage(name, left) }, { status: 409 });
    }
  }

  const origin = request.headers.get("origin") ?? new URL(request.url).origin;

  try {
    const hasDrop = lines.some((line) => line.drop);
    const session = await createCheckoutSession({
      orderId: order.id,
      lines,
      origin,
      expiresInMinutes: hasDrop ? DROP_CHECKOUT_EXPIRY_MINUTES : CHECKOUT_EXPIRY_MINUTES,
      recovery: !hasDrop,
    });

    const { error: sessionError } = await setOrderStripeSession(order.id, session.id);
    if (sessionError) {
      console.error("[checkout] Failed to store session id:", sessionError);
      await captureServerError(sessionError, "checkout", { step: "store_session", orderId: order.id });
    }

    return NextResponse.json({ url: session.url, orderId: order.id });
  } catch (err) {
    await updateOrderStatus(order.id, "cancelled");
    console.error("[checkout] Stripe session failed:", err instanceof Error ? err.message : err);
    await captureServerError(err, "checkout", { step: "stripe_session", orderId: order.id });
    return NextResponse.json({ error: "Checkout failed" }, { status: 500 });
  }
}

export const POST = withErrorCapture("checkout", handleCheckout);
