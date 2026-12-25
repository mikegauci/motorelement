"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminFormAction, fail, ok } from "@/lib/admin/action";
import { hasGiftCardSecret } from "@/lib/giftCards/codes";
import { setReferralsEnabled } from "@/lib/referrals/settings";
import { settleReferral } from "@/lib/referrals/settle";
import { requireServiceClient } from "@/lib/supabase/storage";

const PATHNAME = "/admin/referrals";
const NO_SECRET = "GIFT_CARD_SECRET is not set, so credit can't be created.";

const flag = z.enum(["true", "false"]).transform((value) => value === "true");

export const setReferralsAction = adminFormAction(
  "setReferralsEnabled",
  z.object({ enabled: flag }),
  async ({ enabled }, { user }) => {
    if (enabled && !hasGiftCardSecret()) return fail(NO_SECRET);
    await setReferralsEnabled(enabled, user.email ?? user.id);
    revalidatePath(PATHNAME);
    return ok(undefined, enabled ? "Refer a friend is on" : "Refer a friend is off");
  }
);

export const decideReferralAction = adminFormAction(
  "decideReferral",
  z.object({ id: z.uuid(), approve: flag }),
  async ({ id, approve }, { user }) => {
    if (approve && !hasGiftCardSecret()) return fail(NO_SECRET);
    const { data: orderId, error } = await requireServiceClient().rpc("decide_referral", {
      p_id: id,
      p_approve: approve,
      p_actor: user.email ?? user.id,
    });
    if (error) throw new Error(`Referral decision: ${error.message}`);
    revalidatePath(PATHNAME);
    if (!orderId) return fail("This referral was already decided. Refresh to see its status.");
    if (!approve) return ok(undefined, "Referral rejected");
    const settled = await settleReferral(orderId);
    return ok(
      undefined,
      settled?.to === "released"
        ? "Approved. The credit was released."
        : settled?.to === "pending"
          ? "Approved. The credit is released once the order is delivered."
          : "Approved, but no credit was released. See the status."
    );
  }
);
