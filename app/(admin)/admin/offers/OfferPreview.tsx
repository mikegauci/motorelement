"use client";

import { useState } from "react";
import { OfferPanel } from "@/components/shop/OfferPanel";
import { recommendations, termsFrom, type Stage } from "@/lib/offers/rules";
import type { PostPurchaseOffer } from "@/lib/offers/settings";
import type { UpsellProduct } from "@/types/upsell";

const ORDERED_TYPES = ["t-shirt", "hoodie", "poster", "canvas", "mug"];

export function OfferPreview({
  products,
  stage,
  offer,
}: {
  products: UpsellProduct[];
  stage: Stage;
  offer: PostPurchaseOffer;
}) {
  const [type, setType] = useState("t-shirt");
  const [country, setCountry] = useState("US");
  const [quick, setQuick] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [version, setVersion] = useState(0);
  const [openedAt] = useState(() => Date.now());
  const terms = termsFrom(offer);
  const expires = openedAt + terms.expiryHours * 3600000;
  const options = offer.enabled ? recommendations(products, [type], type, country, offer.productIds) : [];
  const style = "ml-2 min-h-11 border border-border bg-obsidian px-3 text-white";
  return (
    <>
      <div className="flex flex-wrap items-center gap-4 border-y border-border py-4 text-sm">
        <label>
          Ordered
          <select className={style} value={type} onChange={(e) => setType(e.target.value)}>
            {ORDERED_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Ships to
          <select className={style} value={country} onChange={(e) => setCountry(e.target.value)}>
            {["US", "GB", "CA", "AU", "NZ"].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          <input type="checkbox" checked={quick} onChange={(e) => setQuick(e.target.checked)} /> Saved card
        </label>
        <label>
          <input type="checkbox" checked={mobile} onChange={(e) => setMobile(e.target.checked)} /> Mobile
          width
        </label>
        <button type="button" className="min-h-11 underline" onClick={() => setVersion((n) => n + 1)}>
          Reset preview
        </button>
      </div>
      <div
        className={
          "mx-auto mt-6 bg-black px-6 py-10 text-center " + (mobile ? "max-w-[390px]" : "max-w-2xl")
        }
      >
        {stage === "confirmation" ? (
          <>
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-ignition/20 text-3xl">
              ✓
            </div>
            <h2 className="mt-6 text-3xl font-bold text-white">ORDER CONFIRMED</h2>
            <p className="mt-4 text-sm text-muted">
              Thank you for your purchase. We’ll send updates to alex@example.com.
            </p>
            <p className="mt-2 font-mono text-xs text-muted">Order #1042</p>
          </>
        ) : (
          <h2 className="text-3xl font-bold text-white">YOUR MATCHING GEAR</h2>
        )}
        {!offer.enabled ? (
          <p className="p-8 text-muted">This offer is off. Customers see the page without it.</p>
        ) : options.length ? (
          <OfferPanel
            key={[type, country, quick, version, terms.expiryHours].join("/")}
            stage={stage}
            terms={terms}
            copy={offer}
            products={options}
            size="L"
            color="Black"
            country={country}
            source="/images/gallery/builds/nsx-after.jpg"
            expires={expires}
            card={quick ? { last4: "4242", destination: "Sample Street, Austin, TX" } : undefined}
          />
        ) : (
          <p className="p-8">No eligible products for this order. Customers see no offer.</p>
        )}
        {stage === "confirmation" && (
          <div className="mt-12 border border-border bg-obsidian p-6 text-left">
            <h3 className="text-xl font-bold">ORDER DETAILS</h3>
            <p className="mt-4 capitalize">Custom {type} · Qty 1</p>
          </div>
        )}
      </div>
    </>
  );
}
