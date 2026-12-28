"use client";

import { useCart } from "@/hooks/useCart";
import { cartListingFees, LISTING_FEE_LABEL, sortedTypes } from "@/lib/customersCorner/fees";
import { LISTING_TYPE_LABELS } from "@/lib/customersCorner/path";

export function ListingFeeRows({ className = "font-body text-sm" }: { className?: string }) {
  const { items, removeCornerListing } = useCart();
  return Array.from(cartListingFees(items), ([item, fee]) => (
    <div key={item.lineId} className={`flex justify-between gap-4 ${className}`}>
      <div className="min-w-0">
        <p className="text-muted">{LISTING_FEE_LABEL}</p>
        <p className="mt-0.5 text-xs text-muted">
          {sortedTypes(fee.types)
            .map((type) => LISTING_TYPE_LABELS[type])
            .join(", ")}
          {" · "}
          <button
            type="button"
            onClick={() => removeCornerListing(item)}
            aria-label={`Remove the Customer's Corner listing for ${item.name}`}
            className="underline underline-offset-4 hover:text-white"
          >
            Remove
          </button>
        </p>
      </div>
      <span className="font-mono text-emerald-400">${(fee.amount / 100).toFixed(2)}</span>
    </div>
  ));
}
