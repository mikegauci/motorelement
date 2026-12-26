import { resolveClaim, completeEvent, releaseEvent } from "@/lib/api/webhookEvents";
import { requireServiceClient } from "@/lib/supabase/storage";

export async function claimPrintifyEvent(event: {
  id: string;
  type: string;
  printifyOrderId: string;
  createdAt: string | null;
}) {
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
  return resolveClaim("printify_events", event.id, !!inserted?.length);
}

export const completePrintifyEvent = (id: string) => completeEvent("printify_events", id);
export const releasePrintifyEvent = (id: string) => releaseEvent("printify_events", id);
