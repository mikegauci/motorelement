import type { Product } from "@/types/product";

export interface ProductDrop {
  productId: string;
  sourceProductId: string | null;
  availableFrom: string;
  availableUntil: string;
  stockCap: number | null;
  backgroundUrl: string;
  backgroundLabel: string;
}

export type DropPhase = "upcoming" | "live" | "ended" | "sold_out";

export interface StorefrontDrop {
  drop: ProductDrop;
  product: Product;
}

export interface DropStock {
  productId: string;
  stockCap: number | null;
  taken: number;
  left: number | null;
}
