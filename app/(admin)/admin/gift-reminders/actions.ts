"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminFormAction, fail, ok } from "@/lib/admin/action";
import { hasReminderSecret } from "@/lib/giftReminders/links";
import { setRemindersEnabled } from "@/lib/giftReminders/settings";
import { eraseRemindersByEmail } from "@/lib/giftReminders/subscribers";

const PATHNAME = "/admin/gift-reminders";

export const setGiftRemindersAction = adminFormAction(
  "setGiftReminders",
  z.object({ enabled: z.enum(["true", "false"]).transform((value) => value === "true") }),
  async ({ enabled }, { user }) => {
    if (enabled && !hasReminderSecret()) return fail("MARKETING_UNSUBSCRIBE_SECRET is not set, so links can't be signed.");
    await setRemindersEnabled(enabled, user.email ?? user.id);
    revalidatePath(PATHNAME);
    return ok(undefined, enabled ? "Gift reminders are on" : "Gift reminders are off");
  }
);

export const eraseGiftRemindersAction = adminFormAction(
  "eraseGiftReminders",
  z.object({ email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")) }),
  async ({ email }) => {
    if (!(await eraseRemindersByEmail(email))) return fail("No reminders are saved for this address.");
    revalidatePath(PATHNAME);
    return ok(undefined, "Reminders deleted");
  }
);
