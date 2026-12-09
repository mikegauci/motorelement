import { fail, ok, type ActionResult } from "@/lib/admin/action";
import { createSignedUpload, storedDownloadObject } from "@/lib/downloads/privateDownloads";
import { sendOrderEmail } from "@/lib/email/sendOrderEmail";
import type { OrderEmailType } from "@/lib/email/templates/orderEmails";
import { fulfillOrder } from "@/lib/orders/fulfillOrder";
import { isPrintifyDryRun } from "@/lib/printify/client";
import { cancelPrintifyOrder, isPrintifyCancellable } from "@/lib/printify/helpers";
import { createOrderRefund, getPaymentRefundState } from "@/lib/stripe/refunds";
import {
  addOrderEvent,
  approveOrderItemsArtwork,
  getOrderById,
  recordOrderAmountRefunded,
  setOrderItemArtwork,
  transitionOrderStatus,
  updateOrderFulfillment,
} from "@/lib/supabase/queries/orders";
import type { Order, OrderStatus } from "@/types/order";

const REFUNDABLE_STATUSES: OrderStatus[] = [
  "paid",
  "awaiting_artwork",
  "in_production",
  "shipped",
  "delivered",
  "fulfillment_failed",
];

const CANCELLABLE_STATUSES: OrderStatus[] = [
  "paid",
  "awaiting_artwork",
  "in_production",
  "fulfillment_failed",
];

const RETRYABLE_STATUSES: OrderStatus[] = ["paid", "fulfillment_failed"];

export function canRetryFulfillment(order: Order): boolean {
  return RETRYABLE_STATUSES.includes(order.status) && !order.printifyOrderId;
}

export function canCancelOrder(order: Order): boolean {
  return (
    CANCELLABLE_STATUSES.includes(order.status) &&
    (!order.printifyOrderId || isPrintifyCancellable(order.printifyStatus))
  );
}

export function canRefundOrder(order: Order): boolean {
  return (
    order.channel === "web" &&
    !!order.stripePaymentId &&
    REFUNDABLE_STATUSES.includes(order.status)
  );
}

type Admin = { email: string };

