import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { createPkcePair, etsyAuthorizeUrl, isEtsyConfigured } from "@/lib/etsy/client";

export const runtime = "nodejs";

const ETSY_OAUTH_COOKIE = "etsy_oauth";

export async function GET(request: Request) {
  const auth = await requireAdminApi();
  if (auth.response) return auth.response;
  const origin = new URL(request.url).origin;
  if (!isEtsyConfigured()) {
    return NextResponse.redirect(`${origin}/admin/studio?etsy=not_configured`);
  }
  const { verifier, challenge, state } = createPkcePair();
  const response = NextResponse.redirect(
    etsyAuthorizeUrl(`${origin}/api/admin/etsy/callback`, state, challenge)
  );
  response.cookies.set(ETSY_OAUTH_COOKIE, `${state}.${verifier}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/admin/etsy",
    maxAge: 600,
  });
  return response;
}
