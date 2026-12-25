export const MAX_CARDS_PER_ORDER = 5;
const MIN_CARD_PAYMENT_CENTS = 100;

export interface GiftCardQuoteCard {
  id: string;
  last4: string;
  kind: "gift_card" | "store_credit";
  available: number;
  expiresAt: string | null;
  problem: string | null;
}

export interface GiftCardQuote {
  cards: GiftCardQuoteCard[];
  subtotal: number;
  discount: { code: string; amount: number } | null;
  discountCode: string | null;
  discountNote: string | null;
  needsEmail: boolean;
  email: string | null;
  shipping: number;
  giftCardAmount: number;
  due: number;
}

export interface GiftCardPlan {
  amount: number;
  onItems: number;
  onShipping: number;
  due: number;
}

export function planGiftCardPayment(input: {
  items: number;
  shipping: number;
  available: number;
}): GiftCardPlan {
  const total = input.items + input.shipping;
  let amount = Math.min(input.available, total);
  const left = total - amount;
  if (left > 0 && left < MIN_CARD_PAYMENT_CENTS) amount = Math.max(0, total - MIN_CARD_PAYMENT_CENTS);
  const onItems = Math.min(amount, input.items);
  return { amount, onItems, onShipping: amount - onItems, due: total - amount };
}
