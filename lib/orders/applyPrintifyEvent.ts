import {
  addOrderEvent,
  getOrderByPrintifyId,
  transitionOrderStatus,
  updateOrderFulfillment,
  type OrderFulfillmentUpdate,
} from "@/lib/supabase/queries/orders";
import { sendAdminAlert } from "@/lib/email/sendAdminAlert";
import {
  toIsoTimestamp,
  type PrintifyOrderEventData,
  type PrintifyWebhookEvent,
} from "@/lib/printify/webhook";
import type { Order, OrderShipment, OrderStatus } from "@/types/order";

const PRODUCTION_STATUSES = new Set([
  "sending-to-production",
  "in-production",
  "sending_to_production_delegate",
  "sending_to_production_delegate_sync",
]);

const SHIPPED_STATUSES = new Set(["fulfilled", "partially-fulfilled"]);

const PROBLEM_STATUSES = new Set([
  "has-issues",
  "payment-not-received",
  "source-check-failed",
  "unfulfillable",
]);

const TRANSITION_SOURCES: Partial<Record<OrderStatus, OrderStatus[]>> = {
  in_production: ["paid"],
  shipped: ["paid", "in_production"],
  delivered: ["paid", "in_production", "shipped"],
  fulfillment_failed: ["paid", "in_production"],
};

export type PrintifyEventOutcome = {
  orderId: string | null;
  statusChange: { from: OrderStatus; to: OrderStatus } | null;
  shipment: OrderShipment | null;
};

function shipmentKey(shipment: Pick<OrderShipment, "carrier" | "trackingNumber">) {
  return `${shipment.carrier.toLowerCase()}:${shipment.trackingNumber}`;
}

function shipmentFromEvent(
  data: PrintifyOrderEventData,
  delivered: boolean
): OrderShipment | null {
  const trackingNumber = data.carrier?.tracking_number?.trim();
  if (!trackingNumber) return null;
  return {
    carrier: data.carrier?.code?.trim() || "unknown",
    trackingNumber,
    trackingUrl: data.carrier?.tracking_url?.trim() || null,
    shippedAt: delivered ? null : toIsoTimestamp(data.shipped_at),
    deliveredAt: delivered ? toIsoTimestamp(data.delivered_at) ?? new Date().toISOString() : null,
    lineItemIds: data.line_item_ids ?? [],
  };
}

function mergeShipment(existing: OrderShipment[], incoming: OrderShipment) {
  const key = shipmentKey(incoming);
  const current = existing.find((shipment) => shipmentKey(shipment) === key);
  const merged: OrderShipment = current
    ? {
        carrier: current.carrier,
        trackingNumber: current.trackingNumber,
        trackingUrl: incoming.trackingUrl ?? current.trackingUrl,
        shippedAt: current.shippedAt ?? incoming.shippedAt,
        deliveredAt: current.deliveredAt ?? incoming.deliveredAt,
        lineItemIds: Array.from(new Set([...current.lineItemIds, ...incoming.lineItemIds])),
      }
    : incoming;
  const shipments = current
    ? existing.map((shipment) => (shipmentKey(shipment) === key ? merged : shipment))
    : [...existing, merged];
  return { shipments, merged };
}

function earliest(values: Array<string | null>): string | null {
  const sorted = values.filter((value): value is string => !!value).sort();
  return sorted[0] ?? null;
}

function latest(values: Array<string | null>): string | null {
  const sorted = values.filter((value): value is string => !!value).sort();
  return sorted[sorted.length - 1] ?? null;
}

function latestShipment(shipments: OrderShipment[]): OrderShipment | null {
  return shipments.reduce<OrderShipment | null>((best, shipment) => {
    if (!best) return shipment;
    return (shipment.shippedAt ?? "") >= (best.shippedAt ?? "") ? shipment : best;
  }, null);
}

function allShipmentsDelivered(printifyStatus: string | null, shipments: OrderShipment[]) {
  if (shipments.length === 0) return false;
  if (printifyStatus && printifyStatus !== "fulfilled") return false;
  return shipments.every((shipment) => !!shipment.deliveredAt);
}

function targetStatus(
  printifyStatus: string | null,
  shipments: OrderShipment[],
  eventType: string
): OrderStatus | null {
  if (allShipmentsDelivered(printifyStatus, shipments)) return "delivered";
  if (shipments.length > 0 || (printifyStatus && SHIPPED_STATUSES.has(printifyStatus))) {
    return "shipped";
  }
  if (printifyStatus === "unfulfillable") return "fulfillment_failed";
  if (
    eventType === "order:sent-to-production" ||
    (printifyStatus && PRODUCTION_STATUSES.has(printifyStatus))
  ) {
    return "in_production";
  }
  return null;
}

