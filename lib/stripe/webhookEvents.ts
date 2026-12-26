import { resolveClaim, completeEvent, releaseEvent } from "@/lib/api/webhookEvents";
import { requireServiceClient } from "@/lib/supabase/storage";

export async function claimStripeEvent(
  eventId: string,
  type: string
) {
  const supabase = requireServiceClient();

  const { data: inserted, error: insertError } = await supabase
    .from("stripe_events")
    .upsert({ id: eventId, type }, { onConflict: "id", ignoreDuplicates: true })
    .select("id");

  if (insertError) throw new Error(`claimStripeEvent: ${insertError.message}`);
  return resolveClaim("stripe_events", eventId, !!inserted?.length);
}

export const completeStripeEvent = (id: string) => completeEvent("stripe_events", id);
export const releaseStripeEvent = (id: string) => releaseEvent("stripe_events", id);
