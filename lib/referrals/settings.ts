import { featureSwitch } from "@/lib/shop/featureSwitch";
import { staffSession } from "@/lib/auth/admin";
import { hasGiftCardSecret } from "@/lib/giftCards/codes";

export const { get: getReferralSwitch, set: setReferralsEnabled } = featureSwitch("referral_settings");

export async function referralsLive(): Promise<boolean> {
  if (process.env.VERCEL_ENV === "preview" || !hasGiftCardSecret()) return false;
  return (await getReferralSwitch()).enabled;
}

export async function referralsOpen(): Promise<boolean> {
  const live = await referralsLive().catch((error) => {
    console.error("[referrals] settings unavailable", error);
    return false;
  });
  if (live) return true;
  return hasGiftCardSecret() && (await staffSession().catch(() => null)) !== null;
}
