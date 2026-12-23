import { NextResponse } from "next/server";
import { captureServerError } from "@/lib/observability/server";
import { syncOrderCosts } from "@/lib/orders/syncCosts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await syncOrderCosts();
    console.log("[order-costs]", JSON.stringify(result));
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("[order-costs] failed:", error);
    await captureServerError(error, "order_costs");
    return NextResponse.json({ ok: false, error: "Cost sync failed" }, { status: 500 });
  }
}
