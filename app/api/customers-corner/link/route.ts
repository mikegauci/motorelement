import { NextResponse } from "next/server";
import { enforceRateLimits, ipRule, isSameOriginRequest } from "@/lib/api/rateLimit";
import { linkedSlugs, savedOwnerLink } from "@/lib/customersCorner/ownerLink";
import { OWNER_LINK_COOKIE, OWNER_LINK_PERCENT } from "@/lib/customersCorner/terms";
import { withErrorCapture } from "@/lib/observability/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const MAX_SLUGS = 20;
const MAX_SLUG_LENGTH = 120;

async function handleGet(request: Request) {
  const limited = await enforceRateLimits([ipRule(request, "corner-link", 240, 15 * 60)]);
  if (limited) return limited;
  const slugs = new URL(request.url).searchParams
    .getAll("slug")
    .filter((slug) => slug.length <= MAX_SLUG_LENGTH)
    .slice(0, MAX_SLUGS);
  const link = await savedOwnerLink();
  const covered = link ? await linkedSlugs(link, slugs) : [];
  return NextResponse.json(
    { link: link && covered.length > 0 ? { name: link.firstName, percent: OWNER_LINK_PERCENT, slugs: covered } : null },
    { headers: NO_STORE }
  );
}

async function handleDelete(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const response = NextResponse.json({ link: null }, { headers: NO_STORE });
  response.cookies.delete(OWNER_LINK_COOKIE);
  return response;
}

export const GET = withErrorCapture("customers_corner", handleGet);
export const DELETE = withErrorCapture("customers_corner", handleDelete);
