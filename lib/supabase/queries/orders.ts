import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Database, Json } from "@/types/supabase";
import type {
  IllustrationMode,
  Order,
  OrderChannel,
  OrderEmailRecord,
  OrderEvent,
  OrderItem,
  OrderItemCustomization,
  OrderShipment,
  OrderShippingAddress,
  OrderShippingMethod,
  OrderStatus,
} from "@/types/order";
import type { ProductVariant } from "@/types/product";
import type { QueryResult } from "./types";
import { isUuid, orIlike, type ListParams, type ListResult } from "@/lib/admin/list";

type OrderItemRow = Database["public"]["Tables"]["order_items"]["Row"];
type OrderRow = Database["public"]["Tables"]["orders"]["Row"] & {
  order_items?: OrderItemRow[];
};

function toOrder(row: OrderRow): Order {
  return {
    id: row.id,
    offerParentId: row.offer_parent_id,
    offerStage: row.offer_stage as Order["offerStage"],
    offerTerms: row.offer_terms as Order["offerTerms"],
    combinedShipping: row.combined_shipping,
    hasCombinedShipping: row.has_combined_shipping,
    customerId: row.customer_id,
    status: row.status as OrderStatus,
    channel: row.channel as OrderChannel,
    externalOrderId: row.external_order_id,
    orderNumber: row.order_number,
    stripePaymentId: row.stripe_payment_id ?? "",
    stripeSessionId: row.stripe_session_id,
    printifyOrderId: row.printify_order_id ?? "",
    total: row.total,
    amountDiscount: row.amount_discount ?? 0,
    discountCode: row.discount_code,
    shippingMethod: row.shipping_method === "express" ? "express" : "standard",
    amountShipping: row.amount_shipping ?? 0,
    amountRefunded: row.amount_refunded ?? 0,
    giftCardAmount: row.gift_card_amount ?? 0,
    giftCardRefunded: row.gift_card_refunded ?? 0,
    promotionCodeId: row.promotion_code_id,
    marketingOptIn: row.marketing_opt_in ?? false,
    createdAt: row.created_at,
    customerEmail: row.customer_email,
    shippingAddress: row.shipping_address as OrderShippingAddress | null,
    paidAt: row.paid_at,
    printifyStatus: row.printify_status,
    printifyStatusAt: row.printify_status_at,
    trackingCarrier: row.tracking_carrier,
    trackingNumber: row.tracking_number,
    trackingUrl: row.tracking_url,
    shippedAt: row.shipped_at,
    deliveredAt: row.delivered_at,
    shipments: Array.isArray(row.shipments)
      ? (row.shipments as unknown as OrderShipment[])
      : [],
    items: row.order_items?.map(toOrderItem),
  };
}

function toOrderItem(row: OrderItemRow): OrderItem {
  return {
    id: row.id,
    orderId: row.order_id,
    productId: row.product_id,
    quantity: row.quantity,
    size: row.size,
    color: row.color,
    price: row.price,
    addonsTotal: row.addons_total,
    lineTotal: row.line_total ?? row.price * row.quantity + row.addons_total,
    printifyProductId: row.printify_product_id,
    printifyVariantId: row.printify_variant_id,
    illustrationMode: row.illustration_mode as IllustrationMode,
    frontArtworkUrl: row.front_artwork_url,
    backArtworkUrl: row.back_artwork_url,
    downloadArtwork: row.download_artwork,
    includeSourceFiles: row.include_source_files,
    designerPriority: row.designer_priority,
    customersCornerOptIn: row.customers_corner_opt_in,
    generatedCarImageId: row.generated_car_image_id,
    artworkApprovedAt: row.artwork_approved_at,
    artworkApprovedBy: row.artwork_approved_by,
    customization: row.customization as OrderItemCustomization,
  };
}

export const ORDER_SORTABLE = ["created_at", "total", "status"] as const;

export const ORDER_ATTENTION_FILTER = "attention";

export const ORDER_ITEM_FILTERS = ["designer", "ai"] as const;

export const ATTENTION_CONDITION =
  "status.in.(awaiting_artwork,fulfillment_failed),and(status.eq.paid,combined_shipping.is.false)";

type OrderDateRange = { from?: string; to?: string };

function nextDay(date: string) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString();
}

