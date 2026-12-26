import { unstable_cache } from "next/cache";
import { staffSession } from "@/lib/auth/admin";
import type { GiftCardSwitch } from "@/lib/giftCards/sales";
import { requireServiceClient } from "@/lib/supabase/storage";

export const CREATORS_TAG = "creators-enabled";

export async function getCreatorSwitch(): Promise<GiftCardSwitch> {
  const { data, error } = await requireServiceClient().from("creator_settings").select("*").eq("id", 1).single();
  if (error) throw new Error(`Creator settings: ${error.message}`);
  return { enabled: data.enabled === true, updatedAt: data.updated_at, updatedBy: data.updated_by };
}

export async function setCreatorsEnabled(enabled: boolean, actor: string) {
  const { data, error } = await requireServiceClient()
    .from("creator_settings")
    .update({ enabled, updated_at: new Date().toISOString(), updated_by: actor })
    .eq("id", 1)
    .select("id");
  if (error || data.length !== 1) throw new Error(`Creator settings: ${error?.message ?? "row missing"}`);
}

const cachedEnabled = unstable_cache(async () => (await getCreatorSwitch()).enabled, [CREATORS_TAG], {
  tags: [CREATORS_TAG],
  revalidate: 3600,
});

export async function creatorsPromoted(): Promise<boolean> {
  return cachedEnabled().catch(() => false);
}

export async function creatorAccess(): Promise<"open" | "staff" | "closed"> {
  const enabled = await getCreatorSwitch().then(
    (setting) => setting.enabled,
    (error) => {
      console.error("[creators] settings unavailable", error);
      return false;
    }
  );
  if (enabled && process.env.VERCEL_ENV !== "preview") return "open";
  return (await staffSession().catch(() => null)) ? "staff" : "closed";
}
