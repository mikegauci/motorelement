import { NextResponse } from "next/server";
import { sendDueGiftCardEmails } from "@/lib/giftCards/deliveries";
import { processDueMarketingEmails } from "@/lib/marketing/queue";
import { captureServerError } from "@/lib/observability/server";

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

  try {
    const result = await processDueMarketingEmails();
    console.log("[marketing-cron]", JSON.stringify({ ...result, giftCards }));
    return NextResponse.json({ ok: giftCards !== null, ...result, giftCards }, { status: giftCards ? 200 : 500 });
  } catch (error) {
    console.error("[marketing-cron] failed:", error);
    await captureServerError(error, "marketing_cron");
    return NextResponse.json({ ok: false, error: "Marketing run failed" }, { status: 500 });
  }
}
