import { unstable_cache } from "next/cache";
import { staffSession } from "@/lib/auth/admin";
import { requireServiceClient } from "@/lib/supabase/storage";
import { hasGiftCardSecret } from "./codes";

export const GIFT_CARD_SALES_TAG = "gift-card-sales";

export interface GiftCardSwitch {
  enabled: boolean;
  updatedAt: string;
  updatedBy: string | null;
}

type Access = "open" | "staff" | "closed";

export async function getGiftCardSwitches(): Promise<{ sales: GiftCardSwitch; spending: GiftCardSwitch }> {
  const { data, error } = await requireServiceClient().from("gift_card_settings").select("*").eq("id", 1).single();
  if (error) throw new Error(`Gift card settings: ${error.message}`);
  return {
    sales: { enabled: data.sales_enabled === true, updatedAt: data.updated_at, updatedBy: data.updated_by },
    spending: {
      enabled: data.spending_enabled === true,
      updatedAt: data.spending_updated_at,
      updatedBy: data.spending_updated_by,
    },
  };
}

async function updateSettings(update: Record<string, unknown>) {
  const { data, error } = await requireServiceClient()
    .from("gift_card_settings")
    .update(update)
    .eq("id", 1)
    .select("id");
  if (error || data.length !== 1) throw new Error(`Gift card settings: ${error?.message ?? "row missing"}`);
}

export function setGiftCardSales(enabled: boolean, actor: string) {
  return updateSettings({ sales_enabled: enabled, updated_at: new Date().toISOString(), updated_by: actor });
}

export function setGiftCardSpending(enabled: boolean, actor: string) {
  return updateSettings({
    spending_enabled: enabled,
    spending_updated_at: new Date().toISOString(),
    spending_updated_by: actor,
  });
}

const cachedSales = unstable_cache(async () => (await getGiftCardSwitches()).sales.enabled, ["gift-card-sales"], {
  tags: [GIFT_CARD_SALES_TAG],
  revalidate: 3600,
});

export async function giftCardsPromoted(): Promise<boolean> {
  return cachedSales().catch(() => false);
}

async function accessTo(name: "sales" | "spending"): Promise<Access> {
  const enabled = await getGiftCardSwitches().then(
    (switches) => switches[name].enabled,
    (error) => {
      console.error("[gift-cards] settings unavailable", error);
      return false;
    }
  );
  if (enabled && process.env.VERCEL_ENV !== "preview") return "open";
  return (await staffSession().catch(() => null)) ? "staff" : "closed";
}

export function giftCardAccess() {
  return accessTo("sales");
}

export async function giftCardSpendingAccess(): Promise<Access> {
  return hasGiftCardSecret() ? accessTo("spending") : "closed";
}
