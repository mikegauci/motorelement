import { isCronRequest } from "@/lib/api/cron";
import { NextResponse } from "next/server";
import { sendDueGiftCardEmails } from "@/lib/giftCards/deliveries";
import { sweepGiftCardHolds } from "@/lib/giftCards/orderPayments";
import { processGiftReminders } from "@/lib/giftReminders/send";
import { processDueMarketingEmails } from "@/lib/marketing/queue";
import { sweepCreators } from "@/lib/creators/sweep";
import { captureServerError } from "@/lib/observability/server";
import { sweepListingPreviews } from "@/lib/customersCorner/artwork";
import { sweepOwnerCommission } from "@/lib/customersCorner/ownerPayouts";
import { sweepListingFees } from "@/lib/customersCorner/listingFees";
import { sweepReferrals } from "@/lib/referrals/settle";
import { sweepSharedDesigns } from "@/lib/sharedDesigns/designs";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(request: Request) {
  if (!isCronRequest(request)) {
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

  let creators: Awaited<ReturnType<typeof sweepCreators>> | null = null;
  try {
    creators = await sweepCreators();
  } catch (error) {
    console.error("[creators] sweep failed:", error);
    await captureServerError(error, "creators", { step: "sweep" });
  }

  let giftReminders: Awaited<ReturnType<typeof processGiftReminders>> | null = null;
  try {
    giftReminders = await processGiftReminders();
  } catch (error) {
    console.error("[gift-reminders] scheduled run failed:", error);
    await captureServerError(error, "gift_reminders");
  }

  let sharedDesigns: Awaited<ReturnType<typeof sweepSharedDesigns>> | null = null;
  try {
    sharedDesigns = await sweepSharedDesigns();
  } catch (error) {
    console.error("[shared-designs] sweep failed:", error);
    await captureServerError(error, "shared_designs", { step: "sweep" });
  }

  let customersCorner: Awaited<ReturnType<typeof sweepListingPreviews>> & Awaited<ReturnType<typeof sweepListingFees>> | null = null;
  try {
    customersCorner = { ...(await sweepListingFees()), ...(await sweepListingPreviews()) };
  } catch (error) {
    console.error("[customers-corner] sweep failed:", error);
    await captureServerError(error, "customers_corner", { step: "sweep" });
  }

  let cornerCommission: Awaited<ReturnType<typeof sweepOwnerCommission>> | null = null;
  try {
    cornerCommission = await sweepOwnerCommission();
  } catch (error) {
    console.error("[customers-corner] commission sweep failed:", error);
    await captureServerError(error, "customers_corner", { step: "commission_sweep" });
  }

  try {
    const result = await processDueMarketingEmails();
    console.log("[marketing-cron]", JSON.stringify({ ...result, giftCards, giftCardHolds, referrals, creators, giftReminders, sharedDesigns, customersCorner, cornerCommission }));
    const ok = giftCards !== null && giftCardHolds !== null && referrals !== null && creators !== null && giftReminders !== null && sharedDesigns !== null && customersCorner !== null && cornerCommission !== null;
    return NextResponse.json({ ok, ...result, giftCards, giftCardHolds, referrals, creators, giftReminders, sharedDesigns, customersCorner, cornerCommission }, { status: ok ? 200 : 500 });
  } catch (error) {
    console.error("[marketing-cron] failed:", error);
    await captureServerError(error, "marketing_cron");
    return NextResponse.json({ ok: false, error: "Marketing run failed" }, { status: 500 });
  }
}
