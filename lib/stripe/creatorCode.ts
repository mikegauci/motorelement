import { ensurePercentCoupon } from "./percentCoupon";
import { CREATOR_PERCENT_OFF } from "@/lib/creators/terms";
import { getStripe, Stripe } from "./client";

const CREATOR_SOURCE = "creator";
const COUPON_ID = `me-creator-${CREATOR_PERCENT_OFF}`;

export class CreatorCodeTakenError extends Error {}

async function codesNamed(code: string) {
  const { data } = await getStripe().promotionCodes.list({ code, limit: 100 });
  return data;
}

export async function isStripeCodeTaken(code: string) {
  return (await codesNamed(code)).length > 0;
}

async function findOwnCode(creatorId: string, code: string) {
  const own = (await codesNamed(code)).find((entry) => entry.metadata?.creator_id === creatorId);
  if (own && !own.active) await setCreatorCodeActive(own.id, true);
  return own?.id ?? null;
}

export async function ensureCreatorCode(creatorId: string, code: string): Promise<string> {
  const existing = await findOwnCode(creatorId, code);
  if (existing) return existing;
  const stripe = getStripe();
  await ensurePercentCoupon(stripe, COUPON_ID, `Creator code ${CREATOR_PERCENT_OFF}%`, CREATOR_PERCENT_OFF, CREATOR_SOURCE);
  try {
    const created = await stripe.promotionCodes.create({
      promotion: { type: "coupon", coupon: COUPON_ID },
      code,
      metadata: { source: CREATOR_SOURCE, creator_id: creatorId },
    });
    return created.id;
  } catch (error) {
    if (!(error instanceof Stripe.errors.StripeError) || !/already exists|in use/i.test(error.message)) throw error;
    const raced = await findOwnCode(creatorId, code);
    if (raced) return raced;
    throw new CreatorCodeTakenError(code);
  }
}

export async function setCreatorCodeActive(promotionCodeId: string, active: boolean) {
  await getStripe().promotionCodes.update(promotionCodeId, { active });
}

export function isCreatorPromotion(promotionCode: Stripe.PromotionCode) {
  return promotionCode.metadata?.source === CREATOR_SOURCE;
}
