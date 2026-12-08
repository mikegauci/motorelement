import { isPurchasable, optionKey } from "@/lib/supabase/queries/catalog";
import type { Product, ProductVariant } from "@/types/product";
import type {
  ProductColorOption,
  ProductOptions,
  ProductSizeOption,
} from "@/types/productOptions";

const FALLBACK_HEX = "#888888";

export function buildProductOptions(
  product: Product,
  variants: ProductVariant[]
): ProductOptions | null {
  const purchasable = variants
    .filter(isPurchasable)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  if (purchasable.length === 0) return null;

  const colors = new Map<string, ProductColorOption>();
  const sizes = new Map<string, ProductSizeOption>();
  for (const variant of purchasable) {
    if (variant.color && !colors.has(optionKey(variant.color))) {
      colors.set(optionKey(variant.color), {
        id: colors.size + 1,
        title: variant.color,
        hex: variant.colorHex ?? FALLBACK_HEX,
      });
    }
    if (!sizes.has(optionKey(variant.size))) {
      sizes.set(optionKey(variant.size), { id: sizes.size + 1, title: variant.size });
    }
  }

  return {
    id: product.id,
    title: product.name,
    description: product.description ?? "",
    colors: Array.from(colors.values()),
    sizes: Array.from(sizes.values()),
    variants: purchasable.map((variant) => ({
      id: variant.printifyVariantId,
      title: variant.title,
      price: variant.price,
      colorId: variant.color ? colors.get(optionKey(variant.color))?.id ?? 0 : 0,
      sizeId: sizes.get(optionKey(variant.size))?.id ?? 0,
    })),
  };
}
