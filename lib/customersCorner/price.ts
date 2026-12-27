import { OPPOSITE_SIDE_PRICE_CENTS, oppositeSideEligible } from "@/lib/shop/oppositeSide";
import type { ProductType } from "@/types/product";

const LISTING_DISCOUNT_CENTS = 300;

export function listedPriceCents(variantPrice: number, type: ProductType, twoSided: boolean) {
  const secondSide = twoSided && oppositeSideEligible(type) ? OPPOSITE_SIDE_PRICE_CENTS : 0;
  return variantPrice + secondSide - LISTING_DISCOUNT_CENTS;
}
