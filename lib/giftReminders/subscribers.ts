import { emailFrom, emailReplyTo } from "@/lib/email/layout";
import { getResend, reportEmailFailure } from "@/lib/email/resend";
import { renderReminderConfirmation } from "@/lib/email/templates/giftReminderEmails";
import { normalizeEmail } from "@/lib/marketing/suppression";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Tables } from "@/types/supabase";
import type { ReminderDate } from "./dates";
import { remindersPageUrl } from "./links";

export type SavedReminderDate = ReminderDate & Pick<Tables<"gift_reminder_dates">, "id" | "confirmed_at">;

interface ReminderSubscriber {
  id: string;
  email: string;
  created_at: string;
  dates: SavedReminderDate[];
}

const COLUMNS =
  "id, email, created_at, dates:gift_reminder_dates(id, occasion, month, day, label, confirmed_at)";

type SaveResult = "ok" | "not_found" | "too_many_dates" | "duplicate";

export async function isAddressBlocked(email: string) {
  const { data, error } = await requireServiceClient()
    .from("marketing_suppressions")
    .select("reason")
    .eq("email", normalizeEmail(email))
    .maybeSingle();
  if (error) throw new Error(`Gift reminder suppression: ${error.message}`);
  return Boolean(data && data.reason !== "unsubscribed");
}

export async function requestReminders(email: string, dates: ReminderDate[]): Promise<"sent" | "failed"> {
  if (await isAddressBlocked(email)) return "sent";
  const { data, error } = await requireServiceClient().rpc("request_gift_reminders", { p_email: email, p_dates: dates });
  if (error) throw new Error(`request_gift_reminders: ${error.message}`);
  const { id, pending } = data as { id: string; pending: number };
  try {
    const { error: failure } = await getResend().emails.send({
      from: emailFrom(),
      to: email,
      replyTo: emailReplyTo(),
      ...renderReminderConfirmation({ url: remindersPageUrl(id), pending: pending > 0 }),
    });
    if (failure) throw new Error(failure.message);
    return "sent";
  } catch (failure) {
    await reportEmailFailure("gift_reminder_confirmation", failure);
    return "failed";
  }
}

export async function getReminderSubscriber(id: string): Promise<ReminderSubscriber | null> {
  const { data, error } = await requireServiceClient()
    .from("gift_reminder_subscribers")
    .select(COLUMNS)
    .eq("id", id)
    .returns<ReminderSubscriber[]>()
    .maybeSingle();
  if (error) throw new Error(`Gift reminder subscriber: ${error.message}`);
  return data as ReminderSubscriber | null;
}

export async function getRemindersByEmail(email: string) {
  const { data, error } = await requireServiceClient()
    .from("gift_reminder_subscribers")
    .select(COLUMNS)
    .eq("email", normalizeEmail(email))
    .returns<ReminderSubscriber[]>()
    .maybeSingle();
  return { data: data as ReminderSubscriber | null, error: error?.message ?? null };
}

function saveResult(error: { code: string; message: string } | null): SaveResult {
  if (!error) return "ok";
  if (error.code === "23505") return "duplicate";
  if (error.message === "not_found" || error.message === "too_many_dates") return error.message;
  throw new Error(`Gift reminder save: ${error.message}`);
}

export async function confirmReminders(subscriberId: string) {
  const { error } = await requireServiceClient().rpc("confirm_gift_reminders", { p_subscriber_id: subscriberId });
  return saveResult(error);
}

export async function saveReminder(subscriberId: string, id: string | null, date: ReminderDate) {
  const { error } = await requireServiceClient().rpc("save_gift_reminder", {
    p_subscriber_id: subscriberId,
    p_id: id,
    p_occasion: date.occasion,
    p_month: date.month,
    p_day: date.day,
    p_label: date.label,
  });
  return saveResult(error);
}

export async function removeReminder(subscriberId: string, id: string) {
  const { error } = await requireServiceClient().rpc("remove_gift_reminder", {
    p_subscriber_id: subscriberId,
    p_id: id,
  });
  return saveResult(error);
}

export async function stopReminders(subscriberId: string) {
  const { error } = await requireServiceClient().from("gift_reminder_subscribers").delete().eq("id", subscriberId);
  if (error) throw new Error(`Gift reminder stop: ${error.message}`);
}

export async function eraseRemindersByEmail(email: string): Promise<boolean> {
  const { data, error } = await requireServiceClient()
    .from("gift_reminder_subscribers")
    .delete()
    .eq("email", normalizeEmail(email))
    .select("id");
  if (error) throw new Error(`Gift reminder erase: ${error.message}`);
  return data.length > 0;
}
