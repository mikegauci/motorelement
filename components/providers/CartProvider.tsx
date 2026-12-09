"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { CartContext, type CartItem } from "@/hooks/useCart";
import { downloadArtworkFeeCents } from "@/lib/shop/downloadArtwork";
import { designerAddonsFeeCents } from "@/lib/shop/designerAddons";
import { cartItemKey, effectiveUnitPrice } from "@/lib/shop/upsells";

const STORAGE_KEY = "motorelement-cart";

function loadCart(): CartItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveCart(items: CartItem[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    /* quota exceeded — silently ignore */
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    setItems(loadCart());
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) saveCart(items);
  }, [items, loaded]);

  const openCart = useCallback(() => setIsOpen(true), []);
  const closeCart = useCallback(() => setIsOpen(false), []);

  const addItem = useCallback((item: Omit<CartItem, "quantity">) => {
    setItems((prev) => {
      const key = cartItemKey(item);
      const idx = prev.findIndex((i) => cartItemKey(i) === key);
      if (idx >= 0) {
        const updated = [...prev];
        const existing = updated[idx];
        updated[idx] = {
          ...existing,
          quantity: existing.quantity + 1,
          artworkUrl: item.artworkUrl ?? existing.artworkUrl,
          thumbnailUrl: item.thumbnailUrl ?? existing.thumbnailUrl,
          artworkSide: item.artworkSide ?? existing.artworkSide,
          textArtworkUrl: item.textArtworkUrl ?? existing.textArtworkUrl,
          textArtworkSide: item.textArtworkSide ?? existing.textArtworkSide,
          downloadArtwork: !!item.downloadArtwork,
          downloadFullUrl: item.downloadFullUrl,
          downloadCarOnlyUrl: item.downloadCarOnlyUrl,
          illustrationMode: item.illustrationMode ?? existing.illustrationMode,
          customerPhotoUrl: item.customerPhotoUrl ?? existing.customerPhotoUrl,
          customerNotes: item.customerNotes ?? existing.customerNotes,
          aiArtworkUrl: item.aiArtworkUrl ?? existing.aiArtworkUrl,
          backgroundUrl: item.backgroundUrl ?? existing.backgroundUrl,
          requestedText: item.requestedText ?? existing.requestedText,
          textPlacement: item.textPlacement ?? existing.textPlacement,
          textCorner: item.textCorner ?? existing.textCorner,
          cornerImageUrl: item.cornerImageUrl ?? existing.cornerImageUrl,
          cornerImageLabel: item.cornerImageLabel ?? existing.cornerImageLabel,
          includeSourceFiles:
            !!existing.includeSourceFiles || !!item.includeSourceFiles,
          designerPriority:
            !!existing.designerPriority || !!item.designerPriority,
          customersCornerOptIn:
            !!existing.customersCornerOptIn || !!item.customersCornerOptIn,
          generatedCarImageId: item.generatedCarImageId ?? existing.generatedCarImageId,
          cornerPhotoRef: item.cornerPhotoRef ?? existing.cornerPhotoRef,
          cornerMockupUrl: item.cornerMockupUrl ?? existing.cornerMockupUrl,
        };
        return updated;
      }
      return [...prev, { ...item, quantity: 1 }];
    });
  }, []);

  const removeItem = useCallback((key: string) => {
    setItems((prev) => prev.filter((i) => cartItemKey(i) !== key));
  }, []);

  const updateQuantity = useCallback(
    (key: string, quantity: number) => {
      if (quantity < 1) {
        removeItem(key);
        return;
      }
      setItems((prev) =>
        prev.map((i) => (cartItemKey(i) === key ? { ...i, quantity } : i))
      );
    },
    [removeItem]
  );

  const unitPrice = useCallback(
    (item: CartItem) => effectiveUnitPrice(item, items),
    [items]
  );

  const clear = useCallback(() => setItems([]), []);

  const totalItems = useMemo(
    () => items.reduce((sum, i) => sum + i.quantity, 0),
    [items]
  );

  const totalPrice = useMemo(
    () =>
      items.reduce((sum, i) => sum + effectiveUnitPrice(i, items) * i.quantity, 0) +
      downloadArtworkFeeCents(items) +
      designerAddonsFeeCents(items),
    [items]
  );

  const value = useMemo(
    () => ({
      items,
      addItem,
      removeItem,
      updateQuantity,
      unitPrice,
      clear,
      totalItems,
      totalPrice,
      isOpen,
      openCart,
      closeCart,
    }),
    [
      items,
      addItem,
      removeItem,
      updateQuantity,
      unitPrice,
      clear,
      totalItems,
      totalPrice,
      isOpen,
      openCart,
      closeCart,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
