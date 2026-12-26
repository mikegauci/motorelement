import { requireServiceClient } from "@/lib/supabase/storage";
import { getStripe, type Stripe } from "./client";
import { isCreatorPromotion } from "./creatorCode";
import { isReferralPromotion } from "./referralCode";

export interface CheckoutPromotion {
  id: string;
  code: string;
  percentOff: number | null;
  amountOff: number | null;
  minimumAmount: number;
  firstOrder: boolean;
  referral: boolean;
  creator: boolean;
  usesLeft: number | null;
}

function remaining(limit: number | null, used: number) {
  return limit === null ? null : Math.max(0, limit - used);
}

function smallest(...values: Array<number | null>) {
  const limits = values.filter((value): value is number => value !== null);
  return limits.length > 0 ? Math.min(...limits) : null;
}

export async function findCheckoutPromotion(input: string): Promise<CheckoutPromotion | null> {
  const code = input.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{1,100}$/.test(code)) return null;
  const { data } = await getStripe().promotionCodes.list({
    code,
    active: true,
    limit: 10,
    expand: ["data.promotion.coupon.applies_to"],
  });
  const promotionCode = data.find((candidate) => candidate.code.toUpperCase() === code);
  const coupon = promotionCode?.promotion.coupon;
  if (!promotionCode || !coupon || typeof coupon !== "object" || !coupon.valid) return null;
  if (promotionCode.expires_at && promotionCode.expires_at * 1000 <= Date.now()) return null;
  if (promotionCode.customer || coupon.applies_to?.products?.length) return null;
  if (!coupon.percent_off && !(coupon.amount_off && coupon.currency === "usd")) return null;
  const { minimum_amount, minimum_amount_currency, first_time_transaction } = promotionCode.restrictions;
  if (minimum_amount && minimum_amount_currency !== "usd") return null;

  return {
    id: promotionCode.id,
    code: promotionCode.code,
    percentOff: coupon.percent_off,
    amountOff: coupon.percent_off ? null : coupon.amount_off,
    minimumAmount: minimum_amount ?? 0,
    firstOrder: first_time_transaction,
    referral: isReferralPromotion(promotionCode),
    creator: isCreatorPromotion(promotionCode),
    usesLeft: smallest(
      remaining(promotionCode.max_redemptions, promotionCode.times_redeemed),
      remaining(coupon.max_redemptions, coupon.times_redeemed)
    ),
  };
}

export function promotionDiscount(promotion: CheckoutPromotion, subtotal: number) {
  return promotion.percentOff
    ? Math.round((subtotal * promotion.percentOff) / 100)
    : Math.min(promotion.amountOff ?? 0, subtotal);
}

export async function paidPromotionUses(): Promise<Map<string, number>> {
  const { data, error } = await requireServiceClient()
    .from("orders")
    .select("promotion_code_id")
    .not("promotion_code_id", "is", null)
    .not("paid_at", "is", null);
  if (error) throw new Error(`Discount code uses: ${error.message}`);
  const uses = new Map<string, number>();
  for (const { promotion_code_id: id } of data) if (id) uses.set(id, (uses.get(id) ?? 0) + 1);
  return uses;
}

async function countPaidPromotionUses(promotionCodeId: string): Promise<number> {
  const { count, error } = await requireServiceClient()
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("promotion_code_id", promotionCodeId)
    .not("paid_at", "is", null);
  if (error || count === null) throw new Error(`Discount code uses: ${error?.message ?? "no count"}`);
  return count;
}

export async function closeUsedUpPromotion(promotionCodeId: string): Promise<boolean> {
  const promotionCode = await getStripe().promotionCodes.retrieve(promotionCodeId);
  if (!promotionCode.active || promotionCode.max_redemptions === null) return false;
  const ours = await countPaidPromotionUses(promotionCodeId);
  if (promotionCode.times_redeemed + ours < promotionCode.max_redemptions) return false;
  await getStripe().promotionCodes.update(promotionCodeId, { active: false });
  return true;
}

const couponId = (orderId: string) => `gift-card-${orderId}`;

export async function createOrderCoupon(input: {
  orderId: string;
  amount: number;
  name: string;
}): Promise<Stripe.Coupon> {
  return getStripe().coupons.create({
    id: couponId(input.orderId),
    name: input.name.slice(0, 40),
    amount_off: input.amount,
    currency: "usd",
    duration: "once",
    max_redemptions: 1,
    metadata: { source: "gift_card_checkout", orderId: input.orderId },
  });
}

export async function deleteOrderCoupon(orderId: string) {
  await getStripe()
    .coupons.del(couponId(orderId))
    .catch(() => undefined);
}
