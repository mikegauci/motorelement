import { emailFrom, emailReplyTo } from "@/lib/email/layout";
import { getResend, reportEmailFailure } from "@/lib/email/resend";
import { renderGiftReminder } from "@/lib/email/templates/giftReminderEmails";
import { giftCardsPromoted } from "@/lib/giftCards/sales";
import { captureServerError } from "@/lib/observability/server";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Tables } from "@/types/supabase";
import {
  addDays,
  daysBetween,
  dueReminder,
  HOLIDAYS,
  isLeapYear,
  nextHoliday,
  nextOccurrence,
  REMINDER_TIMINGS,
  utcDay,
} from "./dates";
import { hasReminderSecret, remindersPageUrl, stopRemindersHeaders } from "./links";
import { getReminderSwitch } from "./settings";
import { isAddressBlocked, type SavedReminderDate } from "./subscribers";

type EmailRow = Tables<"gift_reminder_emails">;
type EmailUpdate = Partial<Pick<EmailRow, "status" | "error" | "resend_id" | "sent_at" | "send_after">>;
type Outcome = "sent" | "retrying" | "failed" | "cancelled" | "busy";
type DateWithEmail = SavedReminderDate & { subscriber: { id: string; email: string } };

const FIRST_SEND_HOUR_UTC = 14;
const MINUTE_MS = 60 * 1000;
const RETRY_AFTER_MINUTES = [15, 30, 60, 120, 240, 480];
const STALE_SENDING_MS = 15 * MINUTE_MS;
const RESEND_KEY_LIFE_MS = 23 * 60 * MINUTE_MS;
const PAGE_SIZE = 500;
const BATCH_SIZE = 200;
const RUN_LIMIT_MS = 25 * 1000;

function dueFilter(today: string) {
  const targets = REMINDER_TIMINGS.flatMap(({ daysBefore, latest }) =>
    Array.from({ length: daysBefore - latest + 1 }, (_, index) => addDays(today, latest + index))
  );
  const days = targets.flatMap((target) => {
    const [year, month, day] = target.split("-").map(Number);
    return month === 2 && day === 28 && !isLeapYear(year) ? [[2, 28], [2, 29]] : [[month, day]];
  });
  const holidays = HOLIDAYS.filter((occasion) => targets.includes(nextHoliday(occasion, today)));
  return [
    ...days.map(([month, day]) => `and(month.eq.${month},day.eq.${day})`),
    ...(holidays.length ? [`occasion.in.(${holidays.join(",")})`] : []),
  ].join(",");
}

async function queueDueReminders(today: string) {
  const supabase = requireServiceClient();
  const filter = dueFilter(today);
  let after: string | null = null;
  for (;;) {
    let query = supabase
      .from("gift_reminder_dates")
      .select("id, occasion, month, day, label, confirmed_at")
      .not("confirmed_at", "is", null)
      .or(filter)
      .order("id")
      .limit(PAGE_SIZE);
    if (after) query = query.gt("id", after);
    const { data, error } = await query.returns<SavedReminderDate[]>();
    if (error) throw new Error(`Due gift reminders: ${error.message}`);
    const rows = data.flatMap((date) => {
      const due = dueReminder(date, date.confirmed_at!, today);
      return due ? [{ date_id: date.id, occurs_on: due.occursOn, days_before: due.daysBefore }] : [];
    });
    if (rows.length) {
      const { error: failure } = await supabase
        .from("gift_reminder_emails")
        .upsert(rows, { onConflict: "date_id,occurs_on,days_before", ignoreDuplicates: true });
      if (failure) throw new Error(`Queue gift reminders: ${failure.message}`);
    }
    if (data.length < PAGE_SIZE) return;
    after = data[data.length - 1].id;
  }
}

