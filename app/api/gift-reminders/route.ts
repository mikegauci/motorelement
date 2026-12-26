import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api/imageInput";
import { enforceRateLimits, ipRule, isSameOriginRequest } from "@/lib/api/rateLimit";
import { firstIssue, signUpSchema } from "@/lib/giftReminders/input";
import { reminderAccess } from "@/lib/giftReminders/settings";
import { requestReminders } from "@/lib/giftReminders/subscribers";
import { withErrorCapture } from "@/lib/observability/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 8 * 1024;
const DAY_SEC = 24 * 60 * 60;

function refuse(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

function inboxKey(email: string) {
  const [name, host] = email.split("@");
  const base = name.split("+")[0];
  const inbox = ["gmail.com", "googlemail.com"].includes(host) ? `${base.replaceAll(".", "")}@gmail.com` : `${base}@${host}`;
  return createHash("sha256").update(inbox).digest("hex").slice(0, 32);
}

async function handleSignUp(request: Request) {
  if (!isSameOriginRequest(request)) return refuse("Forbidden", 403);
  const limited = await enforceRateLimits([
    ipRule(request, "gift-reminders", 5, 15 * 60, "Too many tries. Please wait a few minutes and try again."),
    ipRule(request, "gift-reminders-daily", 20, DAY_SEC, "Too many tries today. Please try again tomorrow."),
  ]);
  if (limited) return limited;

  const parsed = await readJsonBody<{ website?: unknown }>(request, MAX_BODY_BYTES);
  if (parsed.response) return parsed.response;
  if (typeof parsed.data?.website === "string" && parsed.data.website.trim()) {
    return NextResponse.json({ ok: true });
  }
  const input = signUpSchema.safeParse(parsed.data);
  if (!input.success) return refuse(firstIssue(input.error), 400);
  if ((await reminderAccess()) === "closed") return refuse("Gift reminders aren't available right now.", 410);

  const { email, dates } = input.data;
  const key = inboxKey(email);
  const emailLimited = await enforceRateLimits([
    {
      key: `gift-reminders:email:${key}`,
      limit: 3,
      windowSec: DAY_SEC,
      message: "We've already emailed this address today. Check the inbox and spam folder.",
    },
    {
      key: `gift-reminders-weekly:email:${key}`,
      limit: 6,
      windowSec: 7 * DAY_SEC,
      message: "We've emailed this address several times this week. Check the inbox and spam folder.",
    },
  ]);
  if (emailLimited) return emailLimited;

  if ((await requestReminders(email, dates)) === "failed") {
    return refuse("We couldn't send your confirmation email. Please try again in a few minutes.", 502);
  }
  return NextResponse.json({ ok: true });
}

export const POST = withErrorCapture("gift_reminders", handleSignUp);
