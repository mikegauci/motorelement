"use client";

import { useCart } from "@/hooks/useCart";
import { useSavedCodeState } from "@/hooks/useSavedCode";
import { CreatorCodeEntry } from "@/components/shop/creators/CreatorCodeEntry";
import { codeBeatsBundle } from "@/lib/conversion/savedCode";
import { cartBundleSavingsCents } from "@/lib/shop/upsells";
import { useCartOffers } from "@/components/providers/OfferSettingsProvider";

export function SavedCodeNote({ className = "" }: { className?: string }) {
  const { items, totalPrice } = useCart();
  const { saved, creatorCodes } = useSavedCodeState();
  const offers = useCartOffers();
  if (items.length === 0) return null;
  if (!saved) return creatorCodes ? <CreatorCodeEntry className={className} /> : null;

  const bundleSavingsCents = cartBundleSavingsCents(items, offers);
  const useCode = codeBeatsBundle({
    bundleSavingsCents,
    discountedSubtotalCents: totalPrice,
    percentOff: saved.percentOff,
  });

  let message: string;
  if (bundleSavingsCents === 0) {
    message = `${saved.percentOff}% off will be applied at checkout.`;
  } else if (useCode) {
    message = `Saves more than your bundle: ${saved.percentOff}% off full prices at checkout instead of the bundle discount.`;
  } else {
    message = "Your bundle saves more, so we're keeping this code for your next order.";
  }

  return (
    <div className={`border border-dashed border-ignition/60 px-4 py-3 ${className}`}>
      <p className="font-sub text-xs font-bold uppercase tracking-widest text-white">
        Code <span className="font-mono text-ignition">{saved.code}</span>
      </p>
      <p className="mt-1 font-body text-sm text-muted">{message}</p>
    </div>
  );
}