export async function listOrders(
  params: ListParams<"status" | "channel" | "items" | "payment">,
  dateRange: OrderDateRange = {}
): Promise<QueryResult<ListResult<Order>>> {
  const supabase = await createClient();
  const itemsFilter = params.filters.items;
  const designerEmbed =
    itemsFilter === "designer"
      ? ", designer_items:order_items!inner(id)"
      : itemsFilter === "ai"
        ? ", designer_items:order_items(id)"
        : "";
  let query = supabase
    .from("orders")
    .select(`*, order_items(*)${designerEmbed}`, { count: "exact" });

  if (itemsFilter) {
    query = query.eq("designer_items.illustration_mode", "designer");
    if (itemsFilter === "ai") query = query.is("designer_items", null);
  }

  const status = params.filters.status;
  const attention = status === ORDER_ATTENTION_FILTER;
  if (status && !attention) query = query.eq("status", status);
  if (params.filters.payment === "paid") query = query.not("paid_at", "is", null);
  if (params.filters.channel === "direct") query = query.neq("channel", "etsy");
  else if (params.filters.channel) query = query.eq("channel", params.filters.channel);
  if (dateRange.from) query = query.gte("created_at", `${dateRange.from}T00:00:00Z`);
  if (dateRange.to) query = query.lt("created_at", nextDay(dateRange.to));

  const orderNumberQuery = /^#?(\d{1,9})$/.exec(params.q?.trim() ?? "");
  const search = params.q
    ? isUuid(params.q)
      ? `id.eq.${params.q}`
      : orderNumberQuery
      ? `order_number.eq.${orderNumberQuery[1]},external_order_id.eq.${orderNumberQuery[1]}`
      : orIlike(
          ["customer_email", "external_order_id", "shipping_address->>name", "printify_order_id"],
          params.q
        )
    : null;

  if (attention && search) {
    query = query.or(`and(or(${ATTENTION_CONDITION}),or(${search}))`);
  } else if (attention) {
    query = query.or(ATTENTION_CONDITION);
  } else if (search) {
    query = query.or(search);
  }

  const { data, error, count } = await query
    .order(params.sort.column, { ascending: params.sort.ascending })
    .order("id")
    .range(params.from, params.to);

  if (error) {
    return { data: null, error: error.message };
  }

  return {
    data: { rows: (data as unknown as OrderRow[]).map(toOrder), total: count ?? 0 },
    error: null,
  };
}

export async function getOrderForAdmin(orderId: string): Promise<QueryResult<Order>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("orders")
    .select("*, order_items(*)")
    .eq("id", orderId)
    .maybeSingle();

  if (error) {
    return { data: null, error: error.message };
  }
  if (!data) {
    return { data: null, error: null };
  }

  return { data: toOrder(data), error: null };
}

export async function getOrderEvents(orderId: string): Promise<QueryResult<OrderEvent[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("order_events")
    .select("id, order_id, type, message, data, created_at")
    .eq("order_id", orderId)
    .order("created_at", { ascending: false })
    .order("id");

  if (error) {
    return { data: null, error: error.message };
  }

  return {
    data: data.map((row) => ({
      id: row.id,
      orderId: row.order_id,
      type: row.type,
      message: row.message,
      data:
        row.data && typeof row.data === "object" && !Array.isArray(row.data)
          ? (row.data as Record<string, unknown>)
          : {},
      createdAt: row.created_at,
    })),
    error: null,
  };
}

export async function getOrderEmails(
  orderId: string
): Promise<QueryResult<OrderEmailRecord[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("order_emails")
    .select("id, type, recipient, status, error, attempts, sent_at, updated_at")
    .eq("order_id", orderId)
    .order("created_at");

  if (error) {
    return { data: null, error: error.message };
  }

  return {
    data: data.map((row) => ({
      id: row.id,
      type: row.type,
      recipient: row.recipient,
      status: row.status,
      error: row.error,
      attempts: row.attempts,
      sentAt: row.sent_at,
      updatedAt: row.updated_at,
    })),
    error: null,
  };
}

export async function setOrderItemArtwork(
  orderId: string,
  itemId: string,
  side: "front" | "back",
  url: string | null
): Promise<{ updated: boolean; error: string | null }> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase
    .from("order_items")
    .update({
      [side === "front" ? "front_artwork_url" : "back_artwork_url"]: url,
      artwork_approved_at: null,
      artwork_approved_by: null,
    })
    .eq("id", itemId)
    .eq("order_id", orderId)
    .eq("illustration_mode", "designer")
    .select("id");

  return { updated: (data?.length ?? 0) > 0, error: error?.message ?? null };
}

