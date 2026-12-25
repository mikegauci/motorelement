import { NextResponse } from "next/server";
import { z } from "zod";
import { readJsonBody } from "@/lib/api/imageInput";
import { enforceRateLimits, ipRule, isSameOriginRequest } from "@/lib/api/rateLimit";
import { hasGiftCardSecret } from "@/lib/giftCards/codes";
import { giftCardPurchaseSchema } from "@/lib/giftCards/purchaseInput";
import { startGiftCardCheckout } from "@/lib/giftCards/purchases";
import { giftCardAccess } from "@/lib/giftCards/sales";
import { captureServerError, withErrorCapture } from "@/lib/observability/server";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 16 * 1024;

async function handleGiftCardCheckout(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const limited = await enforceRateLimits([
    ipRule(request, "gift-card-checkout", 10, 15 * 60, "Too many checkout attempts. Please try again later."),
  ]);
  if (limited) return limited;

  if ((await giftCardAccess()) === "closed") {
    return NextResponse.json({ error: "Gift cards aren't available right now." }, { status: 404 });
  }

  const parsed = await readJsonBody<unknown>(request, MAX_BODY_BYTES);
  if (parsed.response) return parsed.response;
  const input = giftCardPurchaseSchema.safeParse(parsed.data);
  if (!input.success) {
    return NextResponse.json(
      { error: "Check the highlighted fields.", fieldErrors: z.flattenError(input.error).fieldErrors },
      { status: 400 }
    );
  }

  if (!hasGiftCardSecret()) {
    await captureServerError(new Error("GIFT_CARD_SECRET is not set"), "gift_cards", { step: "checkout" });
    return NextResponse.json({ error: "Checkout failed. Please try again later." }, { status: 503 });
  }
  try {
    const origin = request.headers.get("origin") ?? new URL(request.url).origin;
    return NextResponse.json({ url: await startGiftCardCheckout(input.data, origin) });
  } catch (error) {
    console.error("[gift-cards] checkout failed:", error instanceof Error ? error.message : error);
    await captureServerError(error, "gift_cards", { step: "checkout" });
    return NextResponse.json({ error: "Checkout failed. Please try again." }, { status: 502 });
  }
}

export const POST = withErrorCapture("gift_cards", handleGiftCardCheckout);
