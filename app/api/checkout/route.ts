import { NextResponse } from "next/server";
import { createCheckoutSession } from "@/lib/stripe/helpers";
import {
  CheckoutValidationError,
  orderTotal,
  priceCheckoutItems,
} from "@/lib/checkout/pricing";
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

export const runtime = "nodejs";

const MAX_BODY_BYTES = 128 * 1024;
const RATE_LIMIT = 20;
const RATE_WINDOW_SEC = 15 * 60;

export async function POST(request: Request) {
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
    return NextResponse.json({ error: "Checkout failed" }, { status: 500 });
  }

  const origin = request.headers.get("origin") ?? new URL(request.url).origin;

  try {
    const session = await createCheckoutSession({
      orderId: order.id,
      lines,
      origin,
    });

    const { error: sessionError } = await setOrderStripeSession(order.id, session.id);
    if (sessionError) {
      console.error("[checkout] Failed to store session id:", sessionError);
    }

    return NextResponse.json({ url: session.url, orderId: order.id });
  } catch (err) {
    await updateOrderStatus(order.id, "cancelled");
    console.error("[checkout] Stripe session failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Checkout failed" }, { status: 500 });
  }
}
