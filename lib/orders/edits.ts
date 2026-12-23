import { isPurchasable, optionKey } from "@/lib/supabase/queries/catalog";
import type { Order, OrderItem } from "@/types/order";
import type { ProductVariant } from "@/types/product";

const SUBMISSION_GRACE_MS = 10 * 60 * 1000;

export function canEditOrder(order: Order): boolean {
  if (order.combinedShipping || order.printifyOrderId) return false;
  if (order.status === "awaiting_artwork" || order.status === "fulfillment_failed") return true;
  return order.status === "paid" && !!order.paidAt && Date.now() - Date.parse(order.paidAt) > SUBMISSION_GRACE_MS;
}

export function editableVariants(item: OrderItem, variants: ProductVariant[]): ProductVariant[] {
  const current = variants.find((variant) => variant.printifyVariantId === item.printifyVariantId);
  const limit = current?.price ?? item.customization?.listPrice ?? item.price;
  return variants.filter(
    (variant) =>
      variant.printifyVariantId === item.printifyVariantId ||
      (isPurchasable(variant) &&
        variant.price <= limit &&
        (item.customization?.lineKind !== "brand" || optionKey(variant.color) === optionKey(item.color)))
  );
}
