export type ProductType = "t-shirt" | "hoodie" | "poster" | "canvas" | "mug";

export type ProductVisibility = "public" | "hidden" | "internal";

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
  printExportMultiplierFront?: number | null;
  printExportMultiplierBack?: number | null;
}
