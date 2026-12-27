import { featureSwitch, featureAccess } from "@/lib/shop/featureSwitch";
import { hasReminderSecret } from "./links";

export const { get: getReminderSwitch, set: setRemindersEnabled } = featureSwitch("gift_reminder_settings");

export async function reminderAccess(): Promise<"open" | "staff" | "closed"> {
  if (!hasReminderSecret()) return "closed";
  return featureAccess(getReminderSwitch);
}
