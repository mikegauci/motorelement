import { paidPromotionUses } from "./checkoutCode";
import { getStripe, Stripe } from "./client";
import { isFirstOrderPromotion } from "./firstOrderCode";
import { isReviewRewardPromotion } from "./reviewRewardCode";
import { isRecoveryPromotion } from "./recoveryCode";
import { isCreatorPromotion } from "./creatorCode";
import { isReferralPromotion } from "./referralCode";

export interface Discount {
  id: string;
  code: string;
  active: boolean;
  couponId: string | null;
  couponName: string | null;
  percentOff: number | null;
  amountOff: number | null;
  currency: string | null;
  couponValid: boolean;
  timesRedeemed: number;
  maxRedemptions: number | null;
  expiresAt: string | null;
  firstTimeTransaction: boolean;
  minimumAmount: number | null;
  createdAt: string;
  livemode: boolean;
}

interface CreateDiscountInput {
  code: string;
  name?: string;
  kind: "percent" | "amount";
  percentOff?: number;
  amountOffCents?: number;
  expiresAt?: Date;
  maxRedemptions?: number;
  firstTimeTransaction: boolean;
  minimumAmountCents?: number;
  createdBy: string;
}

const MAX_LISTED = 300;

function isoFromUnix(value: number | null | undefined) {
  return value ? new Date(value * 1000).toISOString() : null;
}

function toDiscount(promotionCode: Stripe.PromotionCode): Discount {
  const coupon =
    promotionCode.promotion.coupon && typeof promotionCode.promotion.coupon === "object"
      ? promotionCode.promotion.coupon
      : null;
  return {
    id: promotionCode.id,
    code: promotionCode.code,
    active: promotionCode.active,
    couponId:
      typeof promotionCode.promotion.coupon === "string"
        ? promotionCode.promotion.coupon
        : coupon?.id ?? null,
    couponName: coupon?.name ?? null,
    percentOff: coupon?.percent_off ?? null,
    amountOff: coupon?.amount_off ?? null,
    currency: coupon?.currency ?? null,
    couponValid: coupon?.valid ?? true,
    timesRedeemed: promotionCode.times_redeemed,
    maxRedemptions: promotionCode.max_redemptions,
    expiresAt: isoFromUnix(promotionCode.expires_at),
    firstTimeTransaction: promotionCode.restrictions.first_time_transaction,
    minimumAmount: promotionCode.restrictions.minimum_amount,
    createdAt: new Date(promotionCode.created * 1000).toISOString(),
    livemode: promotionCode.livemode,
  };
}

export async function listDiscounts(): Promise<Discount[]> {
  const stripe = getStripe();
  const discounts: Discount[] = [];
  for await (const promotionCode of stripe.promotionCodes.list({
    limit: 100,
    expand: ["data.promotion.coupon"],
  })) {
    if (
      isFirstOrderPromotion(promotionCode) ||
      isRecoveryPromotion(promotionCode) ||
      isReferralPromotion(promotionCode) ||
      isCreatorPromotion(promotionCode) ||
      isReviewRewardPromotion(promotionCode)
    ) {
      continue;
    }
    discounts.push(toDiscount(promotionCode));
    if (discounts.length >= MAX_LISTED) break;
  }
  const giftCardOrderUses = await paidPromotionUses();
  return discounts.map((discount) => ({
    ...discount,
    timesRedeemed: discount.timesRedeemed + (giftCardOrderUses.get(discount.id) ?? 0),
  }));
}

export async function createDiscount(input: CreateDiscountInput): Promise<Discount> {
  const stripe = getStripe();
  const metadata = { created_by: input.createdBy, source: "motor_element_admin" };
  const coupon = await stripe.coupons.create({
    name: (input.name || input.code).slice(0, 40),
    duration: "once",
    metadata,
    ...(input.kind === "percent"
      ? { percent_off: input.percentOff }
      : { amount_off: input.amountOffCents, currency: "usd" }),
  });

  try {
    const promotionCode = await stripe.promotionCodes.create({
      promotion: { type: "coupon", coupon: coupon.id },
      code: input.code,
      metadata,
      ...(input.expiresAt && {
        expires_at: Math.floor(input.expiresAt.getTime() / 1000),
      }),
      ...(input.maxRedemptions && { max_redemptions: input.maxRedemptions }),
      restrictions: {
        first_time_transaction: input.firstTimeTransaction,
        ...(input.minimumAmountCents && {
          minimum_amount: input.minimumAmountCents,
          minimum_amount_currency: "usd",
        }),
      },
      expand: ["promotion.coupon"],
    });
    return toDiscount(promotionCode);
  } catch (error) {
    await stripe.coupons.del(coupon.id).catch(() => undefined);
    throw error;
  }
}

export async function setDiscountActive(id: string, active: boolean) {
  const stripe = getStripe();
  const promotionCode = await stripe.promotionCodes.update(id, {
    active,
    expand: ["promotion.coupon"],
  });
  return toDiscount(promotionCode);
}

export async function promotionCodeForSession(
  session: Stripe.Checkout.Session
): Promise<string | null> {
  const promotion = session.discounts?.find((discount) => discount.promotion_code)?.promotion_code;
  if (!promotion) return null;
  if (typeof promotion === "object") return promotion.code;
  try {
    const promotionCode = await getStripe().promotionCodes.retrieve(promotion);
    return promotionCode.code;
  } catch (error) {
    console.error(
      "[stripe] promotion code lookup failed:",
      error instanceof Error ? error.message : error
    );
    return promotion;
  }
}

export function stripeErrorMessage(error: unknown): string | null {
  if (error instanceof Stripe.errors.StripeError) return error.message;
  return null;
}
