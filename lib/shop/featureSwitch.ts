import { staffSession } from "@/lib/auth/admin";
import { requireServiceClient } from "@/lib/supabase/storage";

export interface FeatureSwitch {
  enabled: boolean;
  updatedAt: string;
  updatedBy: string | null;
}

type SettingsTable = "creator_settings" | "customers_corner_settings" | "gift_reminder_settings" | "referral_settings" | "shared_design_settings";

export function featureSwitch(table: SettingsTable) {
  async function get(): Promise<FeatureSwitch> {
    const { data, error } = await requireServiceClient().from(table)
      .select("enabled,updated_at,updated_by").eq("id", 1).single();
    if (error) throw new Error(`${table}: ${error.message}`);
    return { enabled: data.enabled === true, updatedAt: data.updated_at, updatedBy: data.updated_by };
  }

  async function set(enabled: boolean, actor: string) {
    const { data, error } = await requireServiceClient().from(table)
      .update({ enabled, updated_at: new Date().toISOString(), updated_by: actor })
      .eq("id", 1).select("id");
    if (error || data.length !== 1) throw new Error(`${table}: ${error?.message ?? "row missing"}`);
  }

  return { get, set };
}

export async function featureAccess(read: () => Promise<FeatureSwitch>): Promise<"open" | "staff" | "closed"> {
  const setting = await read().catch((error) => {
    console.error("[feature] settings unavailable", error);
    return null;
  });
  if (setting?.enabled && process.env.VERCEL_ENV !== "preview") return "open";
  return (await staffSession().catch(() => null)) ? "staff" : "closed";
}
