import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  SAVED_CODE_COOKIE,
  normalizeSavedCode,
  savedCodeCookieOptions,
  type SavedCodeState,
} from "@/lib/conversion/savedCode";
import { findSavedPromotion } from "@/lib/stripe/savedCode";
import { enforceRateLimits, ipRule, isSameOriginRequest } from "@/lib/api/rateLimit";
import { readJsonBody } from "@/lib/api/imageInput";
import { isCreatorCode } from "@/lib/creators/codes";
import { creatorsPromoted } from "@/lib/creators/settings";
import { CREATOR_LINK_DAYS } from "@/lib/creators/terms";
import { captureServerError } from "@/lib/observability/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_LIMIT = 120;
const RATE_WINDOW_SEC = 15 * 60;
const MAX_BODY_BYTES = 1024;
const NO_STORE = { "Cache-Control": "no-store" };

async function reply(saved: SavedCodeState | null) {
  return NextResponse.json({ saved, creatorCodes: await creatorsPromoted() }, { headers: NO_STORE });
}

async function cleared() {
  const response = await reply(null);
  response.cookies.delete(SAVED_CODE_COOKIE);
  return response;
}

export async function GET(request: Request) {
  const stored = (await cookies()).get(SAVED_CODE_COOKIE)?.value;
  if (!stored) return reply(null);
  const code = normalizeSavedCode(stored);
  if (!code) return cleared();

  const limited = await enforceRateLimits([
    ipRule(request, "saved-code", RATE_LIMIT, RATE_WINDOW_SEC),
  ]);
  if (limited) return limited;

  let promotion;
  try {
    promotion = await findSavedPromotion(code);
  } catch (error) {
    await captureServerError(error, "checkout", { step: "saved_code_lookup" });
    return reply(null);
  }
  if (!promotion) return cleared();

  const saved: SavedCodeState = {
    code: promotion.code,
    percentOff: promotion.percentOff,
    expiresAt: promotion.expiresAt?.toISOString() ?? null,
  };
  const response = await reply(saved);
  if (promotion.expiresAt) {
    response.cookies.set(
      SAVED_CODE_COOKIE,
      promotion.code,
      savedCodeCookieOptions(promotion.expiresAt)
    );
  }
  return response;
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const limited = await enforceRateLimits([
    ipRule(request, "creator-code", 20, RATE_WINDOW_SEC, "Too many tries. Please wait a few minutes."),
  ]);
  if (limited) return limited;
  const parsed = await readJsonBody<{ code?: unknown }>(request, MAX_BODY_BYTES);
  if (parsed.response) return parsed.response;
  const code = typeof parsed.data?.code === "string" ? parsed.data.code.trim().toUpperCase() : "";

  let promotion;
  try {
    promotion = isCreatorCode(code) ? await findSavedPromotion(code) : null;
  } catch (error) {
    await captureServerError(error, "creators", { step: "enter_code" });
    return NextResponse.json({ error: "We couldn't check that code. Please try again." }, { status: 502 });
  }
  if (!promotion?.creator) {
    return NextResponse.json(
      { error: "That isn't a creator code we know. Other discount codes go on the payment page." },
      { status: 404 }
    );
  }
  const response = await reply({ code: promotion.code, percentOff: promotion.percentOff, expiresAt: null });
  response.cookies.set(
    SAVED_CODE_COOKIE,
    promotion.code,
    savedCodeCookieOptions(new Date(Date.now() + CREATOR_LINK_DAYS * 24 * 60 * 60 * 1000))
  );
  return response;
}

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return cleared();
}
