import { createContext, useContext } from "react";
import type { ListingChoice } from "@/lib/customersCorner/fees";
import type { DesignerLayout } from "@/lib/shop/designerLayout";

export type CartLineKind = "bundle" | "brand";

export interface CartItem {
  lineId?: string;
  productId: string;
  name: string;
  type: string;
  size: string;
  color: string;
  price: number;
  quantity: number;
  artworkUrl?: string;
  thumbnailUrl?: string;
  artworkSide?: "front" | "back";
  textArtworkUrl?: string;
  textArtworkSide?: "front" | "back";
  downloadArtwork?: boolean;
  downloadFullUrl?: string;
  downloadCarOnlyUrl?: string;
  downloadSecondCarUrl?: string;
  illustrationMode?: "ai" | "designer";
  customerPhotoUrl?: string;
  customerNotes?: string;
  aiArtworkUrl?: string;
  backgroundUrl?: string;
  requestedText?: string;
  textPlacement?: "same" | "opposite";
  textCorner?: string;
  cornerImageUrl?: string;
  cornerImageLabel?: string;
  cornerImageSide?: "front" | "back";
  designerLayout?: DesignerLayout;
  includeSourceFiles?: boolean;
  designerPriority?: boolean;
  customersCornerOptIn?: boolean;
  generatedCarImageId?: string;
  cornerPhotoRef?: string;
  cornerMockupUrl?: string;
  teeDesign?: string;
  teePosition?: string;
  lineKind?: CartLineKind;
  bundleSourceRef?: string;
  listing?: { slug: string; path: string };
  cornerListing?: ListingChoice & { agreed: true };
}

interface CartContextValue {
  items: CartItem[];
  hydrated: boolean;
  addItem: (item: Omit<CartItem, "quantity">, options?: { newLine?: boolean }) => void;
  replaceItem: (lineId: string, item: Omit<CartItem, "quantity">, options?: { repointBundlesFrom?: string | null }) => boolean;
  removeItem: (key: string) => void;
  updateQuantity: (key: string, quantity: number) => void;
  removeCornerListing: (item: CartItem) => void;
  unitPrice: (item: CartItem) => number;
  clear: () => void;
  totalItems: number;
  totalPrice: number;
  isOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
}

export const CartContext = createContext<CartContextValue | null>(null);

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return ctx;
}
