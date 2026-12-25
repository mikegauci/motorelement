import { NextResponse } from "next/server";
import { z } from "zod";
import { readJsonBody } from "@/lib/api/imageInput";
import { enforceRateLimits, ipRule, isSameOriginRequest } from "@/lib/api/rateLimit";
import { getSessionUser } from "@/lib/auth/admin";
import { MAX_CARDS_PER_ORDER } from "@/lib/giftCards/cart";
import { giftCardSpendingAccess } from "@/lib/giftCards/sales";
import { readWallet, withWallet } from "@/lib/giftCards/wallet";
import { withErrorCapture } from "@/lib/observability/server";
import { referralSummaryFor } from "@/lib/referrals/links";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const creditSchema = z.object({ creditId: z.uuid() });

function refuse(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

async function handleCredit(request: Request) {
  if (!isSameOriginRequest(request)) return refuse("Forbidden", 403);
  const limited = await enforceRateLimits([ipRule(request, "referral-credit", 30, 15 * 60)]);
  if (limited) return limited;
  const user = await getSessionUser();
  if (!user?.email || !user.email_confirmed_at) return refuse("Sign in to use your credit.", 401);
  const parsed = await readJsonBody<unknown>(request, 1024);
  if (parsed.response) return parsed.response;
  const input = creditSchema.safeParse(parsed.data);
  if (!input.success) return refuse("Choose a credit and try again.", 400);
  if ((await giftCardSpendingAccess()) === "closed") {
    return refuse("Store credit can't be used right now. Your balance is safe.", 409);
  }

  const { creditId } = input.data;
  const summary = await referralSummaryFor(user.email);
  if (!summary?.credits.some((credit) => credit.id === creditId)) {
    return refuse("This credit can't be used. Refresh the page to see your balance.", 404);
  }
  const wallet = await readWallet();
  const cards = wallet?.cards ?? [];
  if (cards.includes(creditId)) return NextResponse.json({ ok: true });
  if (cards.length >= MAX_CARDS_PER_ORDER) {
    return refuse(`You can use up to ${MAX_CARDS_PER_ORDER} cards on one order.`, 409);
  }
  return withWallet(NextResponse.json({ ok: true }), { ...wallet, cards: [...cards, creditId] });
}

export const POST = withErrorCapture("referrals", handleCredit);
