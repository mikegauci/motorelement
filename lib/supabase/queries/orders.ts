import { createClient } from "@/lib/supabase/server";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Database, Json } from "@/types/supabase";
import type {
  IllustrationMode,
  Order,
  OrderChannel,
  OrderItem,
  OrderItemCustomization,
  OrderShipment,
  OrderShippingAddress,
  OrderStatus,
} from "@/types/order";
import type { QueryResult } from "./types";
import { isUuid, orIlike, type ListParams, type ListResult } from "@/lib/admin/list";

type OrderItemRow = Database["public"]["Tables"]["order_items"]["Row"];
type OrderRow = Database["public"]["Tables"]["orders"]["Row"] & {
  order_items?: OrderItemRow[];
};

function toOrder(row: OrderRow): Order {
  return {
    id: row.id,
    customerId: row.customer_id,
    status: row.status as OrderStatus,
    channel: row.channel as OrderChannel,
    externalOrderId: row.external_order_id,
    stripePaymentId: row.stripe_payment_id ?? "",
    stripeSessionId: row.stripe_session_id,
    printifyOrderId: row.printify_order_id ?? "",
    total: row.total,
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
    customization: row.customization as OrderItemCustomization,
  };
}

export const ORDER_SORTABLE = ["created_at", "total", "status"] as const;

export async function listOrders(
  params: ListParams<"status" | "channel">
): Promise<QueryResult<ListResult<Order>>> {
  const supabase = await createClient();
  let query = supabase
    .from("orders")
    .select("*, order_items(*)", { count: "exact" });

  if (params.filters.status) query = query.eq("status", params.filters.status);
  if (params.filters.channel) query = query.eq("channel", params.filters.channel);

  if (params.q) {
    const search = isUuid(params.q)
      ? `id.eq.${params.q}`
      : orIlike(["customer_email", "external_order_id"], params.q);
    if (search) query = query.or(search);
  }

  const { data, error, count } = await query
    .order(params.sort.column, { ascending: params.sort.ascending })
    .order("id")
    .range(params.from, params.to);

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: { rows: data.map(toOrder), total: count ?? 0 }, error: null };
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

export type PendingOrderItemInput = {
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
  items: PendingOrderItemInput[];
}): Promise<QueryResult<{ id: string }>> {
  const supabase = requireServiceClient();

  const { data: orderRow, error: orderError } = await supabase
    .from("orders")
    .insert({ total: order.total, channel: order.channel, status: "pending" })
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
  extra: { customerEmail?: string | null } = {}
): Promise<{ updated: boolean; error: string | null }> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase
    .from("orders")
    .update({
      status: to,
      ...(extra.customerEmail && { customer_email: extra.customerEmail }),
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
