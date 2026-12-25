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

async function ensureCoupon(stripe: Stripe) {
  try {
    const coupon = await stripe.coupons.retrieve(COUPON_ID);
    if (coupon.valid) return;
    throw new Error(`Coupon ${COUPON_ID} is no longer valid`);
  } catch (error) {
    if (!(error instanceof Stripe.errors.StripeError) || error.code !== "resource_missing") throw error;
  }
  try {
    await stripe.coupons.create({
      id: COUPON_ID,
      name: `Friend's first order ${REFERRAL_PERCENT_OFF}%`,
      percent_off: REFERRAL_PERCENT_OFF,
      duration: "once",
      metadata: { source: REFERRAL_SOURCE },
    });
  } catch (error) {
    if (!(error instanceof Stripe.errors.StripeError) || error.code !== "resource_already_exists") throw error;
  }
}

export async function createReferralCode(referralId: string) {
  const stripe = getStripe();
  await ensureCoupon(stripe);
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
