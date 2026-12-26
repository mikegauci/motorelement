import { NextResponse } from "next/server";
import { z } from "zod";
import { readJsonBody } from "@/lib/api/imageInput";
import { enforceRateLimits, ipRule, isSameOriginRequest } from "@/lib/api/rateLimit";
import { applicationSchema, submitApplication } from "@/lib/creators/apply";
import { creatorAccess } from "@/lib/creators/settings";
import { withErrorCapture } from "@/lib/observability/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 8 * 1024;

function refuse(error: string, status: number, fieldErrors?: Record<string, string[] | undefined>) {
  return NextResponse.json({ error, fieldErrors }, { status });
}

async function handleApply(request: Request) {
  if (!isSameOriginRequest(request)) return refuse("Forbidden", 403);
  const limited = await enforceRateLimits([
    ipRule(request, "creator-apply", 10, 15 * 60, "Too many tries. Please wait a few minutes and try again."),
    ipRule(request, "creator-apply-daily", 30, 24 * 60 * 60, "Too many tries today. Please try again tomorrow."),
  ]);
  if (limited) return limited;

  const parsed = await readJsonBody<{ website?: unknown }>(request, MAX_BODY_BYTES);
  if (parsed.response) return parsed.response;
  if (typeof parsed.data?.website === "string" && parsed.data.website.trim()) {
    return NextResponse.json({ ok: true });
  }
  if ((await creatorAccess()) === "closed") return refuse("Applications are closed.", 410);
  const input = applicationSchema.safeParse(parsed.data);
  if (!input.success) {
    return refuse("Check the highlighted fields.", 400, z.flattenError(input.error).fieldErrors);
  }
  const refusal = await submitApplication(input.data);
  if (refusal) return refuse("Check the highlighted fields.", 409, { [refusal.field]: [refusal.message] });
  return NextResponse.json({ ok: true });
}

export const POST = withErrorCapture("creators", handleApply);
