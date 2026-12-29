"use client";

import { useHydrated } from "@/hooks/useHydrated";
import { useLayoutEffect, useState, useEffect, useCallback, useMemo, useRef } from "react";
import { CartContext, type CartItem } from "@/hooks/useCart";
import { downloadArtworkFeeCents } from "@/lib/shop/downloadArtwork";
import { designerAddonsFeeCents } from "@/lib/shop/designerAddons";
import { cartListingFeeCents, designKey } from "@/lib/customersCorner/fees";
import { cartItemKey, cartLineKey, designRef, effectiveUnitPrice } from "@/lib/shop/upsells";
import { useCartOffers } from "./OfferSettingsProvider";
import { dollars, trackEvent } from "@/lib/analytics/ga";
import { editableRef, forgetDesignsExcept } from "@/components/shop/customizer/designHandoff";

const EMPTY_CART: CartItem[] = [];
const STORAGE_KEY = "motorelement-cart";

function newLineId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function loadCart(): CartItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item: CartItem) => (item.lineId ? item : { ...item, lineId: newLineId() }));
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
  const loaded = useHydrated();
  const [storedItems, setItems] = useState(loadCart);
  const items = loaded ? storedItems : EMPTY_CART;
  const offers = useCartOffers();
  const [isOpen, setIsOpen] = useState(false);
  const itemsRef = useRef(items);
  useLayoutEffect(() => { itemsRef.current = items })

  useEffect(() => {
    if (!loaded) return;
    saveCart(items);
    const refs = new Set<string>();
    for (const item of items) {
      const ref = editableRef(item);
      if (ref) refs.add(ref);
      if (item.bundleSourceRef) refs.add(item.bundleSourceRef);
    }
    forgetDesignsExcept(refs);
  }, [items, loaded]);

  const openCart = useCallback(() => setIsOpen(true), []);
  const closeCart = useCallback(() => setIsOpen(false), []);

  const addItem = useCallback((item: Omit<CartItem, "quantity">, options?: { newLine?: boolean }) => {
    trackEvent("add_to_cart", {
      currency: "USD",
      value: dollars(item.price),
      items: [
        {
          item_id: item.productId,
          item_name: item.name,
          item_variant: [item.color, item.size].filter(Boolean).join(" / "),
          price: dollars(item.price),
          quantity: 1,
        },
      ],
    });
    setItems((prev) => {
      const key = cartItemKey(item);
      const idx = options?.newLine ? -1 : prev.findIndex((i) => cartItemKey(i) === key);
      if (idx >= 0) {
        const updated = [...prev];
        const existing = updated[idx];
        updated[idx] = {
          ...existing,
          quantity: existing.quantity + 1,
          artworkUrl: item.artworkUrl ?? existing.artworkUrl,
          thumbnailUrl: item.thumbnailUrl ?? existing.thumbnailUrl,
          artworkSide: item.artworkSide ?? existing.artworkSide,
          textArtworkUrl: item.artworkUrl ? item.textArtworkUrl : existing.textArtworkUrl,
          textArtworkSide: item.artworkUrl ? item.textArtworkSide : existing.textArtworkSide,
          downloadArtwork: !!item.downloadArtwork,
          downloadFullUrl: item.downloadFullUrl,
          downloadCarOnlyUrl: item.downloadCarOnlyUrl,
          downloadSecondCarUrl: item.downloadSecondCarUrl,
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
          cornerImageSide: item.cornerImageUrl ? item.cornerImageSide : existing.cornerImageSide,
          designerLayout: item.designerLayout ?? existing.designerLayout,
          includeSourceFiles:
            !!existing.includeSourceFiles || !!item.includeSourceFiles,
          designerPriority:
            !!existing.designerPriority || !!item.designerPriority,
          customersCornerOptIn:
            !!existing.customersCornerOptIn || !!item.customersCornerOptIn,
          generatedCarImageId: item.generatedCarImageId ?? existing.generatedCarImageId,
          cornerListing: item.cornerListing,
          cornerPhotoRef: item.cornerPhotoRef ?? existing.cornerPhotoRef,
          cornerMockupUrl: item.cornerMockupUrl ?? existing.cornerMockupUrl,
        };
        return updated;
      }
      return [...prev, { ...item, lineId: newLineId(), quantity: 1 }];
    });
  }, []);

  const replaceItem = useCallback(
    (
      lineId: string,
      item: Omit<CartItem, "quantity">,
      options?: { repointBundlesFrom?: string | null },
    ) => {
      if (!itemsRef.current.some((i) => i.lineId === lineId)) return false;
      setItems((prev) => {
        const original = prev.find((i) => i.lineId === lineId);
        if (!original) return prev;
        const replacement: CartItem = { ...item, lineId, quantity: original.quantity };
        const from = options?.repointBundlesFrom;
        const to = designRef(replacement);
        return prev.map((i) => {
          if (i.lineId === lineId) return replacement;
          if (from && to && from !== to && i.lineKind === "bundle" && i.bundleSourceRef === from) {
            return { ...i, bundleSourceRef: to };
          }
          return i;
        });
      });
      return true;
    },
    []
  );

  const removeItem = useCallback((key: string) => {
    setItems((prev) => prev.filter((i) => cartLineKey(i) !== key));
  }, []);

  const removeCornerListing = useCallback((item: CartItem) => {
    const ref = designKey(item);
    setItems((prev) => prev.map((i) => (designKey(i) === ref ? { ...i, cornerListing: undefined } : i)));
  }, []);

  const updateQuantity = useCallback(
    (key: string, quantity: number) => {
      if (quantity < 1) {
        removeItem(key);
        return;
      }
      setItems((prev) =>
        prev.map((i) => (cartLineKey(i) === key ? { ...i, quantity } : i))
      );
    },
    [removeItem]
  );

  const unitPrice = useCallback(
    (item: CartItem) => effectiveUnitPrice(item, items, offers),
    [items, offers]
  );

  const clear = useCallback(() => setItems([]), []);

  const totalItems = useMemo(
    () => items.reduce((sum, i) => sum + i.quantity, 0),
    [items]
  );

  const totalPrice = useMemo(
    () =>
      items.reduce((sum, i) => sum + effectiveUnitPrice(i, items, offers) * i.quantity, 0) +
      downloadArtworkFeeCents(items) +
      designerAddonsFeeCents(items) +
      cartListingFeeCents(items),
    [items, offers]
  );

  const value = useMemo(
    () => ({
      items,
      hydrated: loaded,
      addItem,
      replaceItem,
      removeItem,
      updateQuantity,
      removeCornerListing,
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
      loaded,
      addItem,
      replaceItem,
      removeItem,
      updateQuantity,
      removeCornerListing,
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
