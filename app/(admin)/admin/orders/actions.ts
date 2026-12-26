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
  editOrderItem,
  editShippingAddress,
  markOrderDelivered,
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
  "addOrderNote",
  z.object({
    orderId: orderIdSchema,
    note: z.string().trim().min(1, "Write a note.").max(2000, "Keep it under 2000 characters."),
  }),
  async ({ orderId, note }, { user }) =>
    withRevalidate(orderId, addOrderNote(orderId, note, adminOf(user)))
);

export const retryFulfillmentAction = adminAction(
  "retryFulfillment",
  z.object({ orderId: orderIdSchema }),
  async ({ orderId }, { user }) =>
    withRevalidate(orderId, retryFulfillment(orderId, adminOf(user)))
);

export const refundOrderAction = adminFormAction(
  "refundOrder",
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
  "cancelOrder",
  z.object({ orderId: orderIdSchema, reason: reasonSchema }),
  async (input, { user }) =>
    withRevalidate(input.orderId, cancelOrder(input, adminOf(user)))
);

export const markOrderDeliveredAction = adminFormAction(
  "markOrderDelivered",
  z.object({ orderId: orderIdSchema, deliveredOn: z.iso.date("Choose a date.") }),
  async (input, { user }) =>
    withRevalidate(input.orderId, markOrderDelivered(input, adminOf(user)))
);

export const resendOrderEmailAction = adminAction(
  "resendOrderEmail",
  z.object({ orderId: orderIdSchema, type: z.enum(ORDER_EMAIL_TYPES) }),
  async ({ orderId, type }, { user }) =>
    withRevalidate(orderId, resendOrderEmail(orderId, type, adminOf(user)))
);

const sideSchema = z.enum(["front", "back"]);

export const prepareDesignerUploadAction = adminAction(
  "prepareDesignerUpload",
  z.object({ orderId: orderIdSchema, itemId: z.uuid() }),
  async ({ orderId, itemId }) => prepareDesignerUpload(orderId, itemId)
);

export const setDesignerArtworkAction = adminAction(
  "setDesignerArtwork",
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
  "approveDesignerArtwork",
  z.object({ orderId: orderIdSchema }),
  async ({ orderId }, { user }) =>
    withRevalidate(orderId, approveDesignerArtwork(orderId, adminOf(user)))
);

const addressLine = (label: string) =>
  z.string().trim().min(1, `Enter the ${label}.`).max(200, "Keep it under 200 characters.");
const optionalLine = z
  .string()
  .trim()
  .max(200, "Keep it under 200 characters.")
  .transform((value) => value || null);

export const editShippingAddressAction = adminFormAction(
  "editShippingAddress",
  z.object({
    orderId: orderIdSchema,
    name: addressLine("name"),
    phone: optionalLine,
    line1: addressLine("address"),
    line2: optionalLine,
    city: addressLine("city"),
    state: optionalLine,
    postalCode: z.string().trim().max(20, "Keep it under 20 characters."),
    country: z.string().trim().length(2, "Choose a country."),
  }),
  async ({ orderId, ...address }, { user }) =>
    withRevalidate(orderId, editShippingAddress(orderId, address, adminOf(user)))
);

export const editOrderItemAction = adminFormAction(
  "editOrderItem",
  z.object({ orderId: orderIdSchema, itemId: z.uuid(), variantId: z.coerce.number().int().positive() }),
  async (input, { user }) => withRevalidate(input.orderId, editOrderItem(input, adminOf(user)))
);
