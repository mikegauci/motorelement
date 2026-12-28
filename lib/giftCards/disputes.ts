import { sendAdminAlert } from "@/lib/email/sendAdminAlert";
import { captureServerError } from "@/lib/observability/server";
import { orderRef } from "@/lib/orders/orderRef";
import { getStripe, type Stripe } from "@/lib/stripe/client";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Tables } from "@/types/supabase";
import { availableBalance, callGiftCardFunction } from "./balance";
import { formatGiftValue, purchaseReference } from "./options";
import { closeOpenCheckout } from "./orderPayments";
import { giftCardPurchaseId } from "./purchases";

type DisputeState = "open" | "won" | "lost";

const NOT_LOST = new Set<string>(["won", "warning_closed", "prevented"]);

const SUBJECT: Record<DisputeState, string> = {
  open: "Payment disputed",
  won: "Dispute won",
  lost: "Dispute lost",
};

export function disputeState(disputes: Pick<Stripe.Dispute, "status">[]): DisputeState {
  if (disputes.some((dispute) => dispute.status === "lost")) return "lost";
  return disputes.every((dispute) => NOT_LOST.has(dispute.status)) ? "won" : "open";
}

async function ordersPaidByCard(cardId: string) {
  const db = requireServiceClient();
  const { data: holds, error } = await db
    .from("gift_card_holds")
    .select("order_id, amount, refunded, status")
    .eq("gift_card_id", cardId)
    .in("status", ["held", "captured"])
    .not("order_id", "is", null);
  if (error) throw new Error(`Gift card holds: ${error.message}`);
  if (holds.length === 0) return [];
  const ids = Array.from(new Set(holds.flatMap((hold) => hold.order_id ?? [])));
  const orders = await db.from("orders").select("id, order_number, status").in("id", ids);
  if (orders.error) throw new Error(`Gift card orders: ${orders.error.message}`);
  return orders.data.map((order) => {
    const own = holds.filter((hold) => hold.order_id === order.id);
    return {
      id: order.id,
      ref: orderRef({ id: order.id, orderNumber: order.order_number }),
      status: order.status.replace(/_/g, " "),
      held: own.some((hold) => hold.status === "held"),
      spent: own
        .filter((hold) => hold.status === "captured")
        .reduce((sum, hold) => sum + hold.amount - hold.refunded, 0),
    };
  });
}

function nextStep(state: DisputeState, active: boolean, hasOrders: boolean) {
  if (state === "won") {
    return active
      ? "Nothing to do. The card works again."
      : "The card was also disabled by staff or a refund, so it stays off.";
  }
  const card =
    state === "open"
      ? "Answer the dispute in Stripe. The card unfreezes by itself if you win."
      : "The card stays frozen.";
  return hasOrders ? `${card} Decide whether to stop the orders above. Nothing was cancelled.` : card;
}

export async function handleGiftCardDispute(dispute: Stripe.Dispute, eventId: string): Promise<void> {
  const stripe = getStripe();
  const chargeId = typeof dispute.charge === "string" ? dispute.charge : dispute.charge.id;
  const purchaseId = giftCardPurchaseId(await stripe.charges.retrieve(chargeId));
  if (!purchaseId) return;

  const { data: disputes } = await stripe.disputes.list({ charge: chargeId, limit: 100 });
  const state = disputeState(disputes.length > 0 ? disputes : [dispute]);
  const purchase = await callGiftCardFunction<Tables<"gift_card_purchases">>("set_gift_card_dispute", {
    p_purchase_id: purchaseId,
    p_status: state,
    p_key: `${eventId}:${state}`,
  });
  if (!purchase.gift_card_id) return;

  const orders = await ordersPaidByCard(purchase.gift_card_id);
  if (state !== "won") {
    for (const order of orders.filter((entry) => entry.held)) {
      await closeOpenCheckout(order.id, "Closed because the gift card's payment was disputed").catch((error) =>
        captureServerError(error, "gift_cards", { step: "dispute_checkout", orderId: order.id })
      );
    }
  }

  const { data: card, error } = await requireServiceClient()
    .from("gift_cards")
    .select("balance, held, status")
    .eq("id", purchase.gift_card_id)
    .single();
  if (error) throw new Error(`Gift card lookup failed: ${error.message}`);
  const spent = orders.filter((order) => order.spent > 0);
  await sendAdminAlert({
    subject: `${SUBJECT[state]}: gift card ${purchaseReference(purchase.purchase_number)}`,
    giftCardId: purchase.gift_card_id,
    lines: [
      ["Card", card.status === "active" ? "Active" : "Frozen"],
      ["Balance left", formatGiftValue(availableBalance(card))],
      ["Buyer", purchase.buyer_email],
      ...spent.map((order): [string, string] => [
        `Order ${order.ref}`,
        `${formatGiftValue(order.spent)} from this card, ${order.status}`,
      ]),
      ["Next step", nextStep(state, card.status === "active", spent.length > 0)],
    ],
  });
}
