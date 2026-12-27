import { NextResponse } from "next/server";
import { z } from "zod";
import { readJsonBody } from "@/lib/api/imageInput";
import { enforceRateLimits, ipRule, isSameOriginRequest } from "@/lib/api/rateLimit";
import { isPersonsBrowser } from "@/lib/creators/clicks";
import { captureServerError } from "@/lib/observability/server";
import {
  countSharedDesign,
  recolorOwnSharedDesign,
  removeAccountSharedDesign,
  removeOwnSharedDesign,
} from "@/lib/sharedDesigns/designs";
import { isSharedDesignToken, isSharedTheme, SHARED_DESIGN_KEY_HEADER } from "@/lib/sharedDesigns/path";
import { SharePictureError } from "@/lib/sharedDesigns/picture";
import { canShareDesigns } from "@/lib/sharedDesigns/settings";
import { readArtworkUpload } from "@/lib/sharedDesigns/upload";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Context = { params: Promise<{ token: string }> };

const eventSchema = z.object({ event: z.enum(["share", "visit", "make_yours"]) });

export async function POST(request: Request, { params }: Context) {
  const { token } = await params;
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!isSharedDesignToken(token) || !isPersonsBrowser(request.headers)) return new NextResponse(null, { status: 204 });
  const limited = await enforceRateLimits([ipRule(request, "shared-design-event", 60, 15 * 60)]);
  if (limited) return limited;
  const body = await readJsonBody(request, 1024);
  if (body.response) return body.response;
  const parsed = eventSchema.safeParse(body.data);
  if (!parsed.success) return NextResponse.json({ error: "Unknown event" }, { status: 400 });
  await countSharedDesign(token, parsed.data.event).catch((error) =>
    captureServerError(error, "shared_designs", { step: "count" })
  );
  return new NextResponse(null, { status: 204 });
}

export async function PUT(request: Request, { params }: Context) {
  const { token } = await params;
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const limited = await enforceRateLimits([
    ipRule(request, "shared-design-color", 40, 15 * 60, "Too many tries. Please wait a few minutes and try again."),
  ]);
  if (limited) return limited;
  if (!(await canShareDesigns())) {
    return NextResponse.json({ error: "Sharing isn't available right now." }, { status: 403 });
  }
  const theme = new URL(request.url).searchParams.get("theme");
  if (!isSharedTheme(theme)) return NextResponse.json({ error: "Unknown color." }, { status: 400 });
  const upload = await readArtworkUpload(request);
  if (upload.response) return upload.response;
  try {
    const changed = await recolorOwnSharedDesign(token, request.headers.get(SHARED_DESIGN_KEY_HEADER), upload.artwork, theme);
    return changed
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ error: "This link can't be changed from here." }, { status: 404 });
  } catch (error) {
    if (error instanceof SharePictureError) return NextResponse.json({ error: error.message }, { status: 400 });
    await captureServerError(error, "shared_designs", { step: "color" });
    return NextResponse.json({ error: "We couldn't change the color. Please try again." }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: Context) {
  const { token } = await params;
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const limited = await enforceRateLimits([ipRule(request, "shared-design-remove", 20, 15 * 60)]);
  if (limited) return limited;
  try {
    const removed =
      (await removeOwnSharedDesign(token, request.headers.get(SHARED_DESIGN_KEY_HEADER))) ||
      (await removeAccountSharedDesign(token));
    return removed
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ error: "This link can't be removed from here." }, { status: 404 });
  } catch (error) {
    await captureServerError(error, "shared_designs", { step: "remove" });
    return NextResponse.json({ error: "We couldn't remove the link. Please try again." }, { status: 500 });
  }
}
