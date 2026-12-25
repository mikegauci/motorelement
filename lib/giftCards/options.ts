export const GIFT_CARD_AMOUNTS = [2500, 5000, 7500, 10000];
export const MIN_GIFT_CARD_CENTS = 1000;
export const MAX_GIFT_CARD_CENTS = 25000;
export const MAX_NAME_LENGTH = 80;
export const MAX_MESSAGE_LENGTH = 500;
export const MAX_DAYS_AHEAD = 365;
export const SEND_TIME = "9 AM US Eastern Time";
export const GIFT_CARDS_PATH = "/gift-cards";
export const GIFT_CARD_BALANCE_PATH = "/gift-cards/balance";
export const GIFT_CARD_PRINT_PATH = "/gift-cards/print";

const EASTERN_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const LONG_DAY = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  year: "numeric",
  month: "long",
  day: "numeric",
});

export function easternDay(daysAhead = 0, now = Date.now()) {
  const day = new Date(`${EASTERN_DAY.format(now)}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + daysAhead);
  return day.toISOString().slice(0, 10);
}

export function formatDay(day: string) {
  return LONG_DAY.format(new Date(`${day}T00:00:00Z`));
}

export function formatGiftValue(cents: number) {
  return `$${cents % 100 === 0 ? cents / 100 : (cents / 100).toFixed(2)}`;
}

export function purchaseReference(purchaseNumber: number) {
  return `GC-${purchaseNumber}`;
}
