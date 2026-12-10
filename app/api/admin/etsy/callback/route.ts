import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { completeEtsyConnection } from "@/lib/etsy/client";

export const runtime = "nodejs";

const ETSY_OAUTH_COOKIE = "etsy_oauth";

export async function GET(request: Request) {
  const auth = await requireAdminApi();
  if (auth.response) return auth.response;
  const url = new URL(request.url);
  const done = (status: string) => {
    const response = NextResponse.redirect(`${url.origin}/admin/studio?etsy=${status}`);
    response.cookies.set(ETSY_OAUTH_COOKIE, "", { path: "/api/admin/etsy", maxAge: 0 });
    return response;
  };

  const [state, verifier] = (cookies().get(ETSY_OAUTH_COOKIE)?.value ?? "").split(".");
  const code = url.searchParams.get("code");
  if (!state || !verifier || !code || url.searchParams.get("state") !== state) {
    return done("error");
  }
  try {
    await completeEtsyConnection(code, verifier, `${url.origin}/api/admin/etsy/callback`);
    return done("connected");
  } catch (error) {
    console.error("[etsy] connect failed:", error instanceof Error ? error.message : error);
    return done("error");
  }
}
