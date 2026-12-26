import { NextResponse } from "next/server";
import { checkImageBuffer, imageError, readBodyWithLimit, rejectLargeBody } from "@/lib/api/imageInput";
import { enforceRateLimits, ipRule, isSameOriginRequest } from "@/lib/api/rateLimit";
import { captureServerError } from "@/lib/observability/server";
import { createSharedDesign, UnknownProductError } from "@/lib/sharedDesigns/designs";
import { SHARE_ARTWORK_MAX_BYTES } from "@/lib/sharedDesigns/path";
import { SharePictureError } from "@/lib/sharedDesigns/picture";
import { canShareDesigns } from "@/lib/sharedDesigns/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  return NextResponse.json({ available: await canShareDesigns() }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const limited = await enforceRateLimits([
    ipRule(request, "share-design", 10, 15 * 60, "Too many tries. Please wait a few minutes and try again."),
    ipRule(request, "share-design-daily", 40, 24 * 60 * 60, "Too many tries today. Please try again tomorrow."),
  ]);
  if (limited) return limited;
  if (!(await canShareDesigns())) {
    return NextResponse.json({ error: "Sharing isn't available right now." }, { status: 403 });
  }

  const productSlug = new URL(request.url).searchParams.get("product") ?? "";
  if (!/^[a-z0-9-]{1,120}$/.test(productSlug)) {
    return NextResponse.json({ error: "Unknown product." }, { status: 400 });
  }
  const tooLarge = rejectLargeBody(request, SHARE_ARTWORK_MAX_BYTES);
  if (tooLarge) return tooLarge;
  const body = await readBodyWithLimit(request, SHARE_ARTWORK_MAX_BYTES);
  if (!body) return NextResponse.json({ error: "This artwork is too large to share." }, { status: 413 });
  const image = checkImageBuffer(body, SHARE_ARTWORK_MAX_BYTES, ["image/png"]);
  if (!image.ok) return imageError(image);

  try {
    return NextResponse.json(await createSharedDesign(image.buffer, productSlug), { headers: NO_STORE });
  } catch (error) {
    if (error instanceof SharePictureError || error instanceof UnknownProductError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("[shared-designs] create failed:", error);
    await captureServerError(error, "shared_designs", { step: "create" });
    return NextResponse.json({ error: "We couldn't make your link. Please try again." }, { status: 500 });
  }
}
