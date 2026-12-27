import { NextResponse } from "next/server";
import { enforceRateLimits, ipRule, isSameOriginRequest } from "@/lib/api/rateLimit";
import { verifyReviewToken } from "@/lib/marketing/orderLinks";
import { MAX_REVIEW_PHOTO_BYTES, submitOrderReview } from "@/lib/reviews/submitReview";
import { captureServerError, withErrorCapture } from "@/lib/observability/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = MAX_REVIEW_PHOTO_BYTES + 64 * 1024;
const RATE_LIMIT = 10;
const RATE_WINDOW_SEC = 15 * 60;

const STATUS_BY_ERROR = {
  invalid: 400,
  photo: 400,
  not_found: 404,
  not_eligible: 409,
  already_reviewed: 409,
  failed: 500,
} as const;

async function handleReview(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const limited = await enforceRateLimits([
    ipRule(request, "review", RATE_LIMIT, RATE_WINDOW_SEC, "Too many attempts. Please try again later."),
  ]);
  if (limited) return limited;

  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Photos can be up to 4 MB." }, { status: 413 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid form" }, { status: 400 });
  }

  const token = verifyReviewToken(form.get("token"));
  if (!token) {
    return NextResponse.json({ error: "This review link has expired or is invalid." }, { status: 401 });
  }

  const photo = form.get("photo");
  try {
    const result = await submitOrderReview({
      orderId: token.orderId,
      rating: form.get("rating"),
      body: form.get("body"),
      name: form.get("name"),
      photo: photo instanceof File ? photo : null,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.message, reason: result.error }, { status: STATUS_BY_ERROR[result.error] });
    }
    return NextResponse.json({
      ok: true,
      code: result.code
        ? {
            code: result.code.code,
            percentOff: result.code.percentOff,
            expiresAt: result.code.expiresAt.toISOString(),
          }
        : null,
    });
  } catch (error) {
    console.error("[reviews] submit failed", error);
    await captureServerError(error, "route", { step: "review_submit" });
    return NextResponse.json({ error: "We couldn't save your review. Please try again." }, { status: 500 });
  }
}

export const POST = withErrorCapture("route", handleReview);
