"use client";

import { useMemo, useState } from "react";
import { CartContext, type CartItem } from "@/hooks/useCart";
import { UpsellOffers } from "@/components/shop/upsell/UpsellOffers";
import { applyCartOffers, bundleUnitPrice, effectiveUnitPrice, formatCents } from "@/lib/shop/upsells";
import type { CartOfferSettings } from "@/lib/offers/settings";
import type { UpsellCatalog } from "@/types/upsell";

const SAMPLE_ARTWORK = "/images/gallery/builds/nsx-after.jpg";
const ANCHOR_TYPES = ["t-shirt", "hoodie", "poster", "canvas", "mug"];
const noop = () => {};

export function CartOfferPreview({ catalog, offers }: { catalog: UpsellCatalog; offers: CartOfferSettings }) {
  const [type, setType] = useState("t-shirt");
  const [layout, setLayout] = useState<"drawer" | "page">("drawer");
  const [notice, setNotice] = useState("");
  const anchor = useMemo<CartItem>(
    () => ({
      productId: "00000000-0000-4000-8000-000000000000",
      name: "Custom " + type,
      type,
      size: "L",
      color: "Black",
      price: catalog.products.find((p) => p.type === type)?.variants[0]?.price ?? 3500,
      quantity: 1,
      artworkUrl: SAMPLE_ARTWORK,
      illustrationMode: "ai",
    }),
    [type, catalog]
  );
  const items = useMemo(() => [anchor], [anchor]);
  const cart = useMemo(
    () => ({
      items,
      hydrated: true,
      addItem: noop,
      replaceItem: () => false,
      removeItem: noop,
      updateQuantity: noop,
      removeCornerListing: noop,
      unitPrice: (item: CartItem) => effectiveUnitPrice(item, items, offers),
      clear: noop,
      totalItems: 1,
      totalPrice: anchor.price,
      isOpen: true,
      openCart: noop,
      closeCart: noop,
    }),
    [items, anchor, offers]
  );
  const previewCatalog = useMemo(() => applyCartOffers(catalog, offers), [catalog, offers]);
  const style = "ml-2 min-h-11 border border-border bg-obsidian px-3 text-white";
  const sample = catalog.products.find((p) => p.type !== type)?.variants[0]?.price;

  return (
    <>
      <div className="flex flex-wrap items-center gap-4 border-y border-border py-4 text-sm">
        <label>
          In cart
          <select className={style} value={type} onChange={(e) => setType(e.target.value)}>
            {ANCHOR_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Shown in
          <select
            className={style}
            value={layout}
            onChange={(e) => setLayout(e.target.value as "drawer" | "page")}
          >
            <option value="drawer">Cart drawer</option>
            <option value="page">Cart page</option>
          </select>
        </label>
        {sample !== undefined && offers.bundle.enabled && (
          <span className="text-muted">
            Bundle example: {formatCents(sample)} → {formatCents(bundleUnitPrice(sample, offers))}
          </span>
        )}
      </div>
      <div className={"mx-auto mt-6 bg-void " + (layout === "drawer" ? "max-w-md border border-border" : "max-w-4xl")}>
        <CartContext.Provider value={cart}>
          <UpsellOffers
            key={[type, layout].join("/")}
            layout={layout}
            preview={{ catalog: previewCatalog, offers, onNotice: setNotice }}
          />
        </CartContext.Provider>
        {!offers.bundle.enabled && !offers.brandTee.enabled && (
          <p className="p-8 text-center text-muted">Both cart offers are off. Customers see no offers in the cart.</p>
        )}
      </div>
      <p role="status" className="mt-4 text-center text-sm text-white">
        {notice}
      </p>
    </>
  );
}
