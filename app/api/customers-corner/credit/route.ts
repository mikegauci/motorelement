import { NextResponse } from "next/server";
import { enforceRateLimits, ipRule, isSameOriginRequest } from "@/lib/api/rateLimit";
import { provenEmail } from "@/lib/creators/session";
import { ownerCredit, ownerForEmail } from "@/lib/customersCorner/owners";
import { MAX_CARDS_PER_ORDER } from "@/lib/giftCards/cart";
import { giftCardSpendingAccess } from "@/lib/giftCards/sales";
import { readWallet, withWallet } from "@/lib/giftCards/wallet";
import { withErrorCapture } from "@/lib/observability/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

async function handleCredit(request: Request) {
  if (!isSameOriginRequest(request)) return refuse("Forbidden", 403);
  const limited = await enforceRateLimits([ipRule(request, "corner-credit", 30, 15 * 60)]);
  if (limited) return limited;
  const email = await provenEmail();
  if (!email) return refuse("Sign in with the link we email you to use your credit.", 401);
  if ((await giftCardSpendingAccess()) === "closed") {
    return refuse("Store credit can't be used right now. Your balance is safe.", 409);
  }
  const owner = (await ownerForEmail(email))?.owner;
  const credit = owner && (await ownerCredit(owner));
  if (!credit?.active || credit.available <= 0) return refuse("There's no credit to use right now.", 404);

  const wallet = await readWallet();
  const cards = wallet?.cards ?? [];
  if (cards.includes(credit.id)) return NextResponse.json({ ok: true });
  if (cards.length >= MAX_CARDS_PER_ORDER) {
    return refuse(`You can use up to ${MAX_CARDS_PER_ORDER} cards on one order.`, 409);
  }
  return withWallet(NextResponse.json({ ok: true }), { ...wallet, cards: [...cards, credit.id] });
}

export const POST = withErrorCapture("customers_corner", handleCredit);
