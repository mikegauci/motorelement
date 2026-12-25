import { NextResponse } from "next/server";
import { sendDueGiftCardEmails } from "@/lib/giftCards/deliveries";
import { sweepGiftCardHolds } from "@/lib/giftCards/orderPayments";
import { processDueMarketingEmails } from "@/lib/marketing/queue";
import { captureServerError } from "@/lib/observability/server";
import { sweepReferrals } from "@/lib/referrals/settle";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let giftCards: Awaited<ReturnType<typeof sendDueGiftCardEmails>> | null = null;
  try {
    giftCards = await sendDueGiftCardEmails();
  } catch (error) {
    console.error("[gift-cards] scheduled run failed:", error);
    await captureServerError(error, "gift_cards");
  }

  let giftCardHolds: Awaited<ReturnType<typeof sweepGiftCardHolds>> | null = null;
  try {
    giftCardHolds = await sweepGiftCardHolds();
  } catch (error) {
    console.error("[gift-cards] hold sweep failed:", error);
    await captureServerError(error, "gift_cards", { step: "sweep" });
  }

  let referrals: Awaited<ReturnType<typeof sweepReferrals>> | null = null;
  try {
    referrals = await sweepReferrals();
  } catch (error) {
    console.error("[referrals] sweep failed:", error);
    await captureServerError(error, "referrals", { step: "sweep" });
  }

  try {
    const result = await processDueMarketingEmails();
    console.log("[marketing-cron]", JSON.stringify({ ...result, giftCards, giftCardHolds, referrals }));
    const ok = giftCards !== null && giftCardHolds !== null && referrals !== null;
    return NextResponse.json({ ok, ...result, giftCards, giftCardHolds, referrals }, { status: ok ? 200 : 500 });
  } catch (error) {
    console.error("[marketing-cron] failed:", error);
    await captureServerError(error, "marketing_cron");
    return NextResponse.json({ ok: false, error: "Marketing run failed" }, { status: 500 });
  }
}
