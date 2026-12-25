import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { readJsonBody } from "@/lib/api/imageInput";
import { enforceRateLimits, ipRule, isSameOriginRequest } from "@/lib/api/rateLimit";
import { withErrorCapture } from "@/lib/observability/server";
import { findReferralLink } from "@/lib/referrals/links";
import { claimReferralOffer } from "@/lib/referrals/offers";
import { referralsOpen } from "@/lib/referrals/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 4 * 1024;
const DAY_SEC = 24 * 60 * 60;

const claimSchema = z.object({
  code: z.string().max(20),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
});

function refuse(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

async function handleClaim(request: Request) {
  if (!isSameOriginRequest(request)) return refuse("Forbidden", 403);
  const limited = await enforceRateLimits([
    ipRule(request, "referral-claim", 5, 15 * 60, "Too many tries. Please wait a few minutes and try again."),
    ipRule(request, "referral-claim-daily", 20, DAY_SEC, "Too many tries today. Please try again tomorrow."),
  ]);
  if (limited) return limited;

  const parsed = await readJsonBody<{ website?: unknown }>(request, MAX_BODY_BYTES);
  if (parsed.response) return parsed.response;
  if (typeof parsed.data?.website === "string" && parsed.data.website.trim()) {
    return NextResponse.json({ ok: true });
  }
  const input = claimSchema.safeParse(parsed.data);
  if (!input.success) return refuse("Please enter a valid email address.", 400);
  const { code, email } = input.data;

  if (!(await referralsOpen())) return refuse("This offer has ended.", 410);
  const link = await findReferralLink(code);
  if (!link) return refuse("This link isn't valid. Ask your friend for a new one.", 404);

  const emailKey = createHash("sha256").update(email).digest("hex").slice(0, 32);
  const emailLimited = await enforceRateLimits([
    {
      key: `referral-claim:email:${emailKey}`,
      limit: 3,
      windowSec: DAY_SEC,
      message: "We've already emailed this address today. Check your inbox and spam folder.",
    },
  ]);
  if (emailLimited) return emailLimited;

  if ((await claimReferralOffer(link.id, email)) === "failed") {
    return refuse("We couldn't send your code right now. Please try again in a few minutes.", 502);
  }
  return NextResponse.json({ ok: true });
}

export const POST = withErrorCapture("referrals", handleClaim);
