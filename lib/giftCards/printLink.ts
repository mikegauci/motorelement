import { timingSafeEqual } from "node:crypto";
import { siteUrl } from "@/lib/email/layout";
import { hasGiftCardSecret, signGiftCardLink } from "./codes";
import { GIFT_CARD_PRINT_PATH } from "./options";

export function giftCardPrintUrl(purchaseId: string) {
  return `${siteUrl()}${GIFT_CARD_PRINT_PATH}?t=${purchaseId}.${signGiftCardLink(purchaseId)}`;
}

export function verifyPrintToken(token: unknown): string | null {
  if (typeof token !== "string" || token.length > 100 || !hasGiftCardSecret()) return null;
  const [purchaseId, signature, extra] = token.split(".");
  if (!signature || extra !== undefined || !/^[0-9a-f-]{36}$/.test(purchaseId)) return null;
  const expected = Buffer.from(signGiftCardLink(purchaseId));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given) ? purchaseId : null;
}
