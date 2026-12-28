import { finishOffer, settleCard } from "@/lib/offers/paid";
import { after, NextResponse } from "next/server";
import { getStripe, Stripe } from "@/lib/stripe/client";
import { promotionCodeForSession } from "@/lib/stripe/discounts";
import {
  claimStripeEvent,
  completeStripeEvent,
  releaseStripeEvent,
} from "@/lib/stripe/webhookEvents";
import {
  addOrderEvent,
  getOrderById,
  getOrderByStripePaymentId,
  markOrderPaid,
  recordOrderAmountRefunded,
  transitionOrderStatus,
} from "@/lib/supabase/queries/orders";
import { upsertCustomerByEmail } from "@/lib/supabase/queries/customers";
import { recordCheckoutConsent } from "@/lib/customers/consent";
import { scheduleCheckoutRecovery, stopMarketingAfterPurchase } from "@/lib/marketing/queue";
import { fulfillOrder } from "@/lib/orders/fulfillOrder";
import { sendAdminAlert } from "@/lib/email/sendAdminAlert";
import { sendNewOrderAlert } from "@/lib/email/sendNewOrderAlert";
import { sendOrderEmail } from "@/lib/email/sendOrderEmail";
import { findDropViolations } from "@/lib/drops/verifyPaidOrder";
import {
  completeGiftCardPurchase,
  deleteUnpaidPurchase,
  giftCardPurchaseId,
  refundGiftCardPurchase,
} from "@/lib/giftCards/purchases";
import { handleGiftCardDispute } from "@/lib/giftCards/disputes";
import {
  captureOrderGiftCards,
  finishGiftCardOrder,
  giftCardRefundState,
  recordOrderCardRefund,
  releaseOrderGiftCards,
} from "@/lib/giftCards/orderPayments";
import { isCarSlug } from "@/lib/cars/path";
import { attributeOrderToCode } from "@/lib/creators/creators";
import { settleOrderFees } from "@/lib/customersCorner/listingFees";
import {
  completeListingFee,
  deleteUnpaidFee,
  listingFeeId,
  publishPaidFee,
  refundListingFee,
} from "@/lib/customersCorner/ownerDesigns";
import { handleOrderDispute } from "@/lib/orders/disputes";
import { settleOrderRewards } from "@/lib/orders/settleRewards";
import type { Order, OrderShippingAddress } from "@/types/order";
import {
  captureServerError,
  captureServerEvent,
  validAnalyticsId,
  withErrorCapture,
} from "@/lib/observability/server";

export const runtime = "nodejs";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function paymentIntentId(session: Stripe.Checkout.Session): string | null {
  return typeof session.payment_intent === "string"
    ? session.payment_intent
    : session.payment_intent?.id ?? null;
}

function promotionCodeId(session: Stripe.Checkout.Session): string | null {
  const promotion = session.discounts?.find((discount) => discount.promotion_code)?.promotion_code;
  return typeof promotion === "string" ? promotion : promotion?.id ?? null;
}

function shippingAddressFrom(
  session: Stripe.Checkout.Session
): OrderShippingAddress | null {
  const shipping = session.collected_information?.shipping_details;
  const address = shipping?.address;
  if (!address?.line1 || !address.country) return null;
  return {
    name: shipping?.name ?? session.customer_details?.name ?? "",
    phone: session.customer_details?.phone ?? null,
    line1: address.line1,
    line2: address.line2 ?? null,
    city: address.city ?? "",
    state: address.state ?? null,
    postalCode: address.postal_code ?? "",
    country: address.country,
  };
}

async function recoveredOrderId(session: Stripe.Checkout.Session): Promise<string | null> {
  if (!session.recovered_from) return null;
  const original = await getStripe().checkout.sessions.retrieve(session.recovered_from);
  return original.metadata?.orderId ?? null;
}

async function takeGiftCards(order: Order, session: Stripe.Checkout.Session): Promise<number> {
  if (
    session.id !== order.stripeSessionId ||
    session.amount_total !== order.total - order.amountDiscount - order.giftCardAmount ||
    session.currency !== "usd"
  ) {
    throw new Error("Gift card order checkout mismatch");
  }
  if (order.status !== "pending" && order.status !== "expired" && order.status !== "paid") return 0;
  return captureOrderGiftCards(order.id);
}

