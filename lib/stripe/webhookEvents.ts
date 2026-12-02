import { requireServiceClient } from "@/lib/supabase/storage";

const STALE_CLAIM_MS = 10 * 60 * 1000;

type EventClaim = "claimed" | "duplicate" | "in_progress";

export async function claimStripeEvent(
  eventId: string,
  type: string
): Promise<EventClaim> {
  const supabase = requireServiceClient();

  const { data: inserted, error: insertError } = await supabase
    .from("stripe_events")
    .upsert({ id: eventId, type }, { onConflict: "id", ignoreDuplicates: true })
    .select("id");

  if (insertError) throw new Error(`claimStripeEvent: ${insertError.message}`);
  if (inserted && inserted.length > 0) return "claimed";

  const { data: existing, error: selectError } = await supabase
    .from("stripe_events")
    .select("processed_at, received_at")
    .eq("id", eventId)
    .single();

  if (selectError) throw new Error(`claimStripeEvent: ${selectError.message}`);
  if (existing.processed_at) return "duplicate";

  const staleBefore = new Date(Date.now() - STALE_CLAIM_MS).toISOString();
  const { data: reclaimed, error: reclaimError } = await supabase
    .from("stripe_events")
    .update({ received_at: new Date().toISOString() })
    .eq("id", eventId)
    .is("processed_at", null)
    .lt("received_at", staleBefore)
    .select("id");

  if (reclaimError) throw new Error(`claimStripeEvent: ${reclaimError.message}`);
  return reclaimed && reclaimed.length > 0 ? "claimed" : "in_progress";
}

export async function completeStripeEvent(eventId: string): Promise<void> {
  const supabase = requireServiceClient();
  const { error } = await supabase
    .from("stripe_events")
    .update({ processed_at: new Date().toISOString() })
    .eq("id", eventId);
  if (error) console.error("[stripe-webhook] completeStripeEvent failed", eventId, error.message);
}

export async function releaseStripeEvent(eventId: string): Promise<void> {
  const supabase = requireServiceClient();
  const { error } = await supabase
    .from("stripe_events")
    .delete()
    .eq("id", eventId)
    .is("processed_at", null);
  if (error) console.error("[stripe-webhook] releaseStripeEvent failed", eventId, error.message);
}