function money(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

function errorMessage(err: unknown) {
  return err instanceof Error ? err.message : String(err);
}

async function loadOrder(orderId: string): Promise<Order | null> {
  const { data, error } = await getOrderById(orderId);
  if (error) throw new Error(`Order lookup failed: ${error}`);
  return data;
}

async function cancelAtPrintify(order: Order, admin: Admin): Promise<ActionResult<null>> {
  if (!order.printifyOrderId) return ok(null);
  if (!isPrintifyCancellable(order.printifyStatus)) {
    return fail(
      `Printify order is ${order.printifyStatus}; it can no longer be cancelled from here.`
    );
  }
  if (isPrintifyDryRun()) {
    await addOrderEvent({
      orderId: order.id,
      type: "printify_cancel_dry_run",
      message: `PRINTIFY_DRY_RUN is on; Printify order ${order.printifyOrderId} not cancelled`,
      data: { admin: admin.email, printifyOrderId: order.printifyOrderId },
    });
    return ok(null);
  }
  try {
    const { status } = await cancelPrintifyOrder(order.printifyOrderId);
    await updateOrderFulfillment(order.id, {
      printifyStatus: status ?? "canceled",
      printifyStatusAt: new Date().toISOString(),
    });
    await addOrderEvent({
      orderId: order.id,
      type: "printify_cancelled",
      message: `Printify order ${order.printifyOrderId} cancelled`,
      data: { admin: admin.email, printifyOrderId: order.printifyOrderId, status },
    });
    return ok(null);
  } catch (err) {
    const message = errorMessage(err);
    await addOrderEvent({
      orderId: order.id,
      type: "printify_cancel_failed",
      message: message.slice(0, 2000),
      data: { admin: admin.email, printifyOrderId: order.printifyOrderId },
    });
    return fail(`Printify cancel failed: ${message.slice(0, 200)}`);
  }
}

export async function addOrderNote(
  orderId: string,
  note: string,
  admin: Admin
): Promise<ActionResult<null>> {
  const order = await loadOrder(orderId);
  if (!order) return fail("Order not found.");
  const { error } = await addOrderEvent({
    orderId,
    type: "note",
    message: note,
    data: { admin: admin.email },
  });
  if (error) return fail(error);
  return ok(null, "Note added");
}

export async function retryFulfillment(
  orderId: string,
  admin: Admin
): Promise<ActionResult<null>> {
  const order = await loadOrder(orderId);
  if (!order) return fail("Order not found.");
  if (!canRetryFulfillment(order)) {
    return fail(
      order.printifyOrderId
        ? "This order is already at Printify. Fix it there."
        : `Orders that are ${order.status.replace(/_/g, " ")} can't be retried.`
    );
  }

  if (order.status === "fulfillment_failed") {
    const { updated, error } = await transitionOrderStatus(
      order.id,
      ["fulfillment_failed"],
      "paid"
    );
    if (error) return fail(error);
    if (!updated) return fail("The order changed. Refresh and try again.");
  }

  await addOrderEvent({
    orderId: order.id,
    type: "fulfillment_retry",
    message: "Printify submission retried from admin",
    data: { admin: admin.email },
  });

  const fresh = await loadOrder(order.id);
  if (!fresh) return fail("Order not found.");
  const outcome = await fulfillOrder(fresh);

  switch (outcome) {
    case "submitted":
      return ok(null, "Sent to Printify");
    case "dry_run":
      return ok(null, "Dry run: payload logged, nothing sent to Printify");
    case "awaiting_artwork":
      return ok(null, "Waiting for designer artwork");
    case "already_submitted":
      return ok(null, "Already at Printify");
    default:
      return fail("Printify submission failed again. See the timeline.");
  }
}

export async function refundOrder(
  input: { orderId: string; amount: number; reason: string; cancelPrintify: boolean },
  admin: Admin
): Promise<ActionResult<null>> {
  const order = await loadOrder(input.orderId);
  if (!order) return fail("Order not found.");
  if (!canRefundOrder(order)) return fail("This order can't be refunded here.");

  const state = await getPaymentRefundState(order.stripePaymentId);
  const remaining = state.amount - state.amountRefunded;
  if (remaining <= 0) return fail("This payment is already fully refunded.");
  if (input.amount > remaining) {
    return fail(`You can refund at most ${money(remaining)}.`, {
      amount: [`At most ${money(remaining)}.`],
    });
  }

  if (input.cancelPrintify) {
    const cancelled = await cancelAtPrintify(order, admin);
    if (!cancelled.ok) return cancelled;
  }

  let refundId: string;
  try {
    const refund = await createOrderRefund({
      paymentIntentId: order.stripePaymentId,
      amount: input.amount,
      orderId: order.id,
      reason: input.reason,
      adminEmail: admin.email,
      idempotencyKey: `admin-refund/${order.id}/${state.amountRefunded}/${input.amount}`,
    });
    refundId = refund.id;
  } catch (err) {
    const message = errorMessage(err);
    await addOrderEvent({
      orderId: order.id,
      type: "refund_failed",
      message: message.slice(0, 2000),
      data: { admin: admin.email, amount: input.amount },
    });
    return fail(`Stripe refund failed: ${message.slice(0, 200)}`);
  }

  const totalRefunded = state.amountRefunded + input.amount;
  const full = totalRefunded >= state.amount;
  await recordOrderAmountRefunded(order.id, totalRefunded);

  await addOrderEvent({
    orderId: order.id,
    type: "refund_issued",
    message: `${full ? "Full" : "Partial"} refund of ${money(input.amount)} issued (${money(totalRefunded)} of ${money(state.amount)} refunded)${input.reason ? `: ${input.reason}` : ""}`,
    data: {
      admin: admin.email,
      refundId,
      amount: input.amount,
      totalRefunded,
      chargeAmount: state.amount,
      reason: input.reason,
    },
  });

  if (full) {
    await transitionOrderStatus(order.id, REFUNDABLE_STATUSES, "refunded");
    await sendOrderEmail(order.id, "order_refunded", { refundAmount: totalRefunded });
  }

  return ok(null, `Refunded ${money(input.amount)}`);
}

export async function cancelOrder(
  input: { orderId: string; reason: string },
  admin: Admin
): Promise<ActionResult<null>> {
  const order = await loadOrder(input.orderId);
  if (!order) return fail("Order not found.");
  if (!CANCELLABLE_STATUSES.includes(order.status)) {
    return fail(`Orders that are ${order.status.replace(/_/g, " ")} can't be cancelled.`);
  }

  const printify = await cancelAtPrintify(order, admin);
  if (!printify.ok) return printify;

  let refundedNow = 0;
  let totalRefunded = 0;
  let refundId: string | null = null;
  if (order.channel === "web" && order.stripePaymentId) {
    try {
      const state = await getPaymentRefundState(order.stripePaymentId);
      const remaining = state.amount - state.amountRefunded;
      totalRefunded = state.amountRefunded;
      if (remaining > 0) {
        const refund = await createOrderRefund({
          paymentIntentId: order.stripePaymentId,
          amount: remaining,
          orderId: order.id,
          reason: input.reason || "Order cancelled",
          adminEmail: admin.email,
          idempotencyKey: `admin-cancel/${order.id}/${state.amountRefunded}`,
        });
        refundId = refund.id;
        refundedNow = remaining;
        totalRefunded = state.amount;
        await recordOrderAmountRefunded(order.id, totalRefunded);
      }
    } catch (err) {
      const message = errorMessage(err);
      await addOrderEvent({
        orderId: order.id,
        type: "refund_failed",
        message: message.slice(0, 2000),
        data: { admin: admin.email, context: "cancel" },
      });
      return fail(
        `Stripe refund failed, order not cancelled${order.printifyOrderId ? " (the Printify order was already cancelled)" : ""}: ${message.slice(0, 200)}`
      );
    }
  }

  const { error } = await transitionOrderStatus(
    order.id,
    [...CANCELLABLE_STATUSES, "refunded"],
    "cancelled"
  );
  if (error) return fail(error);

  await addOrderEvent({
    orderId: order.id,
    type: "order_cancelled",
    message: `Order cancelled from admin${refundedNow ? `; refunded ${money(refundedNow)}` : ""}${input.reason ? `: ${input.reason}` : ""}`,
    data: { admin: admin.email, reason: input.reason, refundId, refundedNow, totalRefunded },
  });

  if (totalRefunded > 0) {
    await sendOrderEmail(order.id, "order_refunded", { refundAmount: totalRefunded });
  }

  return ok(null, refundedNow ? `Cancelled and refunded ${money(refundedNow)}` : "Order cancelled");
}

export async function resendOrderEmail(
  orderId: string,
  type: OrderEmailType,
  admin: Admin
): Promise<ActionResult<null>> {
  const order = await loadOrder(orderId);
  if (!order) return fail("Order not found.");

  let refundAmount: number | null = null;
  if (type === "order_refunded") {
    if (!order.stripePaymentId) return fail("No Stripe payment on this order.");
    refundAmount = (await getPaymentRefundState(order.stripePaymentId)).amountRefunded;
  }

  await addOrderEvent({
    orderId,
    type: "email_resend_requested",
    message: `Resend requested: ${type}`,
    data: { admin: admin.email, emailType: type },
  });

  const outcome = await sendOrderEmail(orderId, type, { refundAmount });
  switch (outcome) {
    case "sent":
      return ok(null, "Email sent");
    case "already_sent":
      return fail("That email was already sent.");
    case "in_progress":
      return fail("That email is being sent right now.");
    case "skipped":
      return fail("Email skipped. See the timeline.");
    default:
      return fail("Email failed again. See the timeline.");
  }
}

async function loadDesignerItem(orderId: string, itemId: string) {
  const order = await loadOrder(orderId);
  if (!order) return { error: "Order not found." } as const;
  if (order.status !== "awaiting_artwork") {
    return { error: "Artwork can only change while the order is awaiting artwork." } as const;
  }
  const item = order.items?.find((entry) => entry.id === itemId);
  if (!item || item.illustrationMode !== "designer") {
    return { error: "Designer item not found." } as const;
  }
  return { order, item } as const;
}

export async function prepareDesignerUpload(orderId: string, itemId: string) {
  const loaded = await loadDesignerItem(orderId, itemId);
  if ("error" in loaded) return fail(loaded.error!);
  const upload = await createSignedUpload("designer");
  return ok({
    bucket: upload.bucket,
    path: upload.path,
    token: upload.token,
    publicUrl: upload.publicUrl,
  });
}

function isDesignerArtworkUrl(url: string) {
  const object = storedDownloadObject(url);
  return object?.bucket === "artwork" && object.path.startsWith("designer/");
}

export async function setDesignerArtwork(
  input: { orderId: string; itemId: string; side: "front" | "back"; url: string | null },
  admin: Admin
): Promise<ActionResult<null>> {
  if (input.url && !isDesignerArtworkUrl(input.url)) return fail("Invalid artwork file.");
  const loaded = await loadDesignerItem(input.orderId, input.itemId);
  if ("error" in loaded) return fail(loaded.error!);

  const { updated, error } = await setOrderItemArtwork(
    input.orderId,
    input.itemId,
    input.side,
    input.url
  );
  if (error) return fail(error);
  if (!updated) return fail("Designer item not found.");

  await addOrderEvent({
    orderId: input.orderId,
    type: input.url ? "artwork_uploaded" : "artwork_removed",
    message: `${input.side === "front" ? "Front" : "Back"} artwork ${input.url ? "uploaded" : "removed"}`,
    data: { admin: admin.email, itemId: input.itemId, side: input.side, url: input.url },
  });
  return ok(null, input.url ? "Artwork uploaded" : "Artwork removed");
}

export async function approveDesignerArtwork(
  orderId: string,
  admin: Admin
): Promise<ActionResult<null>> {
  const order = await loadOrder(orderId);
  if (!order) return fail("Order not found.");
  if (order.status !== "awaiting_artwork") return fail("This order isn't awaiting artwork.");

  const pending = (order.items ?? []).filter(
    (item) => item.illustrationMode === "designer" && !item.artworkApprovedAt
  );
  if (pending.length === 0) return fail("No designer items to approve.");
  const missing = pending.filter((item) => !item.frontArtworkUrl && !item.backArtworkUrl);
  if (missing.length > 0) {
    return fail(`Upload artwork for ${missing.length} designer item(s) first.`);
  }

  const { error } = await approveOrderItemsArtwork(
    order.id,
    pending.map((item) => item.id),
    admin.email
  );
  if (error) return fail(error);

  const { updated, error: statusError } = await transitionOrderStatus(
    order.id,
    ["awaiting_artwork"],
    "paid"
  );
  if (statusError) return fail(statusError);

  await addOrderEvent({
    orderId: order.id,
    type: "artwork_approved",
    message: `Designer artwork approved for ${pending.length} item(s)`,
    data: { admin: admin.email, itemIds: pending.map((item) => item.id) },
  });

  if (!updated) return fail("The order changed. Refresh and try again.");

  const fresh = await loadOrder(order.id);
  if (!fresh) return fail("Order not found.");
  const outcome = await fulfillOrder(fresh);
  switch (outcome) {
    case "submitted":
      return ok(null, "Approved and sent to Printify");
    case "dry_run":
      return ok(null, "Approved. Dry run: nothing sent to Printify");
    case "failed":
      return fail("Approved, but the Printify submission failed. See the timeline.");
    default:
      return ok(null, "Approved");
  }
}