async function holdUnderpaidOrder(order: Order, shortfall: number, email: string | null, event: Stripe.Event) {
  const { error } = await transitionOrderStatus(order.id, ["paid"], "fulfillment_failed");
  if (error) throw new Error(`Gift card hold failed: ${error}`);
  const missing = `$${(shortfall / 100).toFixed(2)}`;
  await addOrderEvent({
    orderId: order.id,
    type: "gift_card_short",
    message: `Paid after its gift card hold was released; ${missing} could not be taken from the card`,
    data: { shortfall },
    stripeEventId: event.id,
  });
  await sendAdminAlert({
    subject: `Order ${order.id} is ${missing} short on its gift card`,
    orderId: order.id,
    lines: [
      ["Customer", email],
      ["Missing", missing],
      ["Why", "The payment arrived late and the gift card balance was already used elsewhere or frozen."],
      ["Next step", "Refund what was paid, or retry fulfilment to accept the shortfall."],
    ],
  });
  await sendNewOrderAlert(order.id);
}

async function handleSessionPaid(
  eventSession: Stripe.Checkout.Session,
  event: Stripe.Event
): Promise<void> {
  const session = await getStripe().checkout.sessions.retrieve(eventSession.id);
  const giftCardPurchase = giftCardPurchaseId(session);
  if (giftCardPurchase) return completeGiftCardPurchase(session, giftCardPurchase);
  const listingFee = listingFeeId(session);
  if (listingFee) {
    const paidFee = await completeListingFee(session, listingFee);
    if (paidFee) after(() => publishPaidFee(paidFee));
    return;
  }

  const orderId = session.metadata?.orderId ?? (await recoveredOrderId(session));
  if (!orderId) {
    console.error("[stripe-webhook] Session has no orderId:", session.id);
    await captureServerError(new Error("Paid session has no orderId"), "stripe_webhook", {
      sessionId: session.id,
      eventId: event.id,
    });
    return;
  }

  const nothingToPay = session.status === "complete" && session.amount_total === 0;
  if (session.payment_status === "unpaid" && !nothingToPay) {
    await addOrderEvent({
      orderId,
      type: "payment_processing",
      message: `Checkout completed with payment_status=${session.payment_status}`,
      stripeEventId: event.id,
    });
    return;
  }

  const { data: order, error: orderError } = UUID_PATTERN.test(orderId)
    ? await getOrderById(orderId)
    : { data: null, error: null };
  if (orderError) throw new Error(`Order lookup failed: ${orderError}`);
  if (!order) {
    console.error("[stripe-webhook] Order not found:", orderId);
    await captureServerError(new Error("Paid session for unknown order"), "stripe_webhook", {
      sessionId: session.id,
      orderId,
      eventId: event.id,
    });
    await sendAdminAlert({
      subject: "Paid Stripe session with unknown order",
      lines: [
        ["Stripe session", session.id],
        ["Order id in metadata", orderId],
        ["Amount", `$${((session.amount_total ?? 0) / 100).toFixed(2)}`],
      ],
    });
    return;
  }

  if (order.offerParentId && (session.id !== order.stripeSessionId ||
      session.amount_total !== order.total || session.currency !== "usd")) {
    throw new Error("Offer checkout mismatch");
  }
  const email = session.customer_details?.email?.trim().toLowerCase() ?? null;
  let customerId: string | null = order.customerId;
  if (email) {
    const { data: customer, error: customerError } = await upsertCustomerByEmail({
      email,
      name: session.customer_details?.name ?? null,
    });
    if (customerError) throw new Error(`Customer upsert failed: ${customerError}`);
    customerId = customer?.id ?? customerId;
  }

  const shippingAddress = shippingAddressFrom(session);
  const usesGiftCard = order.giftCardAmount > 0;
  const giftCardShortfall = usesGiftCard ? await takeGiftCards(order, session) : 0;
  const amountDiscount = usesGiftCard ? order.amountDiscount : session.total_details?.amount_discount ?? 0;
  const discountCode = usesGiftCard
    ? order.discountCode
    : amountDiscount > 0 ? await promotionCodeForSession(session) : null;
  const usedPromotion = usesGiftCard ? null : promotionCodeId(session);
  if (usedPromotion) await attributeOrderToCode(order.id, usedPromotion);
  const { updated, error: paidError } = await markOrderPaid(order.id, {
    stripePaymentId: paymentIntentId(session),
    customerId,
    customerEmail: email,
    shippingAddress,
    amountDiscount,
    discountCode,
  });
  if (paidError) throw new Error(`markOrderPaid failed: ${paidError}`);

  if (usesGiftCard) await finishGiftCardOrder(order);
  await settleOrderRewards(order.id);
  after(() => settleOrderFees(order.id));

  if (order.marketingOptIn && customerId) {
    await recordCheckoutConsent(customerId, order.id, email);
  }

  if (email) {
    await stopMarketingAfterPurchase(email, order.id);
  }

  const resumingPaidOrder = !updated && order.status === "paid" && !order.printifyOrderId;

  if (!updated && !resumingPaidOrder) {
    console.warn("[stripe-webhook] Order not pending, skipping:", order.id, order.status);
    if (order.status === "cancelled" || order.status === "refunded") {
      await addOrderEvent({
        orderId: order.id,
        type: "payment_on_closed_order",
        message: `Payment received while order was ${order.status}`,
        data: { sessionId: session.id, amountTotal: session.amount_total },
        stripeEventId: event.id,
      });
      await sendAdminAlert({
        subject: `Payment received on ${order.status} order ${order.id}`,
        orderId: order.id,
        lines: [
          ["Stripe session", session.id],
          ["Customer", email],
          ["Next step", "Review and refund or fulfil manually."],
        ],
      });
    }
    return;
  }

  await addOrderEvent({
    orderId: order.id,
    type: updated ? "paid" : "fulfillment_resumed",
    message: updated ? "Payment received" : "Retrying fulfillment after an interrupted run",
    data: {
      sessionId: session.id,
      paymentIntentId: paymentIntentId(session),
      amountTotal: session.amount_total,
      currency: session.currency,
      orderTotal: order.total,
      ...(amountDiscount > 0 && { amountDiscount, discountCode }),
      ...(usesGiftCard && { giftCardAmount: order.giftCardAmount }),
    },
    stripeEventId: event.id,
  });

  if (updated) {
    const analyticsId = validAnalyticsId(session.metadata?.analyticsId);
    const car = session.metadata?.car;
    if (analyticsId) {
      await captureServerEvent(analyticsId, "order_paid", {
        order_id: order.id,
        value: ((session.amount_total ?? 0) + order.giftCardAmount) / 100,
        currency: session.currency ?? "usd",
        test_mode: !session.livemode,
        ...(isCarSlug(car) && { car }),
      });
    }
    const violations = await findDropViolations(order);
    if (violations.length > 0) {
      const { error: holdError } = await transitionOrderStatus(
        order.id,
        ["paid"],
        "fulfillment_failed"
      );
      if (holdError) throw new Error(`Drop hold failed: ${holdError}`);
      await addOrderEvent({
        orderId: order.id,
        type: "drop_limit_exceeded",
        message: "Paid limited-drop order held: outside the drop window or over the stock cap",
        data: { violations },
        stripeEventId: event.id,
      });
      await sendAdminAlert({
        subject: `Limited drop order ${order.id} held for review`,
        orderId: order.id,
        lines: [
          ...violations.map(
            (violation) => [violation.reason, violation.detail] as [string, string]
          ),
          ["Customer", email],
          ["Next step", "Refund in Stripe, or retry fulfilment from the order page."],
        ],
      });
      await sendNewOrderAlert(order.id);
      console.warn("[stripe-webhook] drop order held:", order.id, violations);
      return;
    }
  }

  if (giftCardShortfall > 0) return holdUnderpaidOrder(order, giftCardShortfall, email, event);
  if (order.offerParentId) return finishOffer(order.id);

  const outcome = await fulfillOrder(
    {
      ...order,
      status: "paid",
      customerId,
      customerEmail: email,
      shippingAddress,
    },
    event.id
  );
  const hasDesignerItems = (order.items ?? []).some(
    (item) => item.illustrationMode === "designer"
  );
  const emailOutcome = await sendOrderEmail(
    order.id,
    hasDesignerItems ? "designer_order_received" : "order_confirmation"
  );
  await sendNewOrderAlert(order.id);
  console.log(
    "[stripe-webhook] order paid:",
    order.id,
    "fulfillment:",
    outcome,
    "email:",
    emailOutcome
  );
}

