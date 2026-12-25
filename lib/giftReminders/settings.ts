import { staffSession } from "@/lib/auth/admin";
import type { GiftCardSwitch } from "@/lib/giftCards/sales";
import { requireServiceClient } from "@/lib/supabase/storage";
import { hasReminderSecret } from "./links";

export async function getReminderSwitch(): Promise<GiftCardSwitch> {
  const { data, error } = await requireServiceClient().from("gift_reminder_settings").select("*").eq("id", 1).single();
  if (error) throw new Error(`Gift reminder settings: ${error.message}`);
  return { enabled: data.enabled === true, updatedAt: data.updated_at, updatedBy: data.updated_by };
}

export async function setRemindersEnabled(enabled: boolean, actor: string) {
  const { data, error } = await requireServiceClient()
    .from("gift_reminder_settings")
    .update({ enabled, updated_at: new Date().toISOString(), updated_by: actor })
    .eq("id", 1)
    .select("id");
  if (error || data.length !== 1) throw new Error(`Gift reminder settings: ${error?.message ?? "row missing"}`);
}

export async function reminderAccess(): Promise<"open" | "staff" | "closed"> {
  if (!hasReminderSecret()) return "closed";
  const enabled = await getReminderSwitch().then(
    (setting) => setting.enabled,
    (error) => {
      console.error("[gift-reminders] settings unavailable", error);
      return false;
    }
  );
  if (enabled && process.env.VERCEL_ENV !== "preview") return "open";
  return (await staffSession().catch(() => null)) ? "staff" : "closed";
}
