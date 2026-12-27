import { requireServiceClient } from "@/lib/supabase/storage";

const STALE_CLAIM_MS = 10 * 60 * 1000;
type EventTable = "stripe_events" | "printify_events";
type EventClaim = "claimed" | "duplicate" | "in_progress";

// Each provider inserts its own event shape. Only unfinished, stale claims can be reclaimed.
export async function resolveClaim(table: EventTable, id: string, inserted: boolean): Promise<EventClaim> {
  if (inserted) return "claimed";
  const db = requireServiceClient();
  const existing = await db.from(table).select("processed_at").eq("id", id).single();
  if (existing.error) throw new Error(`${table} lookup: ${existing.error.message}`);
  if (existing.data.processed_at) return "duplicate";

  const { data, error } = await db.from(table)
    .update({ received_at: new Date().toISOString() })
    .eq("id", id)
    .is("processed_at", null)
    .lt("received_at", new Date(Date.now() - STALE_CLAIM_MS).toISOString())
    .select("id");
  if (error) throw new Error(`${table} reclaim: ${error.message}`);
  return data.length ? "claimed" : "in_progress";
}

export async function completeEvent(table: EventTable, id: string) {
  const { error } = await requireServiceClient().from(table)
    .update({ processed_at: new Date().toISOString() }).eq("id", id);
  if (error) console.error(`[${table}] completion failed`, id, error.message);
}

export async function releaseEvent(table: EventTable, id: string) {
  const { error } = await requireServiceClient().from(table).delete().eq("id", id).is("processed_at", null);
  if (error) console.error(`[${table}] release failed`, id, error.message);
}