async function handleSessionExpired(
  session: Stripe.Checkout.Session,
  event: Stripe.Event
): Promise<void> {
  const giftCardPurchase = giftCardPurchaseId(session);
  if (giftCardPurchase) return deleteUnpaidPurchase(giftCardPurchase);
  const listingFee = listingFeeId(session);
  if (listingFee) return deleteUnpaidFee(listingFee);

  const orderId = session.metadata?.orderId;
  if (!orderId) return;

  const email = session.customer_details?.email?.trim().toLowerCase() ?? null;
  const recoveryUrl = session.after_expiration?.recovery?.url ?? null;
  if (email && recoveryUrl && UUID_PATTERN.test(orderId)) {
    await scheduleCheckoutRecovery({ orderId, email, recoveryUrl });
  }

  const { updated, error } = await transitionOrderStatus(
    orderId,
    ["pending"],
    "expired",
    { customerEmail: email }
  );
  if (error) throw new Error(`Expire order failed: ${error}`);
  if (UUID_PATTERN.test(orderId)) await releaseOrderGiftCards(orderId);
  if (!updated) return;

  await addOrderEvent({
    orderId,
    type: "checkout_expired",
    message: email ? "Checkout expired; email captured" : "Checkout expired",
    data: { sessionId: session.id, hasEmail: Boolean(email), recoveryScheduled: Boolean(email && recoveryUrl) },
    stripeEventId: event.id,
  });
}

