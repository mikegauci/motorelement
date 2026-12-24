import type { ProductType } from "@/types/product";

interface ShopCategory {
  slug: string;
  productSlug: string;
  type: ProductType;
  label: string;
}

export const SHOP_CATEGORIES: ShopCategory[] = [
  { slug: "tees", productSlug: "custom-car-t-shirt", type: "t-shirt", label: "Tees" },
  { slug: "hoodies", productSlug: "custom-car-hoodie", type: "hoodie", label: "Hoodies" },
  { slug: "mugs", productSlug: "custom-car-mug", type: "mug", label: "Mugs" },
  { slug: "posters", productSlug: "custom-car-poster", type: "poster", label: "Posters" },
  { slug: "canvas", productSlug: "custom-car-canvas-print", type: "canvas", label: "Canvas" },
];

export const SHOP_ALL_HREF = "/products";

export function categoryHref(category: ShopCategory) {
  return `/product/${category.productSlug}`;
}
