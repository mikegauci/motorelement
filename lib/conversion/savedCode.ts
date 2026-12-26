import { isCreatorCode } from "@/lib/creators/codes";

export const SAVED_CODE_COOKIE = "me_promo_code";
export const SAVED_CODE_PARAM = "code";
const SAVED_CODE_MAX_AGE_SEC = 60 * 24 * 60 * 60;

const SAVED_CODE_PATTERN = /^(WELCOME|THANKS|BACK|FRIEND)-[A-HJ-NP-Z2-9]{6}$/;

export function savedCodeFromLink(value: string | null | undefined): string | null {
  const code = value?.trim().toUpperCase() ?? "";
  return SAVED_CODE_PATTERN.test(code) ? code : null;
}

export function normalizeSavedCode(value: string | null | undefined): string | null {
  const code = value?.trim().toUpperCase() ?? "";
  return SAVED_CODE_PATTERN.test(code) || isCreatorCode(code) ? code : null;
}

export function savedCodeCookieOptions(expires?: Date) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    ...(expires ? { expires } : { maxAge: SAVED_CODE_MAX_AGE_SEC }),
  };
}

export function codeBeatsBundle({
  bundleSavingsCents,
  discountedSubtotalCents,
  percentOff,
}: {
  bundleSavingsCents: number;
  discountedSubtotalCents: number;
  percentOff: number;
}) {
  if (bundleSavingsCents <= 0) return true;
  const fullPriceSubtotal = discountedSubtotalCents + bundleSavingsCents;
  return Math.round((fullPriceSubtotal * percentOff) / 100) > bundleSavingsCents;
}

export interface SavedCodeState {
  code: string;
  percentOff: number;
  expiresAt: string | null;
}
