"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminFormAction, fail, ok } from "@/lib/admin/action";
import { decideCommission } from "@/lib/customersCorner/commission";
import { cancelOwnerPayout, markOwnerPayoutPaid, openOwnerPayout } from "@/lib/customersCorner/ownerPayouts";
import { OWNER_PAYOUTS_PATH } from "@/lib/customersCorner/terms";
import { settleOrderRewards } from "@/lib/orders/settleRewards";

function finish(outcome: { ok: boolean; message: string }) {
  revalidatePath(OWNER_PAYOUTS_PATH, "layout");
  return outcome.ok ? ok(undefined, outcome.message) : fail(outcome.message);
}

export const openOwnerPayoutAction = adminFormAction(
  "openCornerPayout",
  z.object({ id: z.uuid() }),
  async ({ id }, { user }) => finish(await openOwnerPayout(id, user.email ?? user.id))
);

export const markOwnerPayoutPaidAction = adminFormAction(
  "markCornerPayoutPaid",
  z.object({ id: z.uuid(), reference: z.string().trim().max(100, "Keep it under 100 characters.").default("") }),
  async ({ id, reference }, { user }) => finish(await markOwnerPayoutPaid(id, reference, user.email ?? user.id))
);

export const cancelOwnerPayoutAction = adminFormAction(
  "cancelCornerPayout",
  z.object({ id: z.uuid() }),
  async ({ id }) => finish(await cancelOwnerPayout(id))
);

export const decideSaleAction = adminFormAction(
  "decideCornerSale",
  z.discriminatedUnion("status", [
    z.object({ id: z.uuid(), status: z.literal("ok") }),
    z.object({
      id: z.uuid(),
      status: z.literal("cancelled"),
      reason: z.string().trim().min(1, "Say why.").max(500, "Keep it under 500 characters."),
    }),
  ]),
  async ({ id, ...decision }, { user }) => {
    const orderId = await decideCommission(id, decision, user.email ?? user.id);
    if (!orderId) return finish({ ok: false, message: "This sale has changed. Refresh and try again." });
    await settleOrderRewards(orderId);
    return finish({ ok: true, message: decision.status === "ok" ? "The owner earns from this sale" : "Commission cancelled" });
  }
);
