import { staffSession } from "@/lib/auth/admin";
import { hasGiftCardSecret } from "@/lib/giftCards/codes";
import type { GiftCardSwitch } from "@/lib/giftCards/sales";
import { requireServiceClient } from "@/lib/supabase/storage";

export async function getReferralSwitch(): Promise<GiftCardSwitch> {
  const { data, error } = await requireServiceClient().from("referral_settings").select("*").eq("id", 1).single();
  if (error) throw new Error(`Referral settings: ${error.message}`);
  return { enabled: data.enabled === true, updatedAt: data.updated_at, updatedBy: data.updated_by };
}

export async function setReferralsEnabled(enabled: boolean, actor: string) {
  const { data, error } = await requireServiceClient()
    .from("referral_settings")
    .update({ enabled, updated_at: new Date().toISOString(), updated_by: actor })
    .eq("id", 1)
    .select("id");
  if (error || data.length !== 1) throw new Error(`Referral settings: ${error?.message ?? "row missing"}`);
}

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
