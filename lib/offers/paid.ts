import type { Stripe } from "@/lib/stripe/client";
import { claimStripeEvent, completeStripeEvent, releaseStripeEvent } from "@/lib/stripe/webhookEvents";
import { addOrderEvent, getOrderById, markOrderPaid } from "@/lib/supabase/queries/orders";
import { fulfillOrder } from "@/lib/orders/fulfillOrder";
import { sendNewOrderAlert } from "@/lib/email/sendNewOrderAlert";
import { sendOrderEmail } from "@/lib/email/sendOrderEmail";
import { stopMarketingAfterPurchase } from "@/lib/marketing/queue";

export async function finishOffer(id: string) {
  // Reload after the payment transaction, which decides whether shipping can be combined.
  const { data: child } = await getOrderById(id);
  if (!child?.offerParentId) throw new Error("Missing linked order");
  if (child.status === "paid" && !child.combinedShipping) await fulfillOrder(child);
  await addOrderEvent({
    orderId: child.offerParentId,
    type: "offer_purchased",
    message: child.combinedShipping
      ? "Matching item added to this shipment"
      : "Matching item ordered separately",
    data: { orderId: child.id, stage: child.offerStage, total: child.total },
  });
  await sendOrderEmail(id, "order_confirmation");
  await sendNewOrderAlert(id);
}

export async function settleCard(intent: Stripe.PaymentIntent) {
  const { offerOrder, offerParent } = intent.metadata;
  if (!offerOrder || !offerParent || intent.status !== "succeeded") return;
  // The synchronous response and webhook may arrive in either order.
  const key = "offer-" + intent.id;
  const claim = await claimStripeEvent(key, "payment_intent.succeeded");
  if (claim === "duplicate") return;
  if (claim === "in_progress") throw new Error("Card payment is being settled");
  try {
    const [{ data: child }, { data: parent }] = await Promise.all([
      getOrderById(offerOrder),
      getOrderById(offerParent),
    ]);
    if (
      !parent?.customerEmail ||
      !parent.shippingAddress ||
      child?.offerParentId !== parent.id ||
      !child.stripeSessionId?.startsWith("offer_") ||
      child.total !== intent.amount_received ||
      intent.currency !== "usd" ||
      (child.stripePaymentId && child.stripePaymentId !== intent.id)
    )
      throw new Error("Offer payment mismatch");
    const { updated, error } = await markOrderPaid(child.id, {
      stripePaymentId: intent.id,
      customerId: parent.customerId,
      customerEmail: parent.customerEmail,
      shippingAddress: parent.shippingAddress,
      amountDiscount: 0,
      discountCode: null,
    });
    if (error) throw new Error(error);
    if (updated || child.status === "paid") {
      await stopMarketingAfterPurchase(parent.customerEmail, child.id);
      await addOrderEvent({
        orderId: child.id,
        type: "paid",
        message: "Paid with saved card",
        data: { parentId: parent.id },
      });
      await finishOffer(child.id);
    }
    await completeStripeEvent(key);
  } catch (e) {
    await releaseStripeEvent(key);
    throw e;
  }
}
