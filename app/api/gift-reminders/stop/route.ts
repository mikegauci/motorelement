import { NextResponse } from "next/server";
import { enforceRateLimits, ipRule } from "@/lib/api/rateLimit";
import { verifyReminderToken } from "@/lib/giftReminders/links";
import { stopReminders } from "@/lib/giftReminders/subscribers";
import { withErrorCapture } from "@/lib/observability/server";
import { REMINDERS_PATH } from "@/lib/shop/giftIdeas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  const url = new URL(request.url);
  const target = new URL(REMINDERS_PATH, url.origin);
  target.search = url.search;
  return NextResponse.redirect(target, 303);
}

async function handleOneClickStop(request: Request) {
  const limited = await enforceRateLimits([ipRule(request, "gift-reminders-stop", 60, 15 * 60)]);
  if (limited) return limited;
  const subscriberId = verifyReminderToken(new URL(request.url).searchParams.get("t"));
  if (!subscriberId) return NextResponse.json({ error: "This link isn't valid." }, { status: 400 });
  await stopReminders(subscriberId);
  return NextResponse.json({ ok: true });
}

export const POST = withErrorCapture("gift_reminders", handleOneClickStop);
