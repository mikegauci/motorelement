import { staffSession } from "@/lib/auth/admin";
import type { GiftCardSwitch } from "@/lib/giftCards/sales";
import { captureServerError } from "@/lib/observability/server";
import { requireServiceClient } from "@/lib/supabase/storage";

export async function getSharingSwitch(): Promise<GiftCardSwitch> {
  const { data, error } = await requireServiceClient().from("shared_design_settings").select("*").eq("id", 1).single();
  if (error) throw new Error(`Shared design settings: ${error.message}`);
  return { enabled: data.enabled === true, updatedAt: data.updated_at, updatedBy: data.updated_by };
}

export async function setSharingEnabled(enabled: boolean, actor: string) {
  const { data, error } = await requireServiceClient()
    .from("shared_design_settings")
    .update({ enabled, updated_at: new Date().toISOString(), updated_by: actor })
    .eq("id", 1)
    .select("id");
  if (error || data.length !== 1) throw new Error(`Shared design settings: ${error?.message ?? "row missing"}`);
}

export async function sharingLive(): Promise<boolean> {
  if (process.env.VERCEL_ENV === "preview") return false;
  return getSharingSwitch().then(
    (setting) => setting.enabled,
    async (error) => {
      await captureServerError(error, "shared_designs", { step: "settings" });
      return false;
    }
  );
}

export async function canShareDesigns(): Promise<boolean> {
  if (await sharingLive()) return true;
  return !!(await staffSession().catch(() => null));
}
