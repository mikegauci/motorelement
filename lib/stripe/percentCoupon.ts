import { Stripe } from "./client";

export async function ensurePercentCoupon(
  stripe: Stripe,
  id: string,
  name: string,
  percent: number,
  source: string
) {
  try {
    const coupon = await stripe.coupons.retrieve(id);
    if (coupon.valid) return;
    throw new Error(`Coupon ${id} is no longer valid`);
  } catch (error) {
    if (!(error instanceof Stripe.errors.StripeError) || error.code !== "resource_missing") throw error;
  }
  try {
    await stripe.coupons.create({ id, name, percent_off: percent, duration: "once", metadata: { source } });
  } catch (error) {
    if (!(error instanceof Stripe.errors.StripeError) || error.code !== "resource_already_exists") throw error;
  }
}
