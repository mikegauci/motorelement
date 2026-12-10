import { requireServiceClient } from "@/lib/supabase/storage";

export type GenerationKind =
  | "car"
  | "car_tweak"
  | "background_text"
  | "background_image"
  | "background_tweak"
  | "car_tags";

type GenerationJobStatus = "queued" | "completed" | "failed" | "cancelled";

export const FAL_PRICE_USD: Record<string, number> = {
  "openai/gpt-image-2/edit": 0.061,
  "fal-ai/nano-banana-2/edit": 0.08,
  "fal-ai/nano-banana-2": 0.08,
  "fal-ai/gemini-3-pro-image-preview/edit": 0.15,
  "openrouter/router/vision": 0.0005,
};

export const GENERATION_KIND_LABELS: Record<GenerationKind, string> = {
  car: "Car illustration",
  car_tweak: "Car tweak",
  background_text: "Background (text)",
  background_image: "Background (photo)",
  background_tweak: "Background tweak",
  car_tags: "Car tagging",
};

export async function recordGenerationJob(job: {
  requestId: string | undefined;
  endpointId: string;
  kind: GenerationKind;
  admin: boolean;
  costUsd?: number;
  status?: GenerationJobStatus;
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
