import { NextResponse } from "next/server";
import { z } from "zod";
import { readJsonBody } from "@/lib/api/imageInput";
import { enforceRateLimits, ipRule, isSameOriginRequest } from "@/lib/api/rateLimit";
import { provenEmail } from "@/lib/creators/session";
import { choosePayout } from "@/lib/customersCorner/ownerPaypal";
import { withErrorCapture } from "@/lib/observability/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const choiceSchema = z.discriminatedUnion("method", [
  z.object({ method: z.literal("credit") }),
  z.object({
    method: z.literal("paypal"),
    paypalEmail: z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid PayPal email.")),
  }),
]);

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

async function handleChoice(request: Request) {
  if (!isSameOriginRequest(request)) return refuse("Forbidden", 403);
  const limited = await enforceRateLimits([
    ipRule(request, "corner-payout", 10, 15 * 60, "Too many tries. Please wait a few minutes and try again."),
  ]);
  if (limited) return limited;
  const email = await provenEmail();
  if (!email) return refuse("Sign in with the link we email you to change how you're paid.", 401);
  const body = await readJsonBody<unknown>(request, 1024);
  if (body.response) return body.response;
  const input = choiceSchema.safeParse(body.data);
  if (!input.success) return refuse(input.error.issues[0].message, 400);

  const result = await choosePayout(email, input.data);
  if (result === "unknown") return refuse("We couldn't find your designs.", 404);
  if (result === "not_sent") return refuse("We couldn't send the confirmation email. Please try again.", 502);
  return NextResponse.json({ result });
}

export const POST = withErrorCapture("customers_corner", handleChoice);
