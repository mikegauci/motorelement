import { printifyFetch, shopPath } from "./client";
import type { PrintAreas } from "./printAreas";

export interface PrintifyAddress {
  first_name: string;
  last_name: string;
  email: string;
  phone?: string;
  country: string;
  region: string;
  address1: string;
  address2?: string;
  city: string;
  zip: string;
}

export interface PrintifyLineItem {
  product_id?: string;
  blueprint_id?: number;
  print_provider_id?: number;
  variant_id: number;
  quantity: number;
  print_areas?: PrintAreas;
}

interface PrintifyOrder {
  id: string;
  status: string;
  address_to: PrintifyAddress;
  line_items: Array<{
    product_id: string;
    variant_id: number;
    quantity: number;
  }>;
  total_price: number;
  total_shipping: number;
  created_at: string;
  shipments: Array<{
    carrier: string;
    number: string;
    url: string;
    delivered_at: string | null;
  }>;
}

export async function sendPrintifyOrderToProduction(
  printifyOrderId: string
): Promise<void> {
  await printifyFetch<unknown>(
    shopPath(`/orders/${encodeURIComponent(printifyOrderId)}/send_to_production.json`),
    { method: "POST" }
  );
}

const PRINTIFY_CANCELLABLE_STATUSES = ["on-hold", "payment-not-received"];

export function isPrintifyCancellable(printifyStatus: string | null): boolean {
  return !printifyStatus || PRINTIFY_CANCELLABLE_STATUSES.includes(printifyStatus);
}

export async function cancelPrintifyOrder(
  printifyOrderId: string
): Promise<{ status: string | null }> {
  const order = await printifyFetch<{ status?: string }>(
    shopPath(`/orders/${encodeURIComponent(printifyOrderId)}/cancel.json`),
    { method: "POST" }
  );
  return { status: order?.status ?? null };
}

export async function getPrintifyProductBlueprint(
  productId: string
): Promise<{ blueprintId: number; printProviderId: number }> {
  const product = await printifyFetch<{ blueprint_id: number; print_provider_id: number }>(
    shopPath(`/products/${productId}.json`)
  );
  if (!product.blueprint_id || !product.print_provider_id) {
    throw new Error(`Printify product ${productId} has no blueprint or print provider`);
  }
  return { blueprintId: product.blueprint_id, printProviderId: product.print_provider_id };
}

export const PRINTIFY_SHIPPING_METHOD = {
  standard: 1,
  express: 3,
} as const;

export async function createPrintifyOrder({
  externalId,
  label,
  lineItems,
  address,
  sendShippingNotification = false,
  shippingMethod = PRINTIFY_SHIPPING_METHOD.standard,
}: {
  externalId: string;
  label?: string;
  lineItems: PrintifyLineItem[];
  address: PrintifyAddress;
  sendShippingNotification?: boolean;
  shippingMethod?: number;
}): Promise<PrintifyOrder> {
  return printifyFetch<PrintifyOrder>(shopPath("/orders.json"), {
    method: "POST",
    body: JSON.stringify({
      external_id: externalId,
      ...(label && { label }),
      line_items: lineItems,
      shipping_method: shippingMethod,
      is_printify_express: shippingMethod === PRINTIFY_SHIPPING_METHOD.express,
      send_shipping_notification: sendShippingNotification,
      address_to: address,
    }),
  });
}

export async function getPrintifyOrderCosts(
  printifyOrderId: string
): Promise<{ products: number; shipping: number }> {
  const order = await printifyFetch<{ total_price: number; total_shipping: number; total_tax?: number }>(
    shopPath(`/orders/${encodeURIComponent(printifyOrderId)}.json`)
  );
  return { products: order.total_price + (order.total_tax ?? 0), shipping: order.total_shipping };
}
