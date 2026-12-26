import { NextResponse } from "next/server";
import { SAVED_CODE_COOKIE, savedCodeCookieOptions } from "@/lib/conversion/savedCode";
import { findActiveCreatorCode } from "@/lib/creators/creators";
import { CREATOR_LINK_DAYS } from "@/lib/creators/terms";
import { captureServerError } from "@/lib/observability/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LINK_MS = CREATOR_LINK_DAYS * 24 * 60 * 60 * 1000;

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = await findActiveCreatorCode((await params).code).catch(async (error) => {
    await captureServerError(error, "creators", { step: "link" });
    return null;
  });
  const response = NextResponse.redirect(new URL("/", request.url));
  response.headers.set("Cache-Control", "no-store");
  if (code) response.cookies.set(SAVED_CODE_COOKIE, code, savedCodeCookieOptions(new Date(Date.now() + LINK_MS)));
  return response;
}
