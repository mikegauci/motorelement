import { unstable_cache } from "next/cache";
import { isPurchasable, getStorefrontVariants } from "@/lib/supabase/queries/catalog";
import { getDropProductIds } from "@/lib/supabase/queries/drops";
import { getActiveProducts } from "@/lib/supabase/queries/products";
import { isWallArt, isWallArtSize } from "@/lib/shop/wallArt";
import { CORNER_PRODUCT_LABELS, productsFor, type CornerProduct } from "./path";
import { listedPriceCents } from "./price";
import type { CornerListing } from "./listings";

interface CornerVariant {
  id: string;
  color: string;
  size: string;
  price: number;
}

export interface CornerProductOption {
  id: string;
  type: CornerProduct;
  label: string;
  colors: { name: string; hex: string }[];
  sizes: string[];
  variants: CornerVariant[];
}

export async function cornerProducts(
  listing: Pick<CornerListing, "product_types" | "two_sided">
): Promise<CornerProductOption[]> {
  const [products, drops] = await Promise.all([getActiveProducts(), getDropProductIds()]);
  const dropIds = drops.data;
  if (!products.data || !dropIds) throw new Error(`Corner products: ${products.error ?? drops.error}`);
  const available = products.data.filter(({ id }) => !dropIds.has(id));
  const options = await Promise.all(
    productsFor(listing.product_types).map(async (type) => {
      const product = available.find((candidate) => candidate.type === type);
      if (!product) return null;
      const { data, error } = await getStorefrontVariants(product.id);
      if (!data) throw new Error(`Corner variants: ${error}`);
      const variants = data.filter(
        (variant) => isPurchasable(variant) && variant.color && (!isWallArt(type) || isWallArtSize(type, variant.size))
      );
      if (variants.length === 0) return null;
      const colors = new Map(variants.map((variant) => [variant.color!, variant.colorHex ?? "#808080"]));
      return {
        id: product.id,
        type,
        label: CORNER_PRODUCT_LABELS[type],
        colors: Array.from(colors, ([name, hex]) => ({ name, hex })),
        sizes: Array.from(new Set(variants.map(({ size }) => size))),
        variants: variants.map(({ id, color, size, price }) => ({
          id,
          color: color!,
          size,
          price: listedPriceCents(price, type, listing.two_sided),
        })),
      };
    })
  );
  return options.filter((option) => option !== null);
}

export const listedTeePrice = unstable_cache(
  async () => {
    const [tee] = await cornerProducts({ product_types: ["apparel"], two_sided: false });
    return tee?.type === "t-shirt" ? Math.min(...tee.variants.map(({ price }) => price)) : null;
  },
  ["corner-tee-price"],
  { revalidate: 600 }
);
