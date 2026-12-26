import { NextResponse } from "next/server";
import { z } from "zod";
import { readJsonBody } from "@/lib/api/imageInput";
import { enforceRateLimits, ipRule, isSameOriginRequest } from "@/lib/api/rateLimit";
import { MAX_DATES } from "@/lib/giftReminders/dates";
import { firstIssue, reminderDateSchema } from "@/lib/giftReminders/input";
import { verifyReminderToken } from "@/lib/giftReminders/links";
import { confirmReminders, removeReminder, saveReminder, stopReminders } from "@/lib/giftReminders/subscribers";
import { withErrorCapture } from "@/lib/observability/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 4 * 1024;

const changeSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm") }),
  z.object({ action: z.literal("save"), id: z.uuid().nullable(), date: reminderDateSchema }),
  z.object({ action: z.literal("remove"), id: z.uuid() }),
  z.object({ action: z.literal("stop") }),
]);

const REFUSALS = {
  not_found: ["These reminders have expired or were stopped. Sign up again on the gift page.", 404],
  too_many_dates: [`You can have up to ${MAX_DATES} dates. Remove one first.`, 409],
  duplicate: ["You already have this date.", 409],
} as const;

function refuse(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

async function apply(subscriberId: string, change: z.output<typeof changeSchema>) {
  switch (change.action) {
    case "confirm":
      return confirmReminders(subscriberId);
    case "save":
      return saveReminder(subscriberId, change.id, change.date);
    case "remove":
      return removeReminder(subscriberId, change.id);
    case "stop":
      await stopReminders(subscriberId);
      return "ok" as const;
  }
}

async function handleChange(request: Request) {
  if (!isSameOriginRequest(request)) return refuse("Forbidden", 403);
  const limited = await enforceRateLimits([
    ipRule(request, "gift-reminders-manage", 60, 15 * 60, "Too many changes. Please wait a few minutes and try again."),
  ]);
  if (limited) return limited;

  const parsed = await readJsonBody<{ token?: unknown }>(request, MAX_BODY_BYTES);
  if (parsed.response) return parsed.response;
  const subscriberId = verifyReminderToken(parsed.data?.token);
  if (!subscriberId) return refuse("This link isn't valid. Use the link in your latest email.", 403);
  const change = changeSchema.safeParse(parsed.data);
  if (!change.success) return refuse(firstIssue(change.error), 400);

  const result = await apply(subscriberId, change.data);
  if (result !== "ok") {
    const [message, status] = REFUSALS[result];
    return refuse(message, status);
  }
  return NextResponse.json({ ok: true });
}

export const POST = withErrorCapture("gift_reminders", handleChange);
