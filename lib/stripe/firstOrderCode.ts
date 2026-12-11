import { randomInt } from "node:crypto";
import { getStripe, Stripe } from "./client";
import { FIRST_ORDER_CODE_DAYS, FIRST_ORDER_PERCENT_OFF, FIRST_ORDER_SOURCE } from "@/lib/conversion/offer";

const COUPON_ID = `me-first-order-${FIRST_ORDER_PERCENT_OFF}`;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;
const MAX_CODE_ATTEMPTS = 3;

interface FirstOrderCode {
  id: string;
  code: string;
  expiresAt: Date;
}

function randomCode() {
  let suffix = "";
  for (let index = 0; index < CODE_LENGTH; index += 1) {
    suffix += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return `WELCOME-${suffix}`;
}

async function ensureCoupon(stripe: Stripe) {
  try {
    const coupon = await stripe.coupons.retrieve(COUPON_ID);
    if (coupon.valid) return coupon.id;
    throw new Error(`Coupon ${COUPON_ID} is no longer valid`);
  } catch (error) {
    if (!(error instanceof Stripe.errors.StripeError) || error.code !== "resource_missing") throw error;
  }
  try {
    const coupon = await stripe.coupons.create({
      id: COUPON_ID,
      name: `First order ${FIRST_ORDER_PERCENT_OFF}%`,
      percent_off: FIRST_ORDER_PERCENT_OFF,
      duration: "once",
      metadata: { source: FIRST_ORDER_SOURCE },
    });
    return coupon.id;
  } catch (error) {
    if (error instanceof Stripe.errors.StripeError && error.code === "resource_already_exists") {
      return COUPON_ID;
    }
    throw error;
  }
}

export async function createFirstOrderCode(signupId: string): Promise<FirstOrderCode> {
  const stripe = getStripe();
  const coupon = await ensureCoupon(stripe);
  const expiresAt = new Date(Date.now() + FIRST_ORDER_CODE_DAYS * 24 * 60 * 60 * 1000);

  for (let attempt = 1; ; attempt += 1) {
    try {
      const promotionCode = await stripe.promotionCodes.create({
        promotion: { type: "coupon", coupon },
        code: randomCode(),
        max_redemptions: 1,
        expires_at: Math.floor(expiresAt.getTime() / 1000),
        restrictions: { first_time_transaction: true },
        metadata: { source: FIRST_ORDER_SOURCE, signup_id: signupId },
      });
      return { id: promotionCode.id, code: promotionCode.code, expiresAt };
    } catch (error) {
      const duplicate =
        error instanceof Stripe.errors.StripeError && /already exists|in use/i.test(error.message);
      if (!duplicate || attempt >= MAX_CODE_ATTEMPTS) throw error;
    }
  }
}

export function isFirstOrderPromotion(promotionCode: Stripe.PromotionCode) {
  return promotionCode.metadata?.source === FIRST_ORDER_SOURCE;
}
