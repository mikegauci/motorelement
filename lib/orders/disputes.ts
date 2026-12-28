import { disputeState } from "@/lib/giftCards/disputes";
import { getStripe, type Stripe } from "@/lib/stripe/client";
import { requireServiceClient } from "@/lib/supabase/storage";
import { settleOrderRewards } from "./settleRewards";

export async function handleOrderDispute(dispute: Stripe.Dispute): Promise<void> {
  const paymentId = typeof dispute.payment_intent === "string" ? dispute.payment_intent : dispute.payment_intent?.id;
  if (!paymentId) return;
  const chargeId = typeof dispute.charge === "string" ? dispute.charge : dispute.charge.id;
  const { data: disputes } = await getStripe().disputes.list({ charge: chargeId, limit: 100 });
  const { data: orderId, error } = await requireServiceClient().rpc("record_order_dispute", {
    p_payment_id: paymentId,
    p_dispute_id: dispute.id,
    p_status: disputeState(disputes.length > 0 ? disputes : [dispute]),
  });
  if (error) throw new Error(`Order dispute: ${error.message}`);
  if (orderId) await settleOrderRewards(orderId);
}
