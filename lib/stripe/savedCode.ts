import { getStripe } from "./client";
import { isCreatorPromotion } from "./creatorCode";
import { isFirstOrderPromotion } from "./firstOrderCode";
import { isReferralPromotion } from "./referralCode";
import { isReviewRewardPromotion } from "./reviewRewardCode";
import { isWinBackPromotion } from "./winBackCode";

export interface SavedPromotion {
  id: string;
  code: string;
  percentOff: number;
  expiresAt: Date | null;
  referral: boolean;
  creator: boolean;
}

export async function findSavedPromotion(code: string): Promise<SavedPromotion | null> {
  const { data } = await getStripe().promotionCodes.list({
    code,
    active: true,
    limit: 1,
    expand: ["data.promotion.coupon"],
  });
  const promotionCode = data.find((candidate) => candidate.code === code);
  if (!promotionCode) return null;
  const referral = isReferralPromotion(promotionCode);
  const creator = isCreatorPromotion(promotionCode);
  if (
    !creator &&
    !referral &&
    !isFirstOrderPromotion(promotionCode) &&
    !isReviewRewardPromotion(promotionCode) &&
    !isWinBackPromotion(promotionCode)
  ) {
    return null;
  }

  const coupon = promotionCode.promotion.coupon;
  if (!coupon || typeof coupon !== "object" || !coupon.valid || !coupon.percent_off) return null;

  const now = Math.floor(Date.now() / 1000);
  if (promotionCode.expires_at && promotionCode.expires_at <= now) return null;
  if (
    promotionCode.max_redemptions !== null &&
    promotionCode.times_redeemed >= promotionCode.max_redemptions
  ) {
    return null;
  }

  return {
    id: promotionCode.id,
    code: promotionCode.code,
    percentOff: coupon.percent_off,
    expiresAt: promotionCode.expires_at ? new Date(promotionCode.expires_at * 1000) : null,
    referral,
    creator,
  };
}
