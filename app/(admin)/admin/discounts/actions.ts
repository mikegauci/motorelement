"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction, adminFormAction, fail, ok } from "@/lib/admin/action";
import {
  createDiscount,
  setDiscountActive,
  stripeErrorMessage,
} from "@/lib/stripe/discounts";

const PATHNAME = "/admin/discounts";

const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);

const optionalDollars = optionalText.pipe(
  z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter an amount like 5 or 5.50.")
    .transform((value) => Math.round(Number(value) * 100))
    .refine((cents) => cents > 0, "Must be more than zero.")
    .optional()
);

const createSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{3,40}$/, "3–40 letters, numbers, dashes or underscores."),
    name: optionalText.pipe(z.string().max(40, "Keep it under 40 characters.").optional()),
    kind: z.enum(["percent", "amount"]),
    percentOff: optionalText.pipe(
      z
        .string()
        .regex(/^\d+$/, "Whole percent only.")
        .transform(Number)
        .refine((value) => value >= 1 && value <= 100, "Between 1% and 100%.")
        .optional()
    ),
    amountOff: optionalDollars,
    expiresOn: optionalText.pipe(
      z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.")
        .transform((value) => new Date(`${value}T23:59:59Z`))
        .refine((date) => date.getTime() > Date.now(), "Must be in the future.")
        .optional()
    ),
    maxRedemptions: optionalText.pipe(
      z
        .string()
        .regex(/^\d+$/, "Whole number only.")
        .transform(Number)
        .refine((value) => value >= 1, "At least 1.")
        .optional()
    ),
    minimumAmount: optionalDollars,
    firstTimeTransaction: z
      .string()
      .optional()
      .transform((value) => value === "on"),
  })
  .superRefine((input, context) => {
    if (input.kind === "percent" && !input.percentOff) {
      context.addIssue({ code: "custom", path: ["percentOff"], message: "Enter a percent." });
    }
    if (input.kind === "amount" && !input.amountOff) {
      context.addIssue({ code: "custom", path: ["amountOff"], message: "Enter an amount." });
    }
    if (
      input.kind === "amount" &&
      input.amountOff &&
      input.minimumAmount &&
      input.minimumAmount < input.amountOff
    ) {
      context.addIssue({
        code: "custom",
        path: ["minimumAmount"],
        message: "Minimum order must be at least the discount amount.",
      });
    }
  });

export const createDiscountAction = adminFormAction(createSchema, async (input, { user }) => {
  try {
    const discount = await createDiscount({
      code: input.code,
      name: input.name,
      kind: input.kind,
      percentOff: input.percentOff,
      amountOffCents: input.amountOff,
      expiresAt: input.expiresOn,
      maxRedemptions: input.maxRedemptions,
      firstTimeTransaction: input.firstTimeTransaction,
      minimumAmountCents: input.minimumAmount,
      createdBy: user.email ?? user.id,
    });
    revalidatePath(PATHNAME);
    return ok(discount, `Created ${discount.code}`);
  } catch (error) {
    const message = stripeErrorMessage(error);
    if (message) {
      if (/already exists|in use/i.test(message)) {
        return fail("Check the highlighted fields.", { code: ["That code already exists."] });
      }
      return fail(message);
    }
    throw error;
  }
});

export const setDiscountActiveAction = adminAction(
  z.object({ id: z.string().regex(/^promo_[A-Za-z0-9]+$/), active: z.boolean() }),
  async ({ id, active }) => {
    try {
      const discount = await setDiscountActive(id, active);
      revalidatePath(PATHNAME);
      return ok(discount, active ? `${discount.code} reactivated` : `${discount.code} deactivated`);
    } catch (error) {
      const message = stripeErrorMessage(error);
      if (message) return fail(message);
      throw error;
    }
  }
);
