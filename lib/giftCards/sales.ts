import { unstable_cache } from "next/cache";
import { staffSession } from "@/lib/auth/admin";
import { requireServiceClient } from "@/lib/supabase/storage";

export const GIFT_CARD_SALES_TAG = "gift-card-sales";

export interface GiftCardSalesSetting {
  enabled: boolean;
  updatedAt: string;
  updatedBy: string | null;
}

export async function getGiftCardSales(): Promise<GiftCardSalesSetting> {
  const { data, error } = await requireServiceClient()
    .from("gift_card_settings")
    .select("sales_enabled, updated_at, updated_by")
    .eq("id", 1)
    .single();
  if (error) throw new Error(`Gift card settings: ${error.message}`);
  return { enabled: data.sales_enabled === true, updatedAt: data.updated_at, updatedBy: data.updated_by };
}

export async function setGiftCardSales(enabled: boolean, actor: string) {
  const { data, error } = await requireServiceClient()
    .from("gift_card_settings")
    .update({ sales_enabled: enabled, updated_at: new Date().toISOString(), updated_by: actor })
    .eq("id", 1)
    .select("id");
  if (error || data.length !== 1) throw new Error(`Gift card settings: ${error?.message ?? "row missing"}`);
}

const cachedSales = unstable_cache(async () => (await getGiftCardSales()).enabled, ["gift-card-sales"], {
  tags: [GIFT_CARD_SALES_TAG],
  revalidate: 3600,
});

export async function giftCardsPromoted(): Promise<boolean> {
  return cachedSales().catch(() => false);
}

export async function giftCardAccess(): Promise<"open" | "staff" | "closed"> {
  const enabled = await getGiftCardSales().then(
    (sales) => sales.enabled,
    (error) => {
      console.error("[gift-cards] sales setting unavailable", error);
      return false;
    }
  );
  if (enabled && process.env.VERCEL_ENV !== "preview") return "open";
  return (await staffSession().catch(() => null)) ? "staff" : "closed";
}
