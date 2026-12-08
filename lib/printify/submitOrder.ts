import { getFulfillmentPrintAreas } from "@/lib/supabase/queries/catalog";
import type { Order, OrderItem, OrderShippingAddress } from "@/types/order";
import {
  createPrintifyOrder,
  type PrintifyAddress,
  type PrintifyLineItem,
} from "./helpers";
import { buildPrintAreas } from "./printAreas";

type PrintifyOrderPayload = {
  externalId: string;
  lineItems: PrintifyLineItem[];
  address: PrintifyAddress;
};

function isPrintableItem(item: OrderItem): boolean {
  return (
    item.illustrationMode === "ai" &&
    !!item.printifyProductId &&
    !!item.printifyVariantId &&
    !!(item.frontArtworkUrl || item.backArtworkUrl)
  );
}

function toPrintifyAddress(
  shipping: OrderShippingAddress,
  email: string
): PrintifyAddress {
  const [firstName, ...rest] = shipping.name.trim().split(/\s+/);
  return {
    first_name: firstName ?? "",
    last_name: rest.join(" "),
    email,
    ...(shipping.phone && { phone: shipping.phone }),
    country: shipping.country,
    region: shipping.state ?? "",
    address1: shipping.line1,
    address2: shipping.line2 ?? "",
    city: shipping.city,
    zip: shipping.postalCode,
  };
}

async function toPrintifyLineItem(item: OrderItem): Promise<PrintifyLineItem> {
  const { data: placements, error } = await getFulfillmentPrintAreas(item.productId);
  if (error) throw new Error(`Print areas unavailable: ${error}`);
  const primarySide: "front" | "back" = item.frontArtworkUrl ? "front" : "back";
  const secondarySide: "front" | "back" | null =
    primarySide === "front" && item.backArtworkUrl ? "back" : null;

  return {
    product_id: item.printifyProductId!,
    variant_id: item.printifyVariantId!,
    quantity: item.quantity,
    print_areas: buildPrintAreas({
      placements: placements ?? [],
      artworkUrl: (item.frontArtworkUrl ?? item.backArtworkUrl)!,
      artworkSide: primarySide,
      textArtworkUrl: secondarySide ? item.backArtworkUrl : null,
      textArtworkSide: secondarySide,
      color: item.color,
    }),
  };
}

async function buildPrintifyOrderPayload(
  order: Order
): Promise<PrintifyOrderPayload> {
  if (!order.shippingAddress) {
    throw new Error("Order has no shipping address");
  }
  if (!order.customerEmail) {
    throw new Error("Order has no customer email");
  }

  const items = order.items ?? [];
  const unprintable = items.filter((item) => !isPrintableItem(item));
  if (items.length === 0 || unprintable.length > 0) {
    throw new Error(
      `Order has ${unprintable.length} item(s) without print-ready artwork or Printify ids`
    );
  }

  return {
    externalId: order.id,
    lineItems: await Promise.all(items.map(toPrintifyLineItem)),
    address: toPrintifyAddress(order.shippingAddress, order.customerEmail),
  };
}

function isPrintifyDryRun(): boolean {
  return process.env.PRINTIFY_DRY_RUN === "true";
}

export async function submitOrder(
  order: Order
): Promise<{ printifyOrderId: string | null; payload: PrintifyOrderPayload }> {
  const payload = await buildPrintifyOrderPayload(order);
  if (isPrintifyDryRun()) {
    console.log("[printify] dry run, not submitting", JSON.stringify(payload));
    return { printifyOrderId: null, payload };
  }
  const printifyOrder = await createPrintifyOrder(payload);
  return { printifyOrderId: printifyOrder.id, payload };
}