async function handleSessionPaymentFailed(
  session: Stripe.Checkout.Session,
  event: Stripe.Event
): Promise<void> {
  const giftCardPurchase = giftCardPurchaseId(session);
  if (giftCardPurchase) return deleteUnpaidPurchase(giftCardPurchase);
  const listingFee = listingFeeId(session);
  if (listingFee) return deleteUnpaidFee(listingFee);

  const orderId = session.metadata?.orderId;
  if (!orderId) return;

  const { error } = await transitionOrderStatus(orderId, ["pending"], "cancelled");
  if (error) throw new Error(`Cancel order failed: ${error}`);
  if (UUID_PATTERN.test(orderId)) await releaseOrderGiftCards(orderId);
  await addOrderEvent({
    orderId,
    type: "payment_failed",
    message: "Delayed payment failed",
    data: { sessionId: session.id },
    stripeEventId: event.id,
  });
}

async function handleChargeRefunded(
  charge: Stripe.Charge,
  event: Stripe.Event
): Promise<void> {
  const giftCardPurchase = giftCardPurchaseId(charge);
  if (giftCardPurchase) return refundGiftCardPurchase(charge, giftCardPurchase);
  const listingFee = listingFeeId(charge);
  if (listingFee) return refundListingFee(charge, listingFee);

  const paymentIntent =
    typeof charge.payment_intent === "string"
      ? charge.payment_intent
      : charge.payment_intent?.id ?? null;
  if (!paymentIntent) return;

  const { data: order, error } = await getOrderByStripePaymentId(paymentIntent);
  if (error) throw new Error(`Order lookup failed: ${error}`);
  if (!order) {
    console.warn("[stripe-webhook] Refund for unknown payment:", paymentIntent);
    return;
  }

  const chargeRefunded = charge.refunded || charge.amount_refunded >= charge.amount;
  const giftCard = order.giftCardAmount > 0 ? await giftCardRefundState(order.id) : null;
  const giftCardOwed = giftCard ? giftCard.amount - giftCard.amountRefunded : 0;
  const fullyRefunded = chargeRefunded && giftCardOwed === 0;

  if (giftCard) await recordOrderCardRefund(order.id, charge.amount_refunded);
  else await recordOrderAmountRefunded(order.id, charge.amount_refunded);

  if (fullyRefunded) {
    const { error: statusError } = await transitionOrderStatus(
      order.id,
      [
        "paid",
        "awaiting_artwork",
        "in_production",
        "shipped",
        "delivered",
        "fulfillment_failed",
      ],
      "refunded"
    );
    if (statusError) throw new Error(`Refund status update failed: ${statusError}`);
  }
  await settleOrderRewards(order.id);
  after(() => settleOrderFees(order.id));

  await addOrderEvent({
    orderId: order.id,
    type: fullyRefunded ? "refunded" : "partially_refunded",
    message: `Refunded $${(charge.amount_refunded / 100).toFixed(2)} of $${(charge.amount / 100).toFixed(2)}`,
    data: { chargeId: charge.id, amountRefunded: charge.amount_refunded, amount: charge.amount },
    stripeEventId: event.id,
  });

  if (fullyRefunded) {
    await sendOrderEmail(order.id, "order_refunded", {
      refundAmount: charge.amount_refunded + (giftCard?.amountRefunded ?? 0),
    });
  }

  if (chargeRefunded && giftCardOwed > 0) {
    await sendAdminAlert({
      subject: `Order ${order.id} still owes a gift card refund`,
      orderId: order.id,
      lines: [
        ["Refunded to the bank card", `$${(charge.amount_refunded / 100).toFixed(2)}`],
        ["Not returned to the gift card", `$${(giftCardOwed / 100).toFixed(2)}`],
        ["Next step", "To refund the whole order, use Refund on the order page. It returns the rest to the gift card."],
      ],
    });
  }

  if (
    order.printifyOrderId &&
    order.status !== "cancelled" &&
    order.printifyStatus !== "canceled"
  ) {
    await sendAdminAlert({
      subject: `Refund on order ${order.id} already sent to Printify`,
      orderId: order.id,
      lines: [
        ["Printify order", order.printifyOrderId],
        ["Refunded", `$${(charge.amount_refunded / 100).toFixed(2)} of $${(charge.amount / 100).toFixed(2)}`],
        ["Next step", "Cancel the Printify order if it has not gone to production."],
      ],
    });
  }
}