async function updateEmail(id: string, update: EmailUpdate) {
  const { error } = await requireServiceClient()
    .from("gift_reminder_emails")
    .update({ ...update, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(`Gift reminder update: ${error.message}`);
}

async function claim(row: EmailRow) {
  const { data, error } = await requireServiceClient()
    .from("gift_reminder_emails")
    .update({ status: "sending", attempts: row.attempts + 1, updated_at: new Date().toISOString() })
    .eq("id", row.id)
    .eq("status", row.status)
    .eq("updated_at", row.updated_at)
    .select("id");
  if (error) throw new Error(`Gift reminder claim: ${error.message}`);
  return data.length > 0;
}

async function loadDate(id: string): Promise<DateWithEmail | null> {
  const { data, error } = await requireServiceClient()
    .from("gift_reminder_dates")
    .select("id, occasion, month, day, label, confirmed_at, subscriber:gift_reminder_subscribers(id, email)")
    .eq("id", id)
    .returns<DateWithEmail[]>()
    .maybeSingle();
  if (error) throw new Error(`Gift reminder date: ${error.message}`);
  return data as DateWithEmail | null;
}

function skipReason(row: EmailRow, date: DateWithEmail, today: string) {
  const latest = REMINDER_TIMINGS.find(({ daysBefore }) => daysBefore === row.days_before)!.latest;
  if (daysBetween(today, row.occurs_on) < latest) return "Too late to send";
  return nextOccurrence(date, today) === row.occurs_on ? null : "The date was changed";
}

async function deliver(row: EmailRow, date: DateWithEmail, today: string, giftCards: boolean) {
  const { data, error } = await getResend().emails.send(
    {
      from: emailFrom(),
      to: date.subscriber.email,
      replyTo: emailReplyTo(),
      ...renderGiftReminder({
        date,
        occursOn: row.occurs_on,
        daysLeft: daysBetween(today, row.occurs_on),
        early: row.days_before === REMINDER_TIMINGS[0].daysBefore,
        giftCards,
        manageUrl: remindersPageUrl(date.subscriber.id),
      }),
      headers: stopRemindersHeaders(date.subscriber.id),
    },
    { idempotencyKey: `gift-reminder/${row.id}` }
  );
  if (error) throw new Error(error.message);
  return data?.id ?? null;
}

async function processEmail(row: EmailRow, today: string, giftCards: boolean): Promise<Outcome> {
  if (!(await claim(row))) return "busy";
  const date = await loadDate(row.date_id);
  if (!date) return "cancelled";
  const skipped =
    skipReason(row, date, today) ?? ((await isAddressBlocked(date.subscriber.email)) ? "Address is blocked" : null);
  if (skipped) {
    await updateEmail(row.id, { status: "cancelled", error: skipped });
    return "cancelled";
  }
  if (row.attempts > 0 && Date.now() - Date.parse(row.created_at) > RESEND_KEY_LIFE_MS) {
    await updateEmail(row.id, { status: "failed", error: row.error ?? "Sending was interrupted. The email may have arrived." });
    return "failed";
  }

  let resendId: string | null;
  try {
    resendId = await deliver(row, date, today, giftCards);
  } catch (failure) {
    await reportEmailFailure("gift_reminder", failure);
    const message = (failure instanceof Error ? failure.message : String(failure)).slice(0, 500);
    const delay = RETRY_AFTER_MINUTES[row.attempts];
    if (delay === undefined) {
      await updateEmail(row.id, { status: "failed", error: message });
      return "failed";
    }
    await updateEmail(row.id, {
      status: "scheduled",
      error: message,
      send_after: new Date(Date.now() + delay * MINUTE_MS).toISOString(),
    });
    return "retrying";
  }
  await updateEmail(row.id, { status: "sent", error: null, resend_id: resendId, sent_at: new Date().toISOString() });
  return "sent";
}

export async function processGiftReminders() {
  const counts: Record<Outcome, number> = { sent: 0, retrying: 0, failed: 0, cancelled: 0, busy: 0 };
  const supabase = requireServiceClient();
  const { error: cleanFailure } = await supabase.rpc("clean_gift_reminders");
  if (cleanFailure) throw new Error(`clean_gift_reminders: ${cleanFailure.message}`);

  const started = Date.now();
  if (new Date(started).getUTCHours() < FIRST_SEND_HOUR_UTC) return counts;
  if (!hasReminderSecret() || !(await getReminderSwitch()).enabled) return counts;

  const today = utcDay(started);
  await queueDueReminders(today);
  const { data, error } = await supabase
    .from("gift_reminder_emails")
    .select("*")
    .lte("send_after", new Date().toISOString())
    .or(`status.eq.scheduled,and(status.eq.sending,updated_at.lt.${new Date(started - STALE_SENDING_MS).toISOString()})`)
    .order("send_after", { ascending: true })
    .limit(BATCH_SIZE)
    .returns<EmailRow[]>();
  if (error) throw new Error(`Due gift reminder emails: ${error.message}`);

  const giftCards = await giftCardsPromoted();
  for (const row of data) {
    if (Date.now() - started > RUN_LIMIT_MS) break;
    try {
      counts[await processEmail(row, today, giftCards)] += 1;
    } catch (failure) {
      console.error("[gift-reminders] email run failed", row.id, failure instanceof Error ? failure.message : failure);
      await captureServerError(failure, "gift_reminders", { emailId: row.id });
      counts.retrying += 1;
    }
  }
  return counts;
}
