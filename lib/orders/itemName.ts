import { BRAND_TEE_NAME, brandTeeLabel } from "@/lib/shop/upsells";
import type { OrderItemCustomization } from "@/types/order";

export function orderItemName(customization: OrderItemCustomization | null | undefined, productName: string): string {
  if (customization?.lineKind === "brand") return `${BRAND_TEE_NAME} · ${brandTeeLabel(customization)}`;
  return customization?.listing?.name ?? productName;
}
