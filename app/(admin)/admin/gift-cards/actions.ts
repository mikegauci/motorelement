"use server";

import { revalidatePath, updateTag } from "next/cache";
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
import { correctGiftCardRecipient, queueGiftCardEmail, sendDueGiftCardEmails } from "@/lib/giftCards/deliveries";
import { recipientEmailSchema } from "@/lib/giftCards/purchaseInput";
import { GIFT_CARD_SALES_TAG, setGiftCardSales, setGiftCardSpending } from "@/lib/giftCards/sales";
import { getCustomerIdByEmail } from "@/lib/supabase/queries/customers";
import { getGiftCardSecrets, getPurchaseForCard } from "@/lib/supabase/queries/giftCards";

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

export const setGiftCardSalesAction = adminFormAction(
  "setGiftCardSales",
  z.object({ enabled: z.enum(["true", "false"]).transform((value) => value === "true") }),
  async ({ enabled }, { user }) => {
    if (enabled && !hasGiftCardSecret()) return fail(NO_SECRET);
    await setGiftCardSales(enabled, user.email ?? user.id);
    updateTag(GIFT_CARD_SALES_TAG);
    revalidatePath("/", "layout");
    return ok(undefined, enabled ? "Gift card sales are on" : "Gift card sales are off");
  }
);

export const setGiftCardSpendingAction = adminFormAction(
  "setGiftCardSpending",
  z.object({ enabled: z.enum(["true", "false"]).transform((value) => value === "true") }),
  async ({ enabled }, { user }) => {
    if (enabled && !hasGiftCardSecret()) return fail(NO_SECRET);
    await setGiftCardSpending(enabled, user.email ?? user.id);
    revalidatePath(PATHNAME);
    return ok(undefined, enabled ? "Customers can spend gift cards" : "Gift card spending is off");
  }
);

async function activePurchase(cardId: string) {
  const { data, error } = await getPurchaseForCard(cardId);
  if (error) throw new Error(error);
  return data?.status === "paid" ? data : null;
}

export const resendGiftCardEmailAction = adminFormAction(
  "resendGiftCardEmail",
  z.object({ requestId, id: z.uuid(), kind: z.enum(["delivery", "receipt"]) }),
  async (input, { user }) => {
    if (!hasGiftCardSecret()) return fail(NO_SECRET);
    const purchase = await activePurchase(input.id);
    const recipient = input.kind === "delivery" ? purchase?.recipient_email : purchase?.buyer_email;
    if (!purchase || !recipient) return fail("There is no active purchase to send.");
    const { data: card, error } = await getGiftCardSecrets(input.id);
    if (error) throw new Error(error);
    if (card?.status !== "active") return fail("This card is disabled. Enable it before you resend it.");

    const { queued } = await queueGiftCardEmail({
      id: input.requestId,
      purchaseId: purchase.id,
      kind: input.kind,
      recipient,
      actor: user.email ?? user.id,
    });
    if (!queued) return fail("This email is already scheduled or being sent.");
    await sendDueGiftCardEmails({ purchaseId: purchase.id });
    refresh(input.id);
    const sent = (await activePurchase(input.id))?.emails.find((email) => email.id === input.requestId);
    return sent?.status === "sent"
      ? ok(undefined, `Sent to ${recipient}`)
      : fail("It couldn't be sent just now. We'll keep trying, and the email history shows the result.");
  }
);

export const correctGiftCardRecipientAction = adminFormAction(
  "correctGiftCardRecipient",
  z.object({ id: z.uuid(), email: recipientEmailSchema }),
  async ({ id, email }, { user }) => {
    const purchase = await activePurchase(id);
    if (!purchase) return fail("There is no active purchase to change.");
    if (purchase.recipient_email === email) {
      return fail("Check the highlighted fields.", { email: ["This is already the recipient's email."] });
    }
    const result = await correctGiftCardRecipient(purchase.id, email, user.email ?? user.id);
    refresh(id);
    if (result === "in_progress") return fail("The email is being sent right now. Try again in a few minutes.");
    if (result === "inactive") return fail("There is no active purchase to change.");
    return ok(
      undefined,
      result === "moved" ? "Email changed. The waiting delivery now goes there." : "Email changed. Resend the card to deliver it."
    );
  }
);
