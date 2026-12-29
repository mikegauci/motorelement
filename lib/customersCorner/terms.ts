import { CORNER_PATH } from "./path";

export const OWNER_LINK_PERCENT = 10;
export const OWNER_LINK_DAYS = 30;
export const OWNER_LINK_COOKIE = "me_corner_link";
export const OWNER_PAYABLE_DAYS = 30;
export const OWNER_MINIMUM_PAYOUT_CENTS = 2500;
export const OWNER_MINIMUM_PAYOUT = `$${OWNER_MINIMUM_PAYOUT_CENTS / 100}`;
export const OWNER_PAYPAL_PATH = `${CORNER_PATH}/paypal`;
export const OWNER_PAYPAL_LINK_DAYS = 7;
export const OWNER_PAYOUTS_PATH = "/admin/customers-corner/payouts";

const LINK_CODE = /^[a-z0-9]{10}$/;

export function ownerLinkPath(code: string) {
  return `/d/${code}`;
}

export function normaliseLinkCode(value: unknown): string | null {
  const code = typeof value === "string" ? value.trim().toLowerCase() : "";
  return LINK_CODE.test(code) ? code : null;
}
