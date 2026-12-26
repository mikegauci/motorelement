import { requireServiceClient } from "@/lib/supabase/storage";

type Queue = "gift_card_emails" | "gift_reminder_emails";
type Job = { id: string; attempts: number; status: string; updated_at: string };
export type DeliveryOutcome = "sent" | "retrying" | "failed" | "cancelled" | "busy";

const MINUTE = 60_000;
const RETRY_MINUTES = [15, 30, 60, 120, 240, 480];
export const STALE_SENDING_MS = 15 * MINUTE;
export const DELIVERY_BATCH = 200;

export function nextRetry(attempts: number) {
  const delay = RETRY_MINUTES[attempts];
  return delay === undefined ? null : new Date(Date.now() + delay * MINUTE).toISOString();
}

// Resend remembers keys for 24 hours. Leave an hour for clock drift and transit.
// Use the earliest possible send time, never a later retry's updated_at.
export function retryExpired(attempts: number, earliest: number) {
  return attempts > RETRY_MINUTES.length ||
    (attempts > 0 && (!Number.isFinite(earliest) || Date.now() - earliest >= 23 * 60 * MINUTE));
}

export async function claimDelivery(table: Queue, row: Job) {
  const { data, error } = await requireServiceClient()
    .from(table)
    .update({ status: "sending", attempts: row.attempts + 1, updated_at: new Date().toISOString() })
    .eq("id", row.id)
    .eq("status", row.status)
    .eq("updated_at", row.updated_at)
    .select("id");
  if (error) throw new Error(`${table} claim: ${error.message}`);
  return data.length > 0;
}
