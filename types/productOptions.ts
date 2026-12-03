export interface ProductColorOption {
  id: number;
  title: string;
  hex: string;
}

export interface ProductSizeOption {
  id: number;
  title: string;
}

export interface ProductVariantOption {
  id: number;
  title: string;
  price: number;
  sizeId: number;
  colorId: number;
}

export interface ProductImageSet {
  front: string | null;
  back: string | null;
  other: string[];
}

export interface ProductOptions {
  id: string;
  title: string;
  description: string;
  colors: ProductColorOption[];
  sizes: ProductSizeOption[];
  variants: ProductVariantOption[];
  images: Record<number, ProductImageSet>;
}