function eventTypeLabel(type: string) {
  return `printify_${type.replace(/[^a-z0-9]+/gi, "_").toLowerCase()}`;
}

async function alertAdmin(subject: string, order: Order, event: PrintifyWebhookEvent) {
  const data = event.resource.data ?? {};
  await sendAdminAlert({
    subject,
    lines: [
      ["Order", order.id],
      ["Printify order", event.resource.id],
      ["Printify event", `${event.type} (${event.id})`],
      ["Printify status", data.status],
      ["Status details", data.status_details],
      ["Line item", data.line_item_id],
      ["Order status", order.status],
      ["Customer email", order.customerEmail],
    ],
  });
}

export async function applyPrintifyEvent(
  event: PrintifyWebhookEvent
): Promise<PrintifyEventOutcome> {
  const printifyOrderId = event.resource.id;
  const data = event.resource.data ?? {};
  const eventAt = toIsoTimestamp(event.created_at) ?? new Date().toISOString();

  const { data: order, error } = await getOrderByPrintifyId(printifyOrderId);
  if (error) throw new Error(`Order lookup failed: ${error}`);
  if (!order) {
    console.warn("[printify-webhook] No order for Printify id", printifyOrderId, event.type);
    return { orderId: null, statusChange: null, shipment: null };
  }

  const update: OrderFulfillmentUpdate = {};
  let printifyStatus = order.printifyStatus;
  let shipments = order.shipments;
  let shipment: OrderShipment | null = null;
  let staleStatus = false;

  if (event.type === "order:updated" && data.status) {
    if (!order.printifyStatusAt || eventAt >= order.printifyStatusAt) {
      printifyStatus = data.status;
      update.printifyStatus = data.status;
      update.printifyStatusAt = eventAt;
    } else {
      staleStatus = true;
    }
  }

  if (event.type === "order:shipment:created" || event.type === "order:shipment:delivered") {
    const incoming = shipmentFromEvent(data, event.type === "order:shipment:delivered");
    if (incoming) {
      const result = mergeShipment(shipments, incoming);
      shipments = result.shipments;
      shipment = result.merged;
      const newest = latestShipment(shipments) ?? result.merged;
      update.shipments = shipments;
      update.trackingCarrier = newest.carrier;
      update.trackingNumber = newest.trackingNumber;
      update.trackingUrl = newest.trackingUrl;
      update.shippedAt = earliest(shipments.map((item) => item.shippedAt)) ?? order.shippedAt;
    }
  }

  const deliveredAt = allShipmentsDelivered(printifyStatus, shipments)
    ? latest(shipments.map((item) => item.deliveredAt))
    : null;
  if (deliveredAt && deliveredAt !== order.deliveredAt) {
    update.deliveredAt = deliveredAt;
  }

  if (Object.keys(update).length > 0) {
    const { error: updateError } = await updateOrderFulfillment(order.id, update);
    if (updateError) throw new Error(`Order fulfillment update failed: ${updateError}`);
  }

  const target = targetStatus(printifyStatus, shipments, event.type);
  let statusChange: PrintifyEventOutcome["statusChange"] = null;
  if (target && target !== order.status) {
    const sources = TRANSITION_SOURCES[target] ?? [];
    if (sources.includes(order.status)) {
      const { updated, error: transitionError } = await transitionOrderStatus(
        order.id,
        sources,
        target
      );
      if (transitionError) throw new Error(`Status transition failed: ${transitionError}`);
      if (updated) statusChange = { from: order.status, to: target };
    }
  }

  await addOrderEvent({
    orderId: order.id,
    type: statusChange ? statusChange.to : eventTypeLabel(event.type),
    message: [
      `Printify ${event.type}`,
      data.status && `status=${data.status}`,
      staleStatus && "older than the stored Printify status, ignored",
      statusChange && `order ${statusChange.from} → ${statusChange.to}`,
      shipment && `${shipment.carrier} ${shipment.trackingNumber}`,
    ]
      .filter(Boolean)
      .join(", "),
    data: {
      printifyOrderId,
      printifyStatus: data.status ?? null,
      statusDetails: data.status_details ?? null,
      lineItemId: data.line_item_id ?? null,
      shipment,
      statusChange,
      stale: staleStatus,
    },
    printifyEventId: event.id,
  });

  if (!staleStatus && event.type === "order:updated" && data.status) {
    if (data.status === "canceled") {
      await alertAdmin("Printify cancelled an order", order, event);
    } else if (PROBLEM_STATUSES.has(data.status)) {
      await alertAdmin(`Printify order needs attention: ${data.status}`, order, event);
    }
  }
  if (event.type === "order:line-item:canceled") {
    await alertAdmin("Printify cancelled a line item", order, event);
  }

  return { orderId: order.id, statusChange, shipment };
}
