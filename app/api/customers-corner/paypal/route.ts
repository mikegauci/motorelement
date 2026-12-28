import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/api/imageInput";
import { enforceRateLimits, ipRule, isSameOriginRequest } from "@/lib/api/rateLimit";
import { confirmOwnerPaypal } from "@/lib/customersCorner/ownerPaypal";
import { withErrorCapture } from "@/lib/observability/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 1024;

function refuse(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

async function handleConfirm(request: Request) {
  if (!isSameOriginRequest(request)) return refuse("Forbidden", 403);
  const limited = await enforceRateLimits([
    ipRule(request, "corner-paypal", 20, 15 * 60, "Too many tries. Please wait a few minutes and try again."),
  ]);
  if (limited) return limited;
  const parsed = await readJsonBody<{ token?: unknown }>(request, MAX_BODY_BYTES);
  if (parsed.response) return parsed.response;
  if (!(await confirmOwnerPaypal(parsed.data?.token))) {
    return refuse("This link was already used or has expired.", 410);
  }
  return NextResponse.json({ ok: true });
}

export const POST = withErrorCapture("customers_corner", handleConfirm);
