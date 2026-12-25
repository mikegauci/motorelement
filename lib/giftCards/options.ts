export const GIFT_CARD_AMOUNTS = [2500, 5000, 7500, 10000];
export const MIN_GIFT_CARD_CENTS = 1000;
export const MAX_GIFT_CARD_CENTS = 25000;
export const MAX_NAME_LENGTH = 80;
export const MAX_MESSAGE_LENGTH = 500;
const MAX_DAYS_AHEAD = 365;
export const GIFT_CARDS_PATH = "/gift-cards";
export const GIFT_CARD_BALANCE_PATH = "/gift-cards/balance";
export const GIFT_CARD_PRINT_PATH = "/gift-cards/print";

export function formatDay(day: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" }).format(
    new Date(`${day}T00:00:00Z`)
  );
}

export function lastSendTime(now = Date.now()) {
  return new Date(now + MAX_DAYS_AHEAD * 24 * 60 * 60 * 1000);
}

export function isTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function formatSendTime(at: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(at));
}

export function purchaseSendTime(purchase: { deliver_at: string | null; deliver_timezone: string | null }) {
  return purchase.deliver_at && purchase.deliver_timezone
    ? formatSendTime(purchase.deliver_at, purchase.deliver_timezone)
    : null;
}

export function formatGiftValue(cents: number) {
  return `$${cents % 100 === 0 ? cents / 100 : (cents / 100).toFixed(2)}`;
}

export function purchaseReference(purchaseNumber: number) {
  return `GC-${purchaseNumber}`;
}
