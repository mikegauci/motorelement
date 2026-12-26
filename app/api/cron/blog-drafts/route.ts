import { recordRateLimitHit } from "@/lib/api/rateLimit";
import { research } from "@/lib/blog/generate";
import { fillWeek } from "@/lib/blog/weekly";
import { requireServiceClient } from "@/lib/supabase/storage";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== "Bearer " + secret)
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (process.env.VERCEL_ENV !== "production")
    return Response.json({ error: "Production only" }, { status: 403 });
  if (!process.env.OPENAI_API_KEY)
    return Response.json({ error: "Missing OPENAI_API_KEY" }, { status: 503 });

  const db = requireServiceClient();
  const { data, error } = await db
    .from("blog_posts")
    .select("slug, title:content->>title, weekly_slot")
    .order("updated_at", { ascending: false });
  if (error)
    return Response.json(
      { error: "Unable to check existing posts" },
      { status: 500 },
    );

  const result = await fillWeek(data, new Date(), {
    claim: async (slot) => {
      // Suppress concurrent deliveries before any paid search. The unique slot
      // also guards the insert if the job is retried after this lease expires.
      const hit = await recordRateLimitHit({
        key: "budget:blog:" + slot,
        limit: 1,
        windowSec: 900,
      });
      return hit.ok;
    },
    research,
    save: async (row) => {
      const { error } = await db.from("blog_posts").insert(row);
      if (error) throw error;
    },
  });
  if (result.failed.length)
    console.error("[blog-drafts] Missing slots", result.failed);
  return Response.json(result, { status: result.failed.length ? 502 : 200 });
}
