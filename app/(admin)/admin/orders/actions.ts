"use server";

import { revalidatePath } from "next/cache";
import type { User } from "@supabase/supabase-js";
import { z } from "zod";
import { adminAction, adminFormAction, type ActionResult } from "@/lib/admin/action";
import { ORDER_EMAIL_TYPES } from "@/lib/email/templates/orderEmails";
import {
  addOrderNote,
  approveDesignerArtwork,
  cancelOrder,
  prepareDesignerUpload,
  refundOrder,
  resendOrderEmail,
  retryFulfillment,
  setDesignerArtwork,
} from "@/lib/orders/adminOperations";

function adminOf(user: User) {
  return { email: user.email ?? user.id };
}

function revalidateOrder(orderId: string) {
  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
}

async function withRevalidate<T>(orderId: string, result: Promise<ActionResult<T>>) {
  const resolved = await result;
  revalidateOrder(orderId);
  return resolved;
}

const orderIdSchema = z.uuid();

const reasonSchema = z.string().trim().max(500, "Keep it under 500 characters.").default("");

export const addOrderNoteAction = adminFormAction(
  z.object({
    orderId: orderIdSchema,
    note: z.string().trim().min(1, "Write a note.").max(2000, "Keep it under 2000 characters."),
  }),
  async ({ orderId, note }, { user }) =>
    withRevalidate(orderId, addOrderNote(orderId, note, adminOf(user)))
);

export const retryFulfillmentAction = adminAction(
  z.object({ orderId: orderIdSchema }),
  async ({ orderId }, { user }) =>
    withRevalidate(orderId, retryFulfillment(orderId, adminOf(user)))
);

export const refundOrderAction = adminFormAction(
  z.object({
    orderId: orderIdSchema,
    amount: z
      .string()
      .trim()
      .regex(/^\d+(\.\d{1,2})?$/, "Enter an amount like 12.50.")
      .transform((value) => Math.round(Number(value) * 100))
      .refine((cents) => cents > 0, "Enter an amount above zero."),
    reason: reasonSchema,
    cancelPrintify: z
      .string()
      .optional()
      .transform((value) => value === "on"),
  }),
  async (input, { user }) =>
    withRevalidate(input.orderId, refundOrder(input, adminOf(user)))
);

export const cancelOrderAction = adminFormAction(
  z.object({ orderId: orderIdSchema, reason: reasonSchema }),
  async (input, { user }) =>
    withRevalidate(input.orderId, cancelOrder(input, adminOf(user)))
);

export const resendOrderEmailAction = adminAction(
  z.object({ orderId: orderIdSchema, type: z.enum(ORDER_EMAIL_TYPES) }),
  async ({ orderId, type }, { user }) =>
    withRevalidate(orderId, resendOrderEmail(orderId, type, adminOf(user)))
);

const sideSchema = z.enum(["front", "back"]);

export const prepareDesignerUploadAction = adminAction(
  z.object({ orderId: orderIdSchema, itemId: z.uuid() }),
  async ({ orderId, itemId }) => prepareDesignerUpload(orderId, itemId)
);

export const setDesignerArtworkAction = adminAction(
  z.object({
    orderId: orderIdSchema,
    itemId: z.uuid(),
    side: sideSchema,
    url: z.url().max(1000).nullable(),
  }),
  async (input, { user }) =>
    withRevalidate(input.orderId, setDesignerArtwork(input, adminOf(user)))
);

export const approveDesignerArtworkAction = adminAction(
  z.object({ orderId: orderIdSchema }),
  async ({ orderId }, { user }) =>
    withRevalidate(orderId, approveDesignerArtwork(orderId, adminOf(user)))
);
