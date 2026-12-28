import { encryptGiftCardCode, generateGiftCardCode, hashGiftCardCode } from "@/lib/giftCards/codes";
import { captureServerError } from "@/lib/observability/server";
import { isStripeTestMode } from "@/lib/stripe/client";
import { requireServiceClient } from "@/lib/supabase/storage";
import { alertSalesInReview, sendSaleEmails } from "./ownerEmails";

async function settleCornerCommission(orderId: string): Promise<void> {
  const db = requireServiceClient();
  const { error } = await db.rpc("settle_corner_commission", { p_order_id: orderId });
  if (error) throw new Error(`Corner commission: ${error.message}`);
  const { data, error: lookupError } = await db.from("customers_corner_commissions").select("*").eq("order_id", orderId);
  if (lookupError) throw new Error(`Corner commission lookup: ${lookupError.message}`);
  await alertSalesInReview(data);
  await sendSaleEmails(data);
}

export async function settleCornerCommissionSafely(orderId: string): Promise<void> {
  await settleCornerCommission(orderId).catch(async (error) => {
    console.error("[customers-corner] commission settling failed", orderId, error instanceof Error ? error.message : error);
    await captureServerError(error, "customers_corner", { step: "commission", orderId });
  });
}

export async function settleDueCornerCommissions(): Promise<number> {
  const { data, error } = await requireServiceClient().rpc("corner_orders_to_settle", { p_test_mode: isStripeTestMode() });
  if (error) throw new Error(`Corner commission sweep: ${error.message}`);
  for (const orderId of data) await settleCornerCommissionSafely(orderId);
  return data.length;
}

async function settleOwnerCredit(ownerId: string): Promise<{ added: number; taken: number }> {
  const code = generateGiftCardCode();
  const { data, error } = await requireServiceClient().rpc("settle_corner_credit", {
    p_owner_id: ownerId,
    p_code_hash: hashGiftCardCode(code),
    p_code_encrypted: encryptGiftCardCode(code),
    p_code_last4: code.slice(-4),
  });
  if (error) throw new Error(`Corner credit: ${error.message}`);
  return data as unknown as { added: number; taken: number };
}

export async function settleOwnerCreditSafely(ownerId: string): Promise<void> {
  await settleOwnerCredit(ownerId).catch((error) =>
    captureServerError(error, "customers_corner", { step: "credit", ownerId })
  );
}

export async function settleDueCredits(): Promise<number> {
  const { data, error } = await requireServiceClient().rpc("corner_credits_to_settle", { p_test_mode: isStripeTestMode() });
  if (error) throw new Error(`Corner credit sweep: ${error.message}`);
  for (const ownerId of data) await settleOwnerCreditSafely(ownerId);
  return data.length;
}

export async function decideCommission(
  id: string,
  decision: { status: "ok" } | { status: "cancelled"; reason: string },
  actor: string
): Promise<string | null> {
  const { data, error } = await requireServiceClient().rpc("decide_corner_commission", {
    p_id: id,
    p_status: decision.status,
    p_reason: decision.status === "cancelled" ? decision.reason : null,
    p_actor: actor,
  });
  if (error) throw new Error(`Corner commission decision: ${error.message}`);
  return data;
}
