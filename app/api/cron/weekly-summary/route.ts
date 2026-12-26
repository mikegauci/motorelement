import { isCronRequest } from "@/lib/api/cron";
import { NextResponse } from "next/server";
import { buildWeeklySummary } from "@/lib/admin/weeklySummary";
import { sendWeeklySummary } from "@/lib/email/sendWeeklySummary";
import { captureServerError } from "@/lib/observability/server";
import { syncOrderCosts } from "@/lib/orders/syncCosts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!isCronRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await syncOrderCosts().catch((error) => captureServerError(error, "order_costs"));
    const outcome = await sendWeeklySummary(await buildWeeklySummary());
    return NextResponse.json({ ok: true, outcome });
  } catch (error) {
    console.error("[weekly-summary] failed:", error);
    await captureServerError(error, "weekly_summary");
    return NextResponse.json({ ok: false, error: "Weekly summary failed" }, { status: 500 });
  }
}
