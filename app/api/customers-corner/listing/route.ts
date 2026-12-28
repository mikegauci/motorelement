import { NextResponse } from "next/server";
import { z } from "zod";
import { readJsonBody } from "@/lib/api/imageInput";
import { enforceRateLimits, ipRule, isSameOriginRequest } from "@/lib/api/rateLimit";
import { listingDetailsSchema } from "@/lib/customersCorner/details";
import {
  OwnerListingError,
  sessionEmail,
  startListingCheckout,
  takeDownOwnDesign,
} from "@/lib/customersCorner/ownerDesigns";
import { LISTING_TYPES } from "@/lib/customersCorner/path";
import { listedTeePrice } from "@/lib/customersCorner/products";
import { cornerAccess } from "@/lib/customersCorner/settings";
import { captureServerError } from "@/lib/observability/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const SIGN_IN = "Your sign-in ran out. Sign in again to carry on.";

const checkoutSchema = z.object({
  itemId: z.uuid(),
  types: z.array(z.enum(LISTING_TYPES)).min(1).max(LISTING_TYPES.length),
  agreed: z.literal(true),
  details: listingDetailsSchema.omit({ product_types: true }).nullable(),
});

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status, headers: NO_STORE });

async function guard(request: Request) {
  if (!isSameOriginRequest(request)) return refuse("Forbidden", 403);
  return enforceRateLimits([
    ipRule(request, "corner-listing", 20, 15 * 60, "Too many tries. Please wait a few minutes and try again."),
  ]);
}

export async function GET() {
  if ((await cornerAccess()) === "closed") return NextResponse.json({ available: false }, { headers: NO_STORE });
  const teePrice = await listedTeePrice().catch((error) => {
    console.error("[customers-corner] tee price unavailable", error);
    return null;
  });
  return NextResponse.json({ available: true, teePrice }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  const blocked = await guard(request);
  if (blocked) return blocked;
  if ((await cornerAccess()) === "closed") return refuse("Customer's Corner isn't taking new designs right now.", 403);
  const email = await sessionEmail();
  if (!email) return refuse(SIGN_IN, 401);

  const body = await readJsonBody(request, 4096);
  if (body.response) return body.response;
  const input = checkoutSchema.safeParse(body.data);
  if (!input.success) return refuse(input.error.issues[0].message, 400);
  const { itemId, types, details } = input.data;

  try {
    const origin = request.headers.get("origin") ?? new URL(request.url).origin;
    const url = await startListingCheckout(email, itemId, [...new Set(types)], details, origin);
    return NextResponse.json({ url }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof OwnerListingError) return refuse(error.message, 400);
    console.error("[customers-corner] listing checkout failed", error);
    await captureServerError(error, "customers_corner", { step: "account_checkout" });
    return refuse("We couldn't start the payment. Please try again.", 500);
  }
}

export async function DELETE(request: Request) {
  const blocked = await guard(request);
  if (blocked) return blocked;
  const email = await sessionEmail();
  if (!email) return refuse(SIGN_IN, 401);

  const body = await readJsonBody(request, 1024);
  if (body.response) return body.response;
  const input = z.object({ listingId: z.uuid() }).safeParse(body.data);
  if (!input.success) return refuse("We couldn't find this design.", 400);

  try {
    if (!(await takeDownOwnDesign(email, input.data.listingId))) return refuse("We couldn't find this design.", 404);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    console.error("[customers-corner] owner take-down failed", error);
    await captureServerError(error, "customers_corner", { step: "owner_take_down" });
    return refuse("We couldn't take this design down. Please try again.", 500);
  }
}
