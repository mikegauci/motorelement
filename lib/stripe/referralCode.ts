import { ensurePercentCoupon } from "./percentCoupon";
import { randomInt } from "node:crypto";
import { REFERRAL_CODE_DAYS, REFERRAL_PERCENT_OFF } from "@/lib/referrals/terms";
import { getStripe, Stripe } from "./client";

const REFERRAL_SOURCE = "referral";
const COUPON_ID = `me-referral-${REFERRAL_PERCENT_OFF}`;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;
const MAX_CODE_ATTEMPTS = 3;

function randomCode() {
  let suffix = "";
  for (let index = 0; index < CODE_LENGTH; index += 1) {
    suffix += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return `FRIEND-${suffix}`;
}

export async function createReferralCode(referralId: string) {
  const stripe = getStripe();
  await ensurePercentCoupon(stripe, COUPON_ID, `Friend's first order ${REFERRAL_PERCENT_OFF}%`, REFERRAL_PERCENT_OFF, REFERRAL_SOURCE);
  const expiresAt = new Date(Date.now() + REFERRAL_CODE_DAYS * 24 * 60 * 60 * 1000);
  for (let attempt = 1; ; attempt += 1) {
    try {
      const promotionCode = await stripe.promotionCodes.create({
        promotion: { type: "coupon", coupon: COUPON_ID },
        code: randomCode(),
        max_redemptions: 1,
        expires_at: Math.floor(expiresAt.getTime() / 1000),
        restrictions: { first_time_transaction: true },
        metadata: { source: REFERRAL_SOURCE, referral_id: referralId },
      });
      return { id: promotionCode.id, code: promotionCode.code, expiresAt };
    } catch (error) {
      const duplicate =
        error instanceof Stripe.errors.StripeError && /already exists|in use/i.test(error.message);
      if (!duplicate || attempt >= MAX_CODE_ATTEMPTS) throw error;
    }
  }
}

export function isReferralPromotion(promotionCode: Stripe.PromotionCode) {
  return promotionCode.metadata?.source === REFERRAL_SOURCE;
}
