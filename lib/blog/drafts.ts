import { isCronRequest } from "@/lib/api/cron";
import { recordRateLimitHit } from "@/lib/api/rateLimit";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Article } from "./model";
import { weekOf, type CoverRow } from "./weekly";

export function refuseCron(request: Request): Response | null {
  if (!isCronRequest(request))
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (process.env.VERCEL_ENV !== "production")
    return Response.json({ error: "Production only" }, { status: 403 });
  if (!process.env.OPENAI_API_KEY)
    return Response.json({ error: "Missing OPENAI_API_KEY" }, { status: 503 });
  return null;
}

export async function weeklyRows(date: Date): Promise<CoverRow[]> {
  const { data, error } = await requireServiceClient()
    .from("blog_posts")
    .select("slug, content, weekly_slot, publish_at, updated_at, cost_ref")
    .like("weekly_slot", weekOf(date) + "/%")
    .is("publish_at", null);
  if (error) throw new Error("Unable to read drafts");
  return data as unknown as CoverRow[];
}

export async function claimDraft(job: string, key: string) {
  const { ok } = await recordRateLimitHit({
    key: `budget:${job}:${key}`,
    limit: 1,
    windowSec: 900,
  });
  return ok;
}

export class DraftSaveError extends Error {}

export async function saveDraft(
  row: Pick<CoverRow, "slug" | "updated_at">,
  content: Article,
  figuresPending?: number,
) {
  const { data, error } = await requireServiceClient()
    .from("blog_posts")
    .update({
      content,
      ...(figuresPending !== undefined && { figures_pending: figuresPending }),
      updated_at: new Date(
        Math.max(Date.now(), Date.parse(row.updated_at) + 1),
      ).toISOString(),
    })
    .eq("slug", row.slug)
    .eq("updated_at", row.updated_at)
    .is("publish_at", null)
    .select("slug")
    .maybeSingle();
  if (error) throw new DraftSaveError("The draft could not be saved.");
  if (!data)
    throw new DraftSaveError(
      "The draft changed during generation. Review it before continuing.",
    );
}

export async function logged<T>(job: string, work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (e) {
    console.error(
      `[${job}]`,
      e instanceof Error ? e.message : "Unknown error",
    );
    throw e;
  }
}

export function draftReport(job: string, missing: string[]) {
  if (missing.length) console.error(`[${job}] Missing images`, missing);
  return Response.json({ missing }, { status: missing.length ? 502 : 200 });
}
