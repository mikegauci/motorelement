import { NextResponse } from "next/server";
import { getActiveProducts } from "@/lib/supabase/queries/products";
import { getDropProductIds } from "@/lib/supabase/queries/drops";
import { getStorefrontVariants, isPurchasable } from "@/lib/supabase/queries/catalog";
import {
  BRAND_TEE_COLORS,
  BRAND_TEE_PRICE_CENTS,
  BRAND_TEE_PRODUCT_SLUG,
  BRAND_TEE_SIZES,
  UPSELL_PRODUCT_TYPES,
  brandTeePrintUrl,
} from "@/lib/shop/upsells";
import type { UpsellCatalog, UpsellProduct } from "@/types/upsell";

export const revalidate = 300;

export async function GET() {
  const [{ data: products, error }, { data: dropIds }] = await Promise.all([
    getActiveProducts(),
    getDropProductIds(),
  ]);
  if (!products || !dropIds) {
    console.error("[upsells] Products unavailable:", error);
    return NextResponse.json({ products: [], brandTee: null } satisfies UpsellCatalog);
  }

  const candidates = products.filter(
    (product) =>
      !dropIds.has(product.id) &&
      (UPSELL_PRODUCT_TYPES as readonly string[]).includes(product.type)
  );

  const withVariants = await Promise.all(
    candidates.map(async (product): Promise<UpsellProduct | null> => {
      const { data: variants } = await getStorefrontVariants(product.id);
      const purchasable = (variants ?? []).filter(isPurchasable);
      if (purchasable.length === 0) return null;
      return {
        id: product.id,
        slug: product.slug,
        name: product.name,
        type: product.type,
        variants: purchasable.map((variant) => ({
          size: variant.size,
          color: variant.color ?? "",
          price: variant.price,
        })),
      };
    })
  );

  const upsellProducts = withVariants.filter(
    (product): product is UpsellProduct => product !== null
  );
  const tee = upsellProducts.find((product) => product.slug === BRAND_TEE_PRODUCT_SLUG);
  const brandSizes = tee
    ? BRAND_TEE_SIZES.filter((size) =>
        BRAND_TEE_COLORS.every((color) =>
          tee.variants.some((variant) => variant.size === size && variant.color === color)
        )
      )
    : [];

  const catalog: UpsellCatalog = {
    products: upsellProducts,
    brandTee:
      tee && brandSizes.length > 0
        ? {
            productId: tee.id,
            price: BRAND_TEE_PRICE_CENTS,
            sizes: brandSizes,
            colors: BRAND_TEE_COLORS.map((color) => ({
              color,
              printUrl: brandTeePrintUrl(color) ?? "",
            })),
          }
        : null,
  };

  return NextResponse.json(catalog);
}