async function handleEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case "payment_intent.succeeded":
      return settleCard(event.data.object);
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      return handleSessionPaid(event.data.object, event);
    case "checkout.session.async_payment_failed":
      return handleSessionPaymentFailed(event.data.object, event);
    case "checkout.session.expired":
      return handleSessionExpired(event.data.object, event);
    case "charge.refunded":
      return handleChargeRefunded(event.data.object, event);
    case "charge.dispute.created":
    case "charge.dispute.closed":
      await handleGiftCardDispute(event.data.object, event.id);
      return handleOrderDispute(event.data.object);
    default:
      console.log("[stripe-webhook] Unhandled event:", event.type);
  }
}

async function handleStripeWebhook(request: Request) {
  const body = await request.text();
  const signature = request.headers.get("stripe-signature");
  const secret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }
  if (!secret) {
    console.error("[stripe-webhook] STRIPE_WEBHOOK_SECRET is not set");
    await captureServerError(new Error("STRIPE_WEBHOOK_SECRET is not set"), "stripe_webhook");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });
  }

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(body, signature, secret);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Invalid signature";
    console.error("[stripe-webhook] Signature verification failed:", message);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  let claim;
  try {
    claim = await claimStripeEvent(event.id, event.type);
  } catch (err) {
    console.error("[stripe-webhook] claim failed", event.id, err instanceof Error ? err.message : err);
    await captureServerError(err, "stripe_webhook", { step: "claim", eventId: event.id, eventType: event.type });
    return NextResponse.json({ error: "Temporarily unavailable" }, { status: 500 });
  }

  if (claim === "duplicate") {
    return NextResponse.json({ received: true, duplicate: true });
  }
  if (claim === "in_progress") {
    return NextResponse.json({ error: "Event is being processed" }, { status: 409 });
  }

  try {
    await handleEvent(event);
  } catch (err) {
    console.error(
      "[stripe-webhook] handler failed, Stripe will retry",
      event.id,
      event.type,
      err instanceof Error ? err.message : err
    );
    await captureServerError(err, "stripe_webhook", { step: "handle", eventId: event.id, eventType: event.type });
    await releaseStripeEvent(event.id);
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }

  await completeStripeEvent(event.id);
  return NextResponse.json({ received: true });
}

export const POST = withErrorCapture("stripe_webhook", handleStripeWebhook);
