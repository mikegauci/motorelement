import { getDropStock, getDropsByProductIds } from "@/lib/supabase/queries/drops";
import type { Order } from "@/types/order";

interface DropViolation {
  productId: string;
  reason: "outside_window" | "over_cap";
  detail: string;
}

export async function findDropViolations(order: Order): Promise<DropViolation[]> {
  const items = order.items ?? [];
  const productIds = Array.from(new Set(items.map((item) => item.productId)));
  const { data: drops, error } = await getDropsByProductIds(productIds);
  if (!drops) throw new Error(`Drop lookup failed: ${error}`);
  if (drops.size === 0) return [];

  const violations: DropViolation[] = [];
  const reservedAt = Date.parse(order.createdAt);
  for (const drop of Array.from(drops.values())) {
    if (
      reservedAt < Date.parse(drop.availableFrom) ||
      reservedAt >= Date.parse(drop.availableUntil)
    ) {
      violations.push({
        productId: drop.productId,
        reason: "outside_window",
        detail: `Checkout started ${order.createdAt}, window ${drop.availableFrom} – ${drop.availableUntil}`,
      });
    }
  }

  const capped = Array.from(drops.values()).filter((drop) => drop.stockCap !== null);
  if (capped.length > 0) {
    const { data: stock, error: stockError } = await getDropStock(capped, {
      includePending: false,
    });
    if (!stock) throw new Error(`Drop stock lookup failed: ${stockError}`);
    for (const drop of capped) {
      const taken = stock.get(drop.productId)?.taken ?? 0;
      if (drop.stockCap !== null && taken > drop.stockCap) {
        violations.push({
          productId: drop.productId,
          reason: "over_cap",
          detail: `${taken} paid units for a cap of ${drop.stockCap}`,
        });
      }
    }
  }

  return violations;
}
