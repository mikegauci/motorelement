"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { adminFormAction, fail, ok } from "@/lib/admin/action";
import { setCommissionCancelled } from "@/lib/creators/commission";
import { CREATOR_DECISIONS, decideCreator } from "@/lib/creators/decide";
import { eraseCreator } from "@/lib/creators/erase";
import { cancelPayout, markPayoutPaid, openPayout } from "@/lib/creators/payouts";
import { requestPaypalChange } from "@/lib/creators/paypal";
import { CREATORS_TAG, setCreatorsEnabled } from "@/lib/creators/settings";

const PATHNAME = "/admin/creators";

const emailField = z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email."));

function finish(outcome: { ok: boolean; message: string }) {
  revalidatePath(PATHNAME, "layout");
  return outcome.ok ? ok(undefined, outcome.message) : fail(outcome.message);
}

export const setCreatorsAction = adminFormAction(
  "setCreatorsEnabled",
  z.object({ enabled: z.enum(["true", "false"]).transform((value) => value === "true") }),
  async ({ enabled }, { user }) => {
    await setCreatorsEnabled(enabled, user.email ?? user.id);
    updateTag(CREATORS_TAG);
    revalidatePath(PATHNAME);
    return ok(undefined, enabled ? "The creator programme is on" : "The creator programme is off");
  }
);

export const decideCreatorAction = adminFormAction(
  "decideCreator",
  z.object({ id: z.uuid(), decision: z.enum(CREATOR_DECISIONS) }),
  async ({ id, decision }, { user }) => finish(await decideCreator(id, decision, user.email ?? user.id))
);

export const openPayoutAction = adminFormAction(
  "openCreatorPayout",
  z.object({ id: z.uuid() }),
  async ({ id }, { user }) => finish(await openPayout(id, user.email ?? user.id))
);

export const markPayoutPaidAction = adminFormAction(
  "markCreatorPayoutPaid",
  z.object({ id: z.uuid(), reference: z.string().trim().max(100, "Keep it under 100 characters.").default("") }),
  async ({ id, reference }, { user }) => finish(await markPayoutPaid(id, reference, user.email ?? user.id))
);

export const cancelPayoutAction = adminFormAction(
  "cancelCreatorPayout",
  z.object({ id: z.uuid() }),
  async ({ id }) => finish(await cancelPayout(id))
);

export const cancelCommissionAction = adminFormAction(
  "cancelCreatorCommission",
  z.object({
    orderId: z.uuid(),
    reason: z.string().trim().min(1, "Say why.").max(500, "Keep it under 500 characters.").optional(),
  }),
  async ({ orderId, reason }, { user }) => {
    const changed = await setCommissionCancelled(orderId, reason ?? null, user.email ?? user.id);
    return finish(
      changed
        ? { ok: true, message: reason ? "Commission cancelled" : "Commission restored" }
        : { ok: false, message: "This commission has changed. Refresh and try again." }
    );
  }
);

export const requestPaypalAction = adminFormAction(
  "requestCreatorPaypal",
  z.object({ id: z.uuid(), paypalEmail: emailField }),
  async ({ id, paypalEmail }) => finish(await requestPaypalChange(id, paypalEmail))
);

export const eraseCreatorAction = adminFormAction(
  "eraseCreator",
  z.object({ id: z.uuid(), confirmEmail: emailField }),
  async ({ id, confirmEmail }, { user }) => finish(await eraseCreator(id, confirmEmail, user.email ?? user.id))
);
