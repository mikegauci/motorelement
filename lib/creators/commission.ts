import { captureServerError } from "@/lib/observability/server";
import { isStripeTestMode } from "@/lib/stripe/client";
import { requireServiceClient } from "@/lib/supabase/storage";
import { sendCommissionEmail } from "./moneyEmails";
import { CREATOR_COMMISSION_PERCENT, CREATOR_PAYABLE_DAYS } from "./terms";

export async function settleCreatorCommission(orderId: string): Promise<void> {
  const db = requireServiceClient();
  const { data, error } = await db.rpc("settle_creator_commission", {
    p_order_id: orderId,
    p_rate: CREATOR_COMMISSION_PERCENT,
    p_payable_days: CREATOR_PAYABLE_DAYS,
  });
  if (error) throw new Error(`Creator commission: ${error.message}`);
  if (!(data as { created: boolean } | null)?.created) return;
  const { data: commission, error: lookupError } = await db
    .from("creator_commissions")
    .select("*")
    .eq("order_id", orderId)
    .single();
  if (lookupError) throw new Error(`Creator commission lookup: ${lookupError.message}`);
  await sendCommissionEmail(commission);
}

export async function settleCreatorCommissionSafely(orderId: string): Promise<void> {
  await settleCreatorCommission(orderId).catch(async (error) => {
    console.error("[creators] settle failed", orderId, error instanceof Error ? error.message : error);
    await captureServerError(error, "creators", { step: "settle", orderId });
  });
}

export async function settleDueCommissions(): Promise<number> {
  const { data, error } = await requireServiceClient().rpc("creator_orders_to_settle", {
    p_test_mode: isStripeTestMode(),
    p_rate: CREATOR_COMMISSION_PERCENT,
  });
  if (error) throw new Error(`Creator commission sweep: ${error.message}`);
  const orderIds = data as string[];
  for (const orderId of orderIds) await settleCreatorCommissionSafely(orderId);
  return orderIds.length;
}

export async function setCommissionCancelled(orderId: string, reason: string | null, actor: string): Promise<boolean> {
  const { data, error } = await requireServiceClient().rpc("set_creator_commission_cancelled", {
    p_order_id: orderId,
    p_reason: reason,
    p_actor: actor,
  });
  if (error) throw new Error(`Creator commission cancel: ${error.message}`);
  return data === true;
}
