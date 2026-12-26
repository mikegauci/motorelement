import { captureServerError } from "@/lib/observability/server";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { CreatorRow } from "./creators";

const AUTOMATED =
  /(?<!cu)bot|crawl|spider|slurp|facebookexternalhit|facebookcatalog|meta-external|whatsapp|preview|embed|headless|lighthouse|pingdom|monitor|scan|fetch|https?:\/\//i;

export function isPersonsBrowser(headers: Headers): boolean {
  const agent = headers.get("user-agent") ?? "";
  return agent.startsWith("Mozilla/") && !AUTOMATED.test(agent);
}

export function isPersonsClick(request: Request): boolean {
  if (request.method !== "GET") return false;
  const { headers } = request;
  if (/prefetch|prerender|preview/i.test(`${headers.get("sec-purpose")} ${headers.get("purpose")} ${headers.get("x-moz")}`)) return false;
  return isPersonsBrowser(headers);
}

export async function recordClick(creatorId: string): Promise<void> {
  try {
    const { error } = await requireServiceClient().rpc("record_creator_click", { p_creator_id: creatorId });
    if (error) throw new Error(`Creator click: ${error.message}`);
  } catch (error) {
    await captureServerError(error, "creators", { step: "click" }).catch(() => undefined);
  }
}

export interface CreatorClicks {
  recent: number;
  total: number;
  since: string;
}

export async function creatorClicks(creator: Pick<CreatorRow, "id" | "created_at">): Promise<CreatorClicks> {
  const db = requireServiceClient();
  const [totals, settings] = await Promise.all([
    db.rpc("creator_click_totals", { p_creator_id: creator.id }),
    db.from("creator_settings").select("clicks_since").eq("id", 1).single(),
  ]);
  if (totals.error) throw new Error(`Creator clicks: ${totals.error.message}`);
  if (settings.error) throw new Error(`Creator clicks start: ${settings.error.message}`);
  const joined = new Date(creator.created_at).toISOString().slice(0, 10);
  const [{ recent, total }] = totals.data;
  return { recent, total, since: joined > settings.data.clicks_since ? joined : settings.data.clicks_since };
}