export async function updateOrderItemVariant(
  orderId: string,
  itemId: string,
  variant: ProductVariant
): Promise<{ updated: boolean; error: string | null }> {
  const { data, error } = await requireServiceClient()
    .from("order_items")
    .update({
      size: variant.size,
      color: variant.color,
      printify_product_id: variant.printifyProductId,
      printify_variant_id: variant.printifyVariantId,
      unit_cost: variant.cost,
    })
    .eq("id", itemId)
    .eq("order_id", orderId)
    .select("id");
  return { updated: (data?.length ?? 0) > 0, error: error?.message ?? null };
}

export async function updateOrderShippingAddress(
  orderId: string,
  address: OrderShippingAddress
): Promise<{ updated: boolean; error: string | null }> {
  const { data, error } = await requireServiceClient()
    .from("orders")
    .update({ shipping_address: address as unknown as Json })
    .eq("id", orderId)
    .is("printify_order_id", null)
    .in("status", ["paid", "awaiting_artwork", "fulfillment_failed"])
    .select("id");
  return { updated: (data?.length ?? 0) > 0, error: error?.message ?? null };
}

export async function approveOrderItemsArtwork(
  orderId: string,
  itemIds: string[],
  approvedBy: string
): Promise<{ error: string | null }> {
  const supabase = requireServiceClient();
  const { error } = await supabase
    .from("order_items")
    .update({
      artwork_approved_at: new Date().toISOString(),
      artwork_approved_by: approvedBy,
    })
    .eq("order_id", orderId)
    .in("id", itemIds);

  return { error: error?.message ?? null };
}

export async function getOrdersByCustomer(
  customerId: string
): Promise<QueryResult<Order[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("orders")
    .select("*, order_items(*)")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false });

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: data.map(toOrder), error: null };
}

const CUSTOMER_HIDDEN_STATUSES = "(pending,expired,cancelled)";

export async function getCustomerOrdersByEmail(
  email: string
): Promise<QueryResult<Order[]>> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase
    .from("orders")
    .select("*, order_items(*)")
    .eq("customer_email", email.trim().toLowerCase())
    .neq("channel", "etsy")
    .not("status", "in", CUSTOMER_HIDDEN_STATUSES)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: data.map(toOrder), error: null };
}

export type PendingOrderItemInput = {
  id?: string;
  productId: string;
  quantity: number;
  size: string;
  color: string | null;
  price: number;
  addonsTotal: number;
  printifyProductId: string;
  printifyVariantId: number;
  illustrationMode: IllustrationMode;
  frontArtworkUrl: string | null;
  backArtworkUrl: string | null;
  downloadArtwork: boolean;
  includeSourceFiles: boolean;
  designerPriority: boolean;
  customersCornerOptIn?: boolean;
  generatedCarImageId?: string | null;
  customization: OrderItemCustomization;
};

function toOrderItemInsert(orderId: string, item: PendingOrderItemInput) {
  return {
    id: item.id ?? randomUUID(),
    order_id: orderId,
    product_id: item.productId,
    quantity: item.quantity,
    size: item.size,
    color: item.color,
    price: item.price,
    addons_total: item.addonsTotal,
    printify_product_id: item.printifyProductId,
    printify_variant_id: item.printifyVariantId,
    illustration_mode: item.illustrationMode,
    front_artwork_url: item.frontArtworkUrl,
    back_artwork_url: item.backArtworkUrl,
    download_artwork: item.downloadArtwork,
    include_source_files: item.includeSourceFiles,
    designer_priority: item.designerPriority,
    customers_corner_opt_in: item.customersCornerOptIn === true,
    generated_car_image_id: item.generatedCarImageId ?? null,
    customization: item.customization as Json,
  };
}

export async function createPendingOrder(order: {
  total: number;
  channel: OrderChannel;
  offer?: { parentId: string; stage: NonNullable<Order["offerStage"]> };
  offerTerms?: Order["offerTerms"];
  marketingOptIn?: boolean;
  customerEmail?: string | null;
  shippingMethod: OrderShippingMethod;
  amountShipping: number;
  creatorId?: string | null;
  items: PendingOrderItemInput[];
}): Promise<QueryResult<{ id: string }>> {
  const supabase = requireServiceClient();

  const { data: orderRow, error: orderError } = await supabase
    .from("orders")
    .insert({
      total: order.total,
      channel: order.channel,
      status: "pending",
      ...(order.offer && { offer_parent_id: order.offer.parentId, offer_stage: order.offer.stage }),
      ...(order.offerTerms && { offer_terms: order.offerTerms }),
      marketing_opt_in: order.marketingOptIn ?? false,
      ...(order.customerEmail && { customer_email: order.customerEmail }),
      ...(order.creatorId && { creator_id: order.creatorId }),
      shipping_method: order.shippingMethod,
      amount_shipping: order.amountShipping,
    })
    .select("id")
    .single();

  if (orderError) {
    return { data: null, error: orderError.message };
  }

  const { error: itemsError } = await supabase
    .from("order_items")
    .insert(order.items.map((item) => toOrderItemInsert(orderRow.id, item)));

  if (itemsError) {
    await supabase.from("orders").delete().eq("id", orderRow.id);
    return { data: null, error: itemsError.message };
  }

  return { data: { id: orderRow.id }, error: null };
}

