export type ProductType = "t-shirt" | "hoodie" | "poster" | "canvas" | "mug";

export const PRODUCT_TYPES: readonly ProductType[] = [
  "t-shirt",
  "hoodie",
  "mug",
  "poster",
  "canvas",
];

export type ProductVisibility = "public" | "hidden" | "internal";

export const PRODUCT_VISIBILITIES: readonly ProductVisibility[] = [
  "public",
  "hidden",
  "internal",
];

export interface Product {
  id: string;
  slug: string;
  name: string;
  type: ProductType;
  basePrice: number;
  printifyBlueprintId: string;
  active: boolean;
  visibility: ProductVisibility;
  thumbnailUrl: string | null;
  description: string | null;
  sortOrder: number;
  printifySyncedAt: string | null;
  printExportMultiplierFront?: number | null;
  printExportMultiplierBack?: number | null;
}

export interface ProductVariant {
  id: string;
  productId: string;
  printifyProductId: string;
  printifyVariantId: number;
  title: string;
  color: string | null;
  colorHex: string | null;
  size: string;
  price: number;
  cost: number | null;
  enabled: boolean;
  available: boolean;
  printifyRemoved: boolean;
  sortOrder: number;
  syncedAt: string | null;
}

export interface ProductImage {
  id: string;
  productId: string;
  url: string;
  storagePath: string | null;
  alt: string;
  color: string | null;
  sortOrder: number;
}

export type PrintAreaPosition = "front" | "back";

export interface PrintAreaPlacement {
  id: string;
  productId: string;
  position: PrintAreaPosition;
  color: string | null;
  x: number;
  y: number;
  scale: number;
  angle: number;
}
