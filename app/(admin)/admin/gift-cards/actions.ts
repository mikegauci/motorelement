"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminFormAction, fail, ok, type ActionResult } from "@/lib/admin/action";
import {
  adjustGiftCard,
  findGiftCardByCode,
  GiftCardError,
  issueGiftCard,
  readGiftCardCode,
  setGiftCardDisabled,
} from "@/lib/giftCards/balance";
import { hasGiftCardSecret, normaliseGiftCardCode } from "@/lib/giftCards/codes";
import { getCustomerIdByEmail } from "@/lib/supabase/queries/customers";
import { getGiftCardSecrets } from "@/lib/supabase/queries/giftCards";

const PATHNAME = "/admin/gift-cards";
const MAX_CENTS = 25000;
const NO_SECRET = "GIFT_CARD_SECRET is not set, so codes can't be created or read.";

const requestId = z.uuid();
const reason = z.string().trim().min(1, "Enter a reason.").max(500, "Keep it under 500 characters.");
const dollars = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,2})?$/, "Enter an amount like 25 or 25.50.")
  .transform((value) => Math.round(Number(value) * 100))
  .refine((cents) => cents > 0 && cents <= MAX_CENTS, "Between $0.01 and $250.");
const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);

async function guarded<T>(change: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await change();
  } catch (error) {
    if (error instanceof GiftCardError) return fail(error.message);
    throw error;
  }
}

function refresh(id: string) {
  revalidatePath(PATHNAME);
  revalidatePath(`${PATHNAME}/${id}`);
}

export const issueGiftCardAction = adminFormAction(
  "issueGiftCard",
  z
    .object({
      requestId,
      kind: z.enum(["gift_card", "store_credit"]),
      amount: dollars,
      expiresOn: optionalText.pipe(
        z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.")
          .transform((value) => new Date(`${value}T23:59:59Z`))
          .refine((date) => date.getTime() > Date.now(), "Must be in the future.")
          .optional()
      ),
      customerEmail: optionalText.pipe(z.email("Enter a valid email.").optional()),
      reason,
    })
    .refine((input) => input.kind === "store_credit" || !input.expiresOn, {
      path: ["expiresOn"],
      message: "Gift cards never expire.",
    }),
  async (input, { user }) => {
    if (!hasGiftCardSecret()) return fail(NO_SECRET);
    const customerId = input.customerEmail ? await getCustomerIdByEmail(input.customerEmail) : null;
    if (input.customerEmail && !customerId) {
      return fail("Check the highlighted fields.", { customerEmail: ["No customer has this email."] });
    }
    return guarded(async () => {
      const { card, code } = await issueGiftCard({
        key: `admin:${input.requestId}`,
        kind: input.kind,
        source: "admin",
        amount: input.amount,
        expiresAt: input.expiresOn,
        customerId,
        actor: user.email ?? user.id,
        reason: input.reason,
      });
      refresh(card.id);
      return ok({ id: card.id, code }, "Card issued");
    });
  }
);

export const adjustGiftCardAction = adminFormAction(
  "adjustGiftCard",
  z.object({ requestId, id: z.uuid(), direction: z.enum(["add", "remove"]), amount: dollars, reason }),
  async (input, { user }) =>
    guarded(async () => {
      await adjustGiftCard({
        key: `admin:${input.requestId}`,
        cardId: input.id,
        change: input.direction === "add" ? input.amount : -input.amount,
        actor: user.email ?? user.id,
        reason: input.reason,
      });
      refresh(input.id);
      return ok(undefined, "Balance updated");
    })
);

export const setGiftCardDisabledAction = adminFormAction(
  "setGiftCardDisabled",
  z.object({
    requestId,
    id: z.uuid(),
    disabled: z.enum(["true", "false"]).transform((value) => value === "true"),
    reason,
  }),
  async (input, { user }) =>
    guarded(async () => {
      await setGiftCardDisabled({
        key: `admin:${input.requestId}`,
        cardId: input.id,
        disabled: input.disabled,
        actor: user.email ?? user.id,
        reason: input.reason,
      });
      refresh(input.id);
      return ok(undefined, input.disabled ? "Card disabled" : "Card enabled");
    })
);

export const revealGiftCardCodeAction = adminFormAction(
  "revealGiftCardCode",
  z.object({ id: z.uuid() }),
  async ({ id }) => {
    if (!hasGiftCardSecret()) return fail(NO_SECRET);
    const { data, error } = await getGiftCardSecrets(id);
    if (error) throw new Error(error);
    if (!data) return fail("Gift card not found.");
    try {
      return ok({ code: readGiftCardCode(data) }, "Code shown");
    } catch {
      return fail("This code can't be read. GIFT_CARD_SECRET may have changed since the card was issued.");
    }
  }
);

export const findGiftCardAction = adminFormAction(
  "findGiftCard",
  z.object({
    code: z.string().refine((value) => normaliseGiftCardCode(value) !== null, "Enter all 16 characters of the code."),
  }),
  async ({ code }) => {
    if (!hasGiftCardSecret()) return fail(NO_SECRET);
    const card = await findGiftCardByCode(code);
    return card ? ok({ id: card.id }, "Card found") : fail("No card has this code.");
  }
);
