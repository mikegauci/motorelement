import { cookies } from "next/headers";
import { atListPrice, lineSavingsCents, orderTotal, usesOwnerLink, type PricedLine } from "@/lib/checkout/pricing";
import { SAVED_CODE_COOKIE, normalizeSavedCode } from "@/lib/conversion/savedCode";
import { hasPaidWebOrder } from "@/lib/conversion/signup";
import { creatorIdForPromotion } from "@/lib/creators/creators";
import { referralCodeProblem } from "@/lib/referrals/offers";
import { shippingCents, type ShippingCountry, type ShippingMethod } from "@/lib/shop/shipping";
import { findCheckoutPromotion, promotionDiscount, type CheckoutPromotion } from "@/lib/stripe/checkoutCode";
import { isStripeTestMode } from "@/lib/stripe/client";
import { requireServiceClient } from "@/lib/supabase/storage";
import { availableBalance, callGiftCardFunction, isExpired, type GiftCardRow } from "./balance";
import { planGiftCardPayment, type GiftCardPlan, type GiftCardQuote, type GiftCardQuoteCard } from "./cart";
import type { GiftCardWallet } from "./wallet";

export interface PricedGiftCardOrder {
  quote: GiftCardQuote;
  lines: PricedLine[];
  plan: GiftCardPlan;
  cardIds: string[];
  promotion: CheckoutPromotion | null;
  discountError: string | null;
  creatorId: string | null;
}

interface OwnHolds {
  byCard: Map<string, number>;
  promotionCodeId: string | null;
}

async function ownHolds(orderId: string | undefined): Promise<OwnHolds> {
  const none = { byCard: new Map<string, number>(), promotionCodeId: null };
  if (!orderId) return none;
  const db = requireServiceClient();
  const { data: order, error } = await db
    .from("orders")
    .select("status, promotion_code_id")
    .eq("id", orderId)
    .maybeSingle();
  if (error) throw new Error(`Gift card order lookup: ${error.message}`);
  if (order?.status !== "pending") return none;
  const holds = await db
    .from("gift_card_holds")
    .select("gift_card_id, amount")
    .eq("order_id", orderId)
    .eq("status", "held");
  if (holds.error) throw new Error(`Gift card holds: ${holds.error.message}`);
  if (holds.data.length === 0) return none;
  const byCard = new Map<string, number>();
  for (const hold of holds.data) byCard.set(hold.gift_card_id, (byCard.get(hold.gift_card_id) ?? 0) + hold.amount);
  return { byCard, promotionCodeId: order.promotion_code_id };
}

export async function cardProblem(card: GiftCardRow, available: number): Promise<string | null> {
  if (card.status !== "active") return "This card is no longer active. Contact us if you need help.";
  if (isExpired(card)) return "This credit has expired.";
  const testCard = await callGiftCardFunction<boolean>("is_test_gift_card", { p_card_id: card.id });
  if (testCard !== isStripeTestMode()) return "This card can't be used here.";
  if (available > 0) return null;
  return card.held > 0
    ? "This balance is being used in another checkout. Finish that one, or try again in 30 minutes."
    : "This card has no balance left.";
}

async function loadCards(ids: string[], own: OwnHolds): Promise<GiftCardQuoteCard[]> {
  const { data, error } = await requireServiceClient().from("gift_cards").select("*").in("id", ids);
  if (error) throw new Error(`Gift card lookup failed: ${error.message}`);
  const cards = await Promise.all(
    data.map(async (card) => {
      const available = availableBalance(card) + (own.byCard.get(card.id) ?? 0);
      return {
        id: card.id,
        last4: card.code_last4,
        kind: card.kind as GiftCardQuoteCard["kind"],
        available,
        expiresAt: card.expires_at,
        problem: await cardProblem(card, available),
      };
    })
  );
  return cards.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

interface Discount {
  code: string | null;
  amount: number;
  promotion: CheckoutPromotion | null;
  note: string | null;
  error: string | null;
  needsEmail: boolean;
  creatorId: string | null;
}

async function resolveDiscount(lines: PricedLine[], wallet: GiftCardWallet, own: OwnHolds): Promise<Discount> {
  const code =
    wallet.code === undefined ? normalizeSavedCode((await cookies()).get(SAVED_CODE_COOKIE)?.value) : wallet.code;
  const none = { code, amount: 0, promotion: null, note: null, error: null, needsEmail: false, creatorId: null };
  if (!code) return none;
  const refuse = (error: string) => ({ ...none, note: error, error });

  const promotion = await findCheckoutPromotion(code);
  if (!promotion) return refuse("That discount code isn't valid.");
  if (promotion.usesLeft !== null) {
    const used = await callGiftCardFunction<number>("promotion_code_uses", { p_promotion_code_id: promotion.id });
    if (used - (own.promotionCodeId === promotion.id ? 1 : 0) >= promotion.usesLeft) {
      return refuse("That discount code has already been used.");
    }
  }

  const savings = lineSavingsCents(lines);
  const fullPrice = orderTotal(lines) + savings;
  if (fullPrice < promotion.minimumAmount) {
    return refuse(`That discount code needs at least ${money(promotion.minimumAmount)} of products.`);
  }
  const amount = promotionDiscount(promotion, fullPrice);
  const creatorId = promotion.creator ? await creatorIdForPromotion(promotion.id) : null;
  if (amount <= savings) {
    return { ...none, creatorId, note: usesOwnerLink(lines) ? "The design link you used saves more, so this code isn't used on this order." : "Your bundle saves more, so this code isn't used on this order." };
  }
  if (promotion.firstOrder) {
    if (!wallet.email) {
      return { ...none, note: "This code is for a first order. Enter your email to use it.", needsEmail: true };
    }
    if (await hasPaidWebOrder(wallet.email)) {
      return refuse("This code is only for a first order, and this email has ordered before.");
    }
    const referralProblem = promotion.referral ? await referralCodeProblem(promotion.id, wallet.email) : null;
    if (referralProblem) return { ...none, note: referralProblem, needsEmail: true };
  }
  return {
    ...none,
    code: promotion.code,
    amount,
    promotion,
    creatorId,
    note: savings > 0 ? "Saves more than the discount you had, so it replaces that discount." : null,
  };
}

export async function priceGiftCardOrder(
  pricedLines: PricedLine[],
  shippingMethod: ShippingMethod,
  shippingCountry: ShippingCountry,
  wallet: GiftCardWallet
): Promise<PricedGiftCardOrder> {
  const own = await ownHolds(wallet.orderId);
  const [cards, discount] = await Promise.all([
    loadCards(wallet.cards, own),
    resolveDiscount(pricedLines, wallet, own),
  ]);
  const lines = discount.promotion ? atListPrice(pricedLines) : pricedLines;
  const usable = cards.filter((card) => !card.problem);
  const subtotal = orderTotal(lines);
  const shipping = shippingCents(shippingMethod, shippingCountry);
  const plan = planGiftCardPayment({
    items: subtotal - discount.amount,
    shipping,
    available: usable.reduce((sum, card) => sum + card.available, 0),
  });
  return {
    lines,
    plan,
    cardIds: usable.map((card) => card.id),
    promotion: discount.promotion,
    discountError: discount.error,
    creatorId: discount.creatorId,
    quote: {
      cards,
      subtotal,
      discount: discount.promotion ? { code: discount.promotion.code, amount: discount.amount } : null,
      discountCode: discount.code,
      discountNote: discount.note,
      needsEmail: discount.needsEmail,
      email: discount.promotion?.firstOrder ? wallet.email ?? null : null,
      shipping,
      giftCardAmount: plan.amount,
      due: plan.due,
    },
  };
}
