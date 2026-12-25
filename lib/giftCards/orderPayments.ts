import { captureServerError } from "@/lib/observability/server";
import { closeUsedUpPromotion, deleteOrderCoupon } from "@/lib/stripe/checkoutCode";
import { getStripe, isStripeTestMode, type Stripe } from "@/lib/stripe/client";
import { addOrderEvent, getOrderById, transitionOrderStatus } from "@/lib/supabase/queries/orders";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Order, OrderStatus } from "@/types/order";
import { callGiftCardFunction } from "./balance";

const MINUTE = 60 * 1000;
const SWEEP_AFTER_MS = 35 * MINUTE;
const NO_SESSION_AFTER_MS = 2 * 60 * MINUTE;
const OTHER_MODE_AFTER_MS = 48 * 60 * MINUTE;
const SWEEP_LIMIT = 200;

export function holdOrderGiftCards(input: {
  orderId: string;
  cardIds: string[];
  amount: number;
  discount: number;
  promotion: { id: string; code: string; usesLeft: number | null; firstOrder: boolean } | null;
}) {
  return callGiftCardFunction<null>("hold_order_gift_cards", {
    p_order_id: input.orderId,
    p_card_ids: input.cardIds,
    p_amount: input.amount,
    p_test_mode: isStripeTestMode(),
    p_discount: input.discount,
    p_discount_code: input.promotion?.code ?? null,
    p_promotion_code_id: input.promotion?.id ?? null,
    p_code_uses_left: input.promotion?.usesLeft ?? null,
    p_first_order: input.promotion?.firstOrder ?? false,
  });
}

export function captureOrderGiftCards(orderId: string) {
  return callGiftCardFunction<number>("capture_order_gift_cards", { p_order_id: orderId });
}

export async function releaseOrderGiftCards(orderId: string) {
  const { data, error } = await requireServiceClient()
    .from("gift_card_holds")
    .select("id")
    .eq("order_id", orderId)
    .eq("status", "held")
    .limit(1);
  if (error) throw new Error(`Gift card holds: ${error.message}`);
  if (data.length === 0) return;
  await callGiftCardFunction<null>("release_order_gift_cards", { p_order_id: orderId });
  await deleteOrderCoupon(orderId);
}

export function refundOrderGiftCards(input: {
  key: string;
  orderId: string;
  amount: number;
  actor: string;
  reason: string;
}) {
  return callGiftCardFunction<unknown>("refund_order_gift_cards", {
    p_key: input.key,
    p_order_id: input.orderId,
    p_amount: input.amount,
    p_actor: input.actor,
    p_reason: input.reason || null,
  });
}

export function recordOrderCardRefund(orderId: string, cardRefunded: number) {
  return callGiftCardFunction<null>("record_order_card_refund", {
    p_order_id: orderId,
    p_card_refunded: cardRefunded,
  });
}

export async function giftCardRefundState(orderId: string): Promise<{ amount: number; amountRefunded: number }> {
  const { data, error } = await requireServiceClient()
    .from("gift_card_holds")
    .select("amount, refunded")
    .eq("order_id", orderId)
    .eq("status", "captured");
  if (error) throw new Error(`Gift card holds: ${error.message}`);
  return {
    amount: data.reduce((sum, hold) => sum + hold.amount, 0),
    amountRefunded: data.reduce((sum, hold) => sum + hold.refunded, 0),
  };
}

export async function finishGiftCardOrder(order: Pick<Order, "id" | "promotionCodeId">) {
  await deleteOrderCoupon(order.id);
  if (!order.promotionCodeId) return;
  await closeUsedUpPromotion(order.promotionCodeId).catch((error) =>
    captureServerError(error, "gift_cards", { step: "close_code", orderId: order.id })
  );
}

async function closeOrder(orderId: string, status: OrderStatus, message: string) {
  await releaseOrderGiftCards(orderId);
  const { updated, error } = await transitionOrderStatus(orderId, ["pending"], status);
  if (error) throw new Error(`Close gift card order: ${error}`);
  if (updated) await addOrderEvent({ orderId, type: "checkout_expired", message });
}

