import type { CartItem } from "@/hooks/useCart";
import type { OrderItem } from "@/types/order";
import type { z } from "zod";
import type { listingDetailsSchema } from "./details";
import { LISTING_TYPE_LABELS, LISTING_TYPES, type ListingType } from "./path";

export const LISTING_ON_PRODUCT_PAGES = false;

export const LISTING_FEES: Record<ListingType, number> = { apparel: 500, poster: 250, canvas: 250 };
export const MAX_LISTING_FEE = 800;
export const OWNER_SHARE_PERCENT = 10;
export const LISTING_FEE_LABEL = "Customer's Corner listing";

export type ListingChoice = z.input<typeof listingDetailsSchema>;

interface ListingFee {
  types: ListingType[];
  amount: number;
}

export function listingFeeCents(types: readonly ListingType[], alreadyPaid = 0) {
  const full = types.reduce((sum, type) => sum + LISTING_FEES[type], 0);
  return Math.max(0, Math.min(full, MAX_LISTING_FEE - alreadyPaid));
}

export function sortedTypes(types: readonly string[]): ListingType[] {
  return LISTING_TYPES.filter((type) => types.includes(type));
}

export function listingFeeLabel(types: readonly ListingType[]) {
  return `${LISTING_FEE_LABEL} · ${sortedTypes(types)
    .map((type) => LISTING_TYPE_LABELS[type])
    .join(", ")}`;
}

export function splitListingFee({ lineTotal, customization }: Pick<OrderItem, "lineTotal" | "customization">) {
  const fee = customization?.listingFee;
  return {
    lineTotal: lineTotal - (fee?.amount ?? 0),
    listingFee: fee ? { label: listingFeeLabel(fee.types), amount: fee.amount } : null,
  };
}

export function combineListingFees<T>(
  lines: readonly T[],
  read: (line: T) => { design: string; types: readonly ListingType[] } | null
): Map<T, ListingFee> {
  const byDesign = new Map<string, { line: T; types: ListingType[] }>();
  for (const line of lines) {
    const choice = read(line);
    if (!choice || choice.types.length === 0) continue;
    const found = byDesign.get(choice.design);
    if (found) found.types.push(...choice.types);
    else byDesign.set(choice.design, { line, types: [...choice.types] });
  }
  return new Map(
    Array.from(byDesign.values(), ({ line, types }) => {
      const wanted = sortedTypes(types);
      return [line, { types: wanted, amount: listingFeeCents(wanted) }];
    })
  );
}

export function designKey(item: CartItem) {
  const design =
    item.illustrationMode === "designer" ? item.customerPhotoUrl : item.generatedCarImageId ?? item.artworkUrl;
  return design ?? item.lineId ?? item.productId;
}

export function cartListingFees(items: readonly CartItem[]) {
  return combineListingFees(items, (item) => {
    if (!item.cornerListing || item.lineKind || item.listing) return null;
    return { design: designKey(item), types: item.cornerListing.product_types };
  });
}

export function cartListingFeeCents(items: readonly CartItem[]) {
  return Array.from(cartListingFees(items).values()).reduce((sum, { amount }) => sum + amount, 0);
}
