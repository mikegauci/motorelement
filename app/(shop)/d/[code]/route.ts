import { NextResponse } from "next/server";
import { savedCodeCookieOptions } from "@/lib/conversion/savedCode";
import { findOwnerLink } from "@/lib/customersCorner/ownerLink";
import { CORNER_PATH, listingPath } from "@/lib/customersCorner/path";
import { OWNER_LINK_COOKIE, OWNER_LINK_DAYS } from "@/lib/customersCorner/terms";
import { captureServerError } from "@/lib/observability/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LINK_MS = OWNER_LINK_DAYS * 24 * 60 * 60 * 1000;

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const link = await findOwnerLink((await params).code).catch(async (error) => {
    await captureServerError(error, "customers_corner", { step: "link" });
    return null;
  });
  const response = NextResponse.redirect(new URL(link ? listingPath(link) : CORNER_PATH, request.url));
  response.headers.set("Cache-Control", "no-store");
  if (link) response.cookies.set(OWNER_LINK_COOKIE, link.code, savedCodeCookieOptions(new Date(Date.now() + LINK_MS)));
  return response;
}
