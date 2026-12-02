import { requireServiceClient } from "@/lib/supabase/storage";

const STALE_CLAIM_MS = 10 * 60 * 1000;

type EventClaim = "claimed" | "duplicate" | "in_progress";

export async function claimPrintifyEvent(event: {
  id: string;
  type: string;
  printifyOrderId: string;
  createdAt: string | null;
}): Promise<EventClaim> {
  const supabase = requireServiceClient();

  const { data: inserted, error: insertError } = await supabase
    .from("printify_events")
    .upsert(
      {
        id: event.id,
        type: event.type,
        printify_order_id: event.printifyOrderId,
        event_created_at: event.createdAt,
      },
      { onConflict: "id", ignoreDuplicates: true }
    )
    .select("id");

  if (insertError) throw new Error(`claimPrintifyEvent: ${insertError.message}`);
  if (inserted && inserted.length > 0) return "claimed";

  const { data: existing, error: selectError } = await supabase
    .from("printify_events")
    .select("processed_at")
    .eq("id", event.id)
    .single();

  if (selectError) throw new Error(`claimPrintifyEvent: ${selectError.message}`);
  if (existing.processed_at) return "duplicate";

  const staleBefore = new Date(Date.now() - STALE_CLAIM_MS).toISOString();
  const { data: reclaimed, error: reclaimError } = await supabase
    .from("printify_events")
    .update({ received_at: new Date().toISOString() })
    .eq("id", event.id)
    .is("processed_at", null)
    .lt("received_at", staleBefore)
    .select("id");

  if (reclaimError) throw new Error(`claimPrintifyEvent: ${reclaimError.message}`);
  return reclaimed && reclaimed.length > 0 ? "claimed" : "in_progress";
}

export async function completePrintifyEvent(eventId: string): Promise<void> {
  const supabase = requireServiceClient();
  const { error } = await supabase
    .from("printify_events")
    .update({ processed_at: new Date().toISOString() })
    .eq("id", eventId);
  if (error) console.error("[printify-webhook] completePrintifyEvent failed", eventId, error.message);
}

export async function releasePrintifyEvent(eventId: string): Promise<void> {
  const supabase = requireServiceClient();
  const { error } = await supabase
    .from("printify_events")
    .delete()
    .eq("id", eventId)
    .is("processed_at", null);
  if (error) console.error("[printify-webhook] releasePrintifyEvent failed", eventId, error.message);
}
