import { SHOP_CATEGORIES } from "@/lib/shop/productCategories";
import type { Product } from "@/types/product";
import { GiftCardTile } from "@/components/shop/giftCards/GiftCardPromos";
import { ProductCard } from "./ProductCard";

export function ProductCatalog({ products, giftCards }: { products: Product[]; giftCards: boolean }) {
  // Start with pairs so the remaining products fill complete rows of three.
  const pairedCount = [0, 4, 2][(products.length + Number(giftCards)) % 3];
  const anchors = new Map(
    SHOP_CATEGORIES.map(({ type, slug }) => [
      products.find((product) => product.type === type)?.id,
      slug,
    ])
  );

  return (
    <div className="mt-10 grid gap-x-6 gap-y-12 sm:grid-cols-6">
      {products.map((product, index) => {
        const wide = index < pairedCount;
        return (
          <ProductCard
            key={product.id}
            product={product}
            id={anchors.get(product.id)}
            priority={index < 2}
            sizes={wide ? "(min-width: 1280px) 604px, (min-width: 640px) 50vw, 100vw" : "(min-width: 1280px) 395px, (min-width: 640px) 33vw, 100vw"}
            className={`scroll-mt-28 ${wide ? "sm:col-span-3" : "sm:col-span-2"}`}
          />
        );
      })}
      {giftCards && (
        <GiftCardTile className={products.length < pairedCount ? "sm:col-span-3" : "sm:col-span-2"} />
      )}
    </div>
  );
}
