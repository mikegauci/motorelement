import { NextResponse } from "next/server";
import {
  parsePrintifyEvent,
  toIsoTimestamp,
  verifyPrintifySignature,
} from "@/lib/printify/webhook";
import {
  claimPrintifyEvent,
  completePrintifyEvent,
  releasePrintifyEvent,
} from "@/lib/printify/webhookEvents";
import {
  applyPrintifyEvent,
  type PrintifyEventOutcome,
} from "@/lib/orders/applyPrintifyEvent";
import { sendOrderEmail } from "@/lib/email/sendOrderEmail";
import { settleReferralSafely } from "@/lib/referrals/settle";
import type { OrderEmailType } from "@/lib/email/templates/orderEmails";
import type { OrderStatus } from "@/types/order";
import { captureServerError, withErrorCapture } from "@/lib/observability/server";

export const runtime = "nodejs";

const STATUS_EMAILS: Partial<Record<OrderStatus, OrderEmailType>> = {
  shipped: "order_shipped",
  delivered: "order_delivered",
  fulfillment_failed: "fulfillment_problem",
};

async function onOrderStatusChanged(outcome: PrintifyEventOutcome) {
  if (!outcome.orderId || !outcome.statusChange) return;
  console.log(
    `[printify-webhook] Order ${outcome.orderId} ${outcome.statusChange.from} → ${outcome.statusChange.to}`
  );
  if (outcome.statusChange.to === "delivered") await settleReferralSafely(outcome.orderId);
  const emailType = STATUS_EMAILS[outcome.statusChange.to];
  if (emailType) await sendOrderEmail(outcome.orderId, emailType);
}

async function handlePrintifyWebhook(request: Request) {
  const secret = process.env.PRINTIFY_WEBHOOK_SECRET;
  if (!secret) {
    console.error("[printify-webhook] PRINTIFY_WEBHOOK_SECRET is not set");
    await captureServerError(new Error("PRINTIFY_WEBHOOK_SECRET is not set"), "printify_webhook");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });
  }

  const rawBody = await request.text();
  if (!verifyPrintifySignature(rawBody, request.headers.get("x-pfy-signature"), secret)) {
    console.error("[printify-webhook] Signature verification failed");
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  const event = parsePrintifyEvent(rawBody);
  if (!event) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const shopId = event.resource.data?.shop_id;
  if (shopId !== undefined && String(shopId) !== process.env.PRINTIFY_SHOP_ID) {
    console.warn("[printify-webhook] Ignoring event for another shop", event.id, event.type);
    return NextResponse.json({ received: true, ignored: "shop" });
  }

  if (event.resource.type !== "order" || !event.type.startsWith("order:")) {
    console.log("[printify-webhook] Ignoring event", event.type);
    return NextResponse.json({ received: true, ignored: "type" });
  }

  let claim;
  try {
    claim = await claimPrintifyEvent({
      id: event.id,
      type: event.type,
      printifyOrderId: event.resource.id,
      createdAt: toIsoTimestamp(event.created_at),
    });
  } catch (err) {
    console.error("[printify-webhook] claim failed", event.id, err instanceof Error ? err.message : err);
    await captureServerError(err, "printify_webhook", { step: "claim", eventId: event.id, eventType: event.type });
    return NextResponse.json({ error: "Temporarily unavailable" }, { status: 500 });
  }

  if (claim === "duplicate") {
    return NextResponse.json({ received: true, duplicate: true });
  }
  if (claim === "in_progress") {
    return NextResponse.json({ error: "Event is being processed" }, { status: 409 });
  }

  let outcome: PrintifyEventOutcome;
  try {
    outcome = await applyPrintifyEvent(event);
  } catch (err) {
    console.error(
      "[printify-webhook] handler failed, Printify will retry",
      event.id,
      event.type,
      err instanceof Error ? err.message : err
    );
    await captureServerError(err, "printify_webhook", { step: "handle", eventId: event.id, eventType: event.type });
    await releasePrintifyEvent(event.id);
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }

  await completePrintifyEvent(event.id);
  await onOrderStatusChanged(outcome);
  return NextResponse.json({ received: true, matched: !!outcome.orderId });
}

export const POST = withErrorCapture("printify_webhook", handlePrintifyWebhook);
