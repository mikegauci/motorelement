import { NextResponse } from "next/server";
import { processDueMarketingEmails } from "@/lib/marketing/queue";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await processDueMarketingEmails();
    console.log("[marketing-cron]", JSON.stringify(result));
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("[marketing-cron] failed:", error);
    return NextResponse.json({ ok: false, error: "Marketing run failed" }, { status: 500 });
  }
}