export async function createManualOrder(order: {
  channel: Exclude<OrderChannel, "web">;
  externalOrderId: string;
  total: number;
  customerEmail: string;
  shippingAddress: OrderShippingAddress;
  items: PendingOrderItemInput[];
}): Promise<QueryResult<{ id: string }> & { duplicate?: boolean }> {
  const supabase = requireServiceClient();

  const { data: orderRow, error: orderError } = await supabase
    .from("orders")
    .insert({
      total: order.total,
      channel: order.channel,
      external_order_id: order.externalOrderId,
      status: "paid",
      paid_at: new Date().toISOString(),
      customer_email: order.customerEmail,
      shipping_address: order.shippingAddress as unknown as Json,
    })
    .select("id")
    .single();

  if (orderError) {
    return {
      data: null,
      error: orderError.message,
      duplicate: orderError.code === "23505",
    };
  }

  const { error: itemsError } = await supabase
    .from("order_items")
    .insert(order.items.map((item) => toOrderItemInsert(orderRow.id, item)));

  if (itemsError) {
    await supabase.from("orders").delete().eq("id", orderRow.id);
    return { data: null, error: itemsError.message };
  }

  return { data: { id: orderRow.id }, error: null };
}

export async function setOrderStripeSession(
  orderId: string,
  stripeSessionId: string
): Promise<{ error: string | null }> {
  const supabase = requireServiceClient();
  const { error } = await supabase
    .from("orders")
    .update({ stripe_session_id: stripeSessionId })
    .eq("id", orderId)
    .eq("status", "pending");

  return { error: error?.message ?? null };
}

export async function getOrderById(
  orderId: string
): Promise<QueryResult<Order>> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase
    .from("orders")
    .select("*, order_items(*)")
    .eq("id", orderId)
    .maybeSingle();

  if (error) {
    return { data: null, error: error.message };
  }
  if (!data) {
    return { data: null, error: null };
  }

  return { data: toOrder(data), error: null };
}

export async function getOrderByStripeSessionId(
  stripeSessionId: string
): Promise<QueryResult<Order>> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase
    .from("orders")
    .select("*, order_items(*)")
    .eq("stripe_session_id", stripeSessionId)
    .maybeSingle();

  if (error) {
    return { data: null, error: error.message };
  }
  if (!data) {
    return { data: null, error: null };
  }

  return { data: toOrder(data), error: null };
}

export async function getOrderByStripePaymentId(
  stripePaymentId: string
): Promise<QueryResult<Order>> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase
    .from("orders")
    .select("*, order_items(*)")
    .eq("stripe_payment_id", stripePaymentId)
    .maybeSingle();

  if (error) {
    return { data: null, error: error.message };
  }
  if (!data) {
    return { data: null, error: null };
  }

  return { data: toOrder(data), error: null };
}

export async function markOrderPaid(
  orderId: string,
  payment: {
    stripePaymentId: string | null;
    customerId: string | null;
    customerEmail: string | null;
    shippingAddress: OrderShippingAddress | null;
    amountDiscount: number;
    discountCode: string | null;
  }
): Promise<{ updated: boolean; error: string | null }> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase
    .from("orders")
    .update({
      status: "paid",
      paid_at: new Date().toISOString(),
      customer_id: payment.customerId,
      customer_email: payment.customerEmail,
      shipping_address: payment.shippingAddress as Json,
      amount_discount: payment.amountDiscount,
      discount_code: payment.discountCode,
      ...(payment.stripePaymentId && {
        stripe_payment_id: payment.stripePaymentId,
      }),
    })
    .eq("id", orderId)
    .in("status", ["pending", "expired"])
    .select("id");

  return { updated: (data?.length ?? 0) > 0, error: error?.message ?? null };
}

