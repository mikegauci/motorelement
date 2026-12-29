import { isCronRequest } from "@/lib/api/cron";
import { recordRateLimitHit } from "@/lib/api/rateLimit";
import { research } from "@/lib/blog/generate";
import { createCovers } from "@/lib/blog/cover";
import { fillCovers, fillWeek, weekOf, type CoverRow } from "@/lib/blog/weekly";
import { withBlogCosts } from "@/lib/generation/jobs";
import { requireServiceClient } from "@/lib/supabase/storage";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!isCronRequest(request))
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (process.env.VERCEL_ENV !== "production")
    return Response.json({ error: "Production only" }, { status: 403 });
  if (!process.env.OPENAI_API_KEY)
    return Response.json({ error: "Missing OPENAI_API_KEY" }, { status: 503 });

  const deadline = Date.now() + 280000;
  const now = new Date();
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

  const result = await fillWeek(data, now, {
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
    research: (topic, costRef) =>
      withBlogCosts(costRef, () => research(topic)),
    save: async (row, costRef) => {
      const { error } = await db
        .from("blog_posts")
        .insert({ ...row, cost_ref: costRef });
      if (error) throw error;
    },
  });
  if (result.failed.length)
    console.error("[blog-drafts] Missing slots", result.failed);

  const drafts = await db
    .from("blog_posts")
    .select("slug, content, weekly_slot, publish_at, updated_at, cost_ref")
    .like("weekly_slot", weekOf(now) + "/%")
    .is("publish_at", null);
  if (drafts.error)
    return Response.json(
      { ...result, error: "Unable to read drafts for images" },
      { status: 500 },
    );
  const missingImages = await fillCovers(
    drafts.data as unknown as CoverRow[],
    now,
    {
      claim: async (slot) =>
        (
          await recordRateLimitHit({
            key: "budget:blog-image:" + slot,
            limit: 1,
            windowSec: 900,
          })
        ).ok,
      create: async (story, count, costRef) => {
        try {
          return await withBlogCosts(costRef, () =>
            createCovers({ story, count, deadline }),
          );
        } catch (e) {
          console.error(
            "[blog-drafts] image",
            e instanceof Error ? e.message : "Unknown error",
          );
          throw e;
        }
      },
      save: async (row, content) => {
        const { data: saved, error: failed } = await db
          .from("blog_posts")
          .update({ content, updated_at: new Date().toISOString() })
          .eq("slug", row.slug)
          .eq("updated_at", row.updated_at)
          .is("publish_at", null)
          .select("slug")
          .maybeSingle();
        if (failed || !saved) throw new Error("Draft changed while drawing");
      },
    },
  );
  if (missingImages.length)
    console.error("[blog-drafts] Missing images", missingImages);
  return Response.json(
    { ...result, missingImages },
    { status: result.failed.length || missingImages.length ? 502 : 200 },
  );
}
