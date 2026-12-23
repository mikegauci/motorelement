import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isAdminUser } from "@/lib/auth/roles";
import { ADMIN_PATH_HEADER } from "@/lib/auth/staff";
import { captureEdgeError } from "@/lib/observability/edge";
import {
  SAVED_CODE_COOKIE,
  SAVED_CODE_PARAM,
  normalizeSavedCode,
  savedCodeCookieOptions,
} from "@/lib/conversion/savedCode";
import {
  MARKDOWN_HOME_PATH,
  isKnownPath,
  markdownNotFound,
  prefersMarkdown,
} from "@/lib/seo/markdownNegotiation";

export async function proxy(request: NextRequest) {
  try {
    return await guardRequest(request);
  } catch (error) {
    await captureEdgeError(error, {
      method: request.method,
      path: request.nextUrl.pathname,
    });
    throw error;
  }
}

function captureSavedCode(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  if (request.method !== "GET" || !searchParams.has(SAVED_CODE_PARAM)) return null;
  if (pathname.startsWith("/api/") || pathname === "/admin" || pathname.startsWith("/admin/")) {
    return null;
  }
  const code = normalizeSavedCode(searchParams.get(SAVED_CODE_PARAM));
  if (!code) return null;
  const cleanUrl = request.nextUrl.clone();
  cleanUrl.searchParams.delete(SAVED_CODE_PARAM);
  const response = NextResponse.redirect(cleanUrl);
  response.cookies.set(SAVED_CODE_COOKIE, code, savedCodeCookieOptions());
  return response;
}

function negotiateMarkdown(request: NextRequest) {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  if (!prefersMarkdown(request.headers.get("accept"))) return null;
  const { pathname, origin } = request.nextUrl;
  if (pathname === "/") {
    const markdownUrl = request.nextUrl.clone();
    markdownUrl.pathname = MARKDOWN_HOME_PATH;
    return NextResponse.rewrite(markdownUrl);
  }
  if (!isKnownPath(pathname)) return markdownNotFound(origin, pathname);
  return null;
}

function stripTrailingSlash(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname.length < 2 || !pathname.endsWith("/")) return null;
  const url = new URL(request.url);
  url.pathname = pathname.replace(/\/+$/, "") || "/";
  return NextResponse.redirect(url, 308);
}

async function guardRequest(request: NextRequest) {
  const trailingSlashRedirect = stripTrailingSlash(request);
  if (trailingSlashRedirect) return trailingSlashRedirect;

  const savedCodeRedirect = captureSavedCode(request);
  if (savedCodeRedirect) return savedCodeRedirect;

  const markdownResponse = negotiateMarkdown(request);
  if (markdownResponse) return markdownResponse;

  request.headers.set(ADMIN_PATH_HEADER, request.nextUrl.pathname);
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const { pathname } = request.nextUrl;
  const isAdminPath = pathname === "/admin" || pathname.startsWith("/admin/");
  const isAccountPath =
    pathname === "/account" || pathname.startsWith("/account/");

  if (isAdminPath || isAccountPath) {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/login";
      loginUrl.search = "";
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }

    if (isAdminPath && !isAdminUser(user)) {
      const homeUrl = request.nextUrl.clone();
      homeUrl.pathname = "/";
      homeUrl.search = "";
      return NextResponse.redirect(homeUrl);
    }
  }

  return supabaseResponse;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|m-relay).*)"],
};