export async function transitionOrderStatus(
  orderId: string,
  from: OrderStatus[],
  to: OrderStatus,
  extra: { customerEmail?: string | null; deliveredAt?: string } = {}
): Promise<{ updated: boolean; error: string | null }> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase
    .from("orders")
    .update({
      status: to,
      ...(extra.customerEmail && { customer_email: extra.customerEmail }),
      ...(extra.deliveredAt && { delivered_at: extra.deliveredAt }),
    })
    .eq("id", orderId)
    .in("status", from)
    .select("id");

  return { updated: (data?.length ?? 0) > 0, error: error?.message ?? null };
}

export async function addOrderEvent(event: {
  orderId: string;
  type: string;
  message?: string;
  data?: Record<string, unknown>;
  stripeEventId?: string;
  printifyEventId?: string;
}): Promise<{ error: string | null }> {
  const supabase = requireServiceClient();
  const { error } = await supabase.from("order_events").insert({
    order_id: event.orderId,
    type: event.type,
    message: event.message ?? null,
    data: (event.data ?? {}) as Json,
    stripe_event_id: event.stripeEventId ?? null,
    printify_event_id: event.printifyEventId ?? null,
  });

  if (error) {
    console.error("[order-events] insert failed", event.orderId, event.type, error.message);
  }
  return { error: error?.message ?? null };
}

export async function updateOrderPrintifyId(
  orderId: string,
  printifyOrderId: string
): Promise<{ error: string | null }> {
  const supabase = requireServiceClient();
  const { error } = await supabase
    .from("orders")
    .update({ printify_order_id: printifyOrderId })
    .eq("id", orderId);

  return { error: error?.message ?? null };
}

export async function updateOrderStatus(
  orderId: string,
  status: OrderStatus
): Promise<{ error: string | null }> {
  const supabase = requireServiceClient();
  const { error } = await supabase
    .from("orders")
    .update({ status })
    .eq("id", orderId);

  return { error: error?.message ?? null };
}

export async function getOrderByPrintifyId(
  printifyOrderId: string
): Promise<QueryResult<Order>> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase
    .from("orders")
    .select("*, order_items(*)")
    .eq("printify_order_id", printifyOrderId)
    .maybeSingle();

  if (error) {
    return { data: null, error: error.message };
  }
  if (!data) {
    return { data: null, error: null };
  }

  return { data: toOrder(data), error: null };
}

export type OrderFulfillmentUpdate = {
  printifyStatus?: string;
  printifyStatusAt?: string;
  trackingCarrier?: string | null;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  shippedAt?: string | null;
  deliveredAt?: string | null;
  shipments?: OrderShipment[];
};

export async function updateOrderFulfillment(
  orderId: string,
  update: OrderFulfillmentUpdate
): Promise<{ error: string | null }> {
  const supabase = requireServiceClient();
  const { error } = await supabase
    .from("orders")
    .update({
      ...(update.printifyStatus !== undefined && {
        printify_status: update.printifyStatus,
      }),
      ...(update.printifyStatusAt !== undefined && {
        printify_status_at: update.printifyStatusAt,
      }),
      ...(update.trackingCarrier !== undefined && {
        tracking_carrier: update.trackingCarrier,
      }),
      ...(update.trackingNumber !== undefined && {
        tracking_number: update.trackingNumber,
      }),
      ...(update.trackingUrl !== undefined && {
        tracking_url: update.trackingUrl,
      }),
      ...(update.shippedAt !== undefined && { shipped_at: update.shippedAt }),
      ...(update.deliveredAt !== undefined && {
        delivered_at: update.deliveredAt,
      }),
      ...(update.shipments !== undefined && {
        shipments: update.shipments as unknown as Json,
      }),
    })
    .eq("id", orderId);

  return { error: error?.message ?? null };
}

export async function recordOrderAmountRefunded(
  orderId: string,
  amountRefunded: number
): Promise<{ error: string | null }> {
  const supabase = requireServiceClient();
  const { error } = await supabase
    .from("orders")
    .update({ amount_refunded: amountRefunded })
    .eq("id", orderId)
    .lt("amount_refunded", amountRefunded);
  if (error) console.error("[orders] amount_refunded update failed", orderId, error.message);
  return { error: error?.message ?? null };
}

export async function linkOrderCustomer(
  orderId: string,
  customerId: string
): Promise<{ error: string | null }> {
  const supabase = requireServiceClient();
  const { error } = await supabase
    .from("orders")
    .update({ customer_id: customerId })
    .eq("id", orderId)
    .is("customer_id", null);
  return { error: error?.message ?? null };
}
