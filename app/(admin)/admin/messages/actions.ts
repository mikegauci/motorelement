"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction, adminFormAction, fail, ok } from "@/lib/admin/action";
import { sendContactReply } from "@/lib/contact/sendContactReply";
import { deleteSavedReply, saveSavedReply } from "@/lib/supabase/queries/contactReplies";
import {
  CONTACT_MESSAGE_STATUSES,
  setContactMessageStatus,
} from "@/lib/supabase/queries/contactMessages";

export const setContactMessageStatusAction = adminAction(
  "setContactMessageStatus",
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
  "markContactMessageRead",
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

const replyBody = z
  .string()
  .trim()
  .min(1, "Write a reply.")
  .max(5000, "Keep it under 5000 characters.");

export const sendContactReplyAction = adminFormAction(
  "sendContactReply",
  z.object({ id: z.uuid(), body: replyBody }),
  async ({ id, body }, { user }) => {
    const { error } = await sendContactReply(id, body, user.email ?? user.id);
    revalidatePath("/admin/messages");
    return error ? fail(error) : ok(null, "Reply sent");
  }
);

export const saveSavedReplyAction = adminFormAction(
  "saveSavedReply",
  z.object({
    id: z.uuid().optional(),
    title: z.string().trim().min(1, "Enter a name.").max(80, "Keep it under 80 characters."),
    body: replyBody,
  }),
  async (input) => {
    const { error } = await saveSavedReply(input);
    if (error) return fail(error);
    revalidatePath("/admin/messages/replies");
    return ok(null, "Saved");
  }
);

export const deleteSavedReplyAction = adminAction(
  "deleteSavedReply",
  z.object({ id: z.uuid() }),
  async ({ id }) => {
    const { error } = await deleteSavedReply(id);
    if (error) return fail(error);
    revalidatePath("/admin/messages/replies");
    return ok(null, "Deleted");
  }
);
