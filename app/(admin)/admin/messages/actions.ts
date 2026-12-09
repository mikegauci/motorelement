"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction, fail, ok } from "@/lib/admin/action";
import {
  CONTACT_MESSAGE_STATUSES,
  setContactMessageStatus,
} from "@/lib/supabase/queries/contactMessages";

export const setContactMessageStatusAction = adminAction(
  z.object({ id: z.uuid(), status: z.enum(CONTACT_MESSAGE_STATUSES) }),
  async ({ id, status }, { user }) => {
    const { updated, error } = await setContactMessageStatus(id, status, user.email ?? user.id);
    if (error) return fail(error);
    if (!updated) return fail("Message not found.");
    revalidatePath("/admin/messages");
    return ok(status, `Marked ${status}`);
  }
);

export const markContactMessageReadAction = adminAction(
  z.object({ id: z.uuid() }),
  async ({ id }, { user }) => {
    const { updated, error } = await setContactMessageStatus(id, "read", user.email ?? user.id, [
      "new",
    ]);
    if (error) return fail(error);
    if (updated) revalidatePath("/admin/messages");
    return ok(updated);
  }
);
