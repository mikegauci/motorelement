import { AsyncLocalStorage } from "node:async_hooks";
import type { GenerationKind } from "@/lib/generation/labels";
import { requireServiceClient } from "@/lib/supabase/storage";

type GenerationJobStatus = "queued" | "completed" | "failed" | "cancelled";

export const FAL_PRICE_USD: Record<string, number> = {
  "openai/gpt-image-2/edit": 0.061,
  "fal-ai/nano-banana-2/edit": 0.08,
  "fal-ai/nano-banana-2": 0.08,
  "fal-ai/gemini-3-pro-image-preview/edit": 0.15,
  "openrouter/router/vision": 0.0005,
};

const blogPost = new AsyncLocalStorage<string | null>();

export function withBlogCosts<T>(ref: string | null, work: () => Promise<T>) {
  return blogPost.run(ref, work);
}

export async function recordGenerationJob(job: {
  requestId: string | undefined;
  endpointId: string;
  kind: GenerationKind;
  admin: boolean;
  costUsd?: number;
  status?: GenerationJobStatus;
  provider?: "fal" | "openai";
}) {
  if (!job.requestId) return;
  try {
    const { error } = await requireServiceClient()
      .from("generation_jobs")
      .insert({
        fal_request_id: job.requestId,
        endpoint_id: job.endpointId,
        kind: job.kind,
        admin: job.admin,
        provider: job.provider ?? "fal",
        blog_ref: blogPost.getStore() ?? null,
        est_cost_usd: job.costUsd ?? FAL_PRICE_USD[job.endpointId] ?? 0,
        ...(job.status && job.status !== "queued"
          ? { status: job.status, finished_at: new Date().toISOString() }
          : {}),
      });
    if (error) console.error("[generation-jobs] insert failed:", error.message);
  } catch (error) {
    console.error(
      "[generation-jobs] insert failed:",
      error instanceof Error ? error.message : error
    );
  }
}

export async function finishGenerationJob(
  requestId: string,
  status: Exclude<GenerationJobStatus, "queued">
) {
  try {
    const { error } = await requireServiceClient()
      .from("generation_jobs")
      .update({ status, finished_at: new Date().toISOString() })
      .eq("fal_request_id", requestId)
      .eq("status", "queued");
    if (error) console.error("[generation-jobs] update failed:", error.message);
  } catch (error) {
    console.error(
      "[generation-jobs] update failed:",
      error instanceof Error ? error.message : error
    );
  }
}
