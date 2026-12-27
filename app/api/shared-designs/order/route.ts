import { NextResponse } from "next/server";
import { z } from "zod";
import { readJsonBody } from "@/lib/api/imageInput";
import { enforceRateLimits, ipRule, isSameOriginRequest } from "@/lib/api/rateLimit";
import { captureServerError } from "@/lib/observability/server";
import { friendOfferPath } from "@/lib/sharedDesigns/friendOffer";
import { orderFor } from "@/lib/sharedDesigns/orderAccess";
import { NotShareableError, shareOrderItem } from "@/lib/sharedDesigns/orderDesigns";
import { SHARE_THEMES } from "@/lib/sharedDesigns/path";
import { SharePictureError } from "@/lib/sharedDesigns/picture";
import { canShareDesigns } from "@/lib/sharedDesigns/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const inputSchema = z.object({
  itemId: z.uuid(),
  theme: z.enum(SHARE_THEMES).optional(),
  access: z.discriminatedUnion("via", [
    z.object({
      via: z.literal("order"),
      sessionId: z.string().regex(/^(cs_(test|live)_[A-Za-z0-9]{10,200}|offer_[a-f0-9]{64})$/),
    }),
    z.object({ via: z.literal("email"), token: z.string().max(200) }),
    z.object({ via: z.literal("account") }),
  ]),
});

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return refuse("Forbidden", 403);
  const limited = await enforceRateLimits([
    ipRule(request, "share-order", 40, 15 * 60, "Too many tries. Please wait a few minutes and try again."),
  ]);
  if (limited) return limited;
  if (!(await canShareDesigns())) return refuse("Sharing isn't available right now.", 403);

  const body = await readJsonBody(request, 2048);
  if (body.response) return body.response;
  const input = inputSchema.safeParse(body.data);
  if (!input.success) return refuse("This artwork can't be shared.", 400);
  const { itemId, access, theme } = input.data;

  try {
    const order = await orderFor(access, itemId);
    if (!order) return refuse("This artwork can't be shared.", 404);
    const link = await shareOrderItem(order, itemId, access.via, theme);
    const offer = await friendOfferPath({ customerId: order.customerId, orderId: order.id });
    return NextResponse.json({ ...link, offer: offer !== null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof NotShareableError || error instanceof SharePictureError) return refuse(error.message, 400);
    console.error("[shared-designs] order share failed:", error);
    await captureServerError(error, "shared_designs", { step: "create_from_order" });
    return refuse("We couldn't make your link. Please try again.", 500);
  }
}