export async function closeOpenCheckout(orderId: string, message: string): Promise<void> {
  const { data: order, error } = await getOrderById(orderId);
  if (error) throw new Error(`Order lookup failed: ${error}`);
  if (order?.status !== "pending" || !order.stripeSessionId) return;
  const { sessions } = getStripe().checkout;
  let session = await sessions.retrieve(order.stripeSessionId);
  if (session.status === "open") {
    session = await sessions.expire(session.id).catch(() => sessions.retrieve(session.id));
  }
  if (session.status === "expired") await closeOrder(orderId, "expired", message);
}

async function paymentFailed(session: Stripe.Checkout.Session) {
  if (session.status !== "complete" || session.payment_status !== "unpaid" || !session.payment_intent) return false;
  const id = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent.id;
  const intent = await getStripe().paymentIntents.retrieve(id);
  return intent.status === "canceled" || intent.status === "requires_payment_method";
}

async function sweepOrder(order: Order, age: number): Promise<"released" | "kept" | "unprocessed"> {
  if (order.paidAt) {
    await captureOrderGiftCards(order.id);
    return "kept";
  }
  if (!order.stripeSessionId) {
    if (age < NO_SESSION_AFTER_MS) return "kept";
    await closeOrder(order.id, "cancelled", "Checkout never started, gift card balance released");
    return "released";
  }
  const testSession = order.stripeSessionId.startsWith("cs_test_");
  if (testSession !== isStripeTestMode()) {
    if (!testSession || age < OTHER_MODE_AFTER_MS) return "kept";
    await closeOrder(order.id, "expired", "Old test checkout, gift card balance released");
    return "released";
  }
  const session = await getStripe().checkout.sessions.retrieve(order.stripeSessionId);
  if (session.status === "expired") {
    await closeOrder(order.id, "expired", "Checkout expired, gift card balance released");
    return "released";
  }
  if (await paymentFailed(session)) {
    await closeOrder(order.id, "cancelled", "Payment failed, gift card balance released");
    return "released";
  }
  return session.status === "complete" && session.payment_status !== "unpaid" ? "unprocessed" : "kept";
}

async function closeUsedUpCodes() {
  const { data, error } = await requireServiceClient()
    .from("orders")
    .select("promotion_code_id")
    .not("promotion_code_id", "is", null)
    .gte("paid_at", new Date(Date.now() - 24 * 60 * MINUTE).toISOString());
  if (error) throw new Error(`Discount code orders: ${error.message}`);
  let closed = 0;
  for (const id of Array.from(new Set(data.map((row) => row.promotion_code_id)))) {
    if (!id) continue;
    try {
      if (await closeUsedUpPromotion(id)) closed += 1;
    } catch (failure) {
      console.error("[gift-cards] discount code check failed", id, failure);
    }
  }
  return closed;
}

export async function sweepGiftCardHolds() {
  const { data: holds, error } = await requireServiceClient()
    .from("gift_card_holds")
    .select("order_id, created_at")
    .eq("status", "held")
    .not("order_id", "is", null)
    .lt("created_at", new Date(Date.now() - SWEEP_AFTER_MS).toISOString())
    .order("created_at", { ascending: true })
    .limit(SWEEP_LIMIT);
  if (error) throw new Error(`Gift card holds: ${error.message}`);

  const oldest = new Map<string, number>();
  for (const hold of holds) {
    if (hold.order_id && !oldest.has(hold.order_id)) oldest.set(hold.order_id, Date.parse(hold.created_at));
  }
  const result = { checked: oldest.size, released: 0, unprocessed: 0, failed: 0 };
  for (const [orderId, createdAt] of Array.from(oldest)) {
    try {
      const { data: order, error: orderError } = await getOrderById(orderId);
      if (orderError || !order) throw new Error(`Order lookup failed: ${orderError ?? "missing"}`);
      const outcome = await sweepOrder(order, Date.now() - createdAt);
      if (outcome === "released") result.released += 1;
      if (outcome === "unprocessed") {
        result.unprocessed += 1;
        await captureServerError(new Error("Paid gift card order was not processed by the webhook"), "gift_cards", {
          orderId,
        });
      }
    } catch (failure) {
      result.failed += 1;
      await captureServerError(failure, "gift_cards", { step: "sweep", orderId });
    }
  }
  return { ...result, codesClosed: await closeUsedUpCodes() };
}
