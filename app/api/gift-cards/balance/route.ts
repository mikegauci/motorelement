import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api/imageInput";
import { enforceRateLimits, isSameOriginRequest } from "@/lib/api/rateLimit";
import { availableBalance, findGiftCardByCode, giftCardLookupRules, isExpired } from "@/lib/giftCards/balance";
import { withErrorCapture } from "@/lib/observability/server";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 1024;

async function handleBalanceCheck(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const limited = await enforceRateLimits(giftCardLookupRules(request));
  if (limited) return limited;

  const parsed = await readJsonBody<{ code?: unknown }>(request, MAX_BODY_BYTES);
  if (parsed.response) return parsed.response;

  const card = await findGiftCardByCode(parsed.data?.code);
  if (!card) {
    return NextResponse.json(
      { error: "We couldn't find a card with that code. Check it and try again." },
      { status: 404 }
    );
  }
  if (card.status !== "active") {
    return NextResponse.json({ error: "This card is no longer active. Contact us if you need help." }, { status: 410 });
  }
  if (isExpired(card)) {
    return NextResponse.json({ error: "This credit has expired." }, { status: 410 });
  }
  return NextResponse.json(
    { balance: availableBalance(card), expiresAt: card.expires_at },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export const POST = withErrorCapture("gift_cards", handleBalanceCheck);
