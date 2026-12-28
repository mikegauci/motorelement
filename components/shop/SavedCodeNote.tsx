"use client";

import { useState } from "react";
import { useCart } from "@/hooks/useCart";
import type { CartGiftCards } from "@/hooks/useCartGiftCards";
import { useOwnerLink } from "@/hooks/useOwnerLink";
import { useSavedCodeState } from "@/hooks/useSavedCode";
import { CreatorCodeEntry } from "@/components/shop/creators/CreatorCodeEntry";
import { codeSavesMore } from "@/lib/conversion/savedCode";
import { cartBundleSavingsCents, formatCents } from "@/lib/shop/upsells";
import { useCartOffers } from "@/components/providers/OfferSettingsProvider";

const boxClass = "border border-dashed border-ignition/60 px-4 py-3";
const titleClass = "font-sub text-xs font-bold uppercase tracking-widest text-white";

export function SavedCodeNote({ giftCards, className = "" }: { giftCards: CartGiftCards; className?: string }) {
  const { items, totalPrice } = useCart();
  const { saved, creatorCodes } = useSavedCodeState();
  const { link, savings: linkSavings, remove } = useOwnerLink();
  const [failed, setFailed] = useState(false);
  const offers = useCartOffers();
  const { quote } = giftCards;
  if (items.length === 0) return null;

  const bundleSavings = cartBundleSavingsCents(items, offers);
  const savingsCents = bundleSavings + linkSavings;
  const useCode = quote
    ? quote.discount !== null
    : saved !== null &&
      codeSavesMore({
        savingsCents,
        discountedSubtotalCents: totalPrice - linkSavings,
        percentOff: saved.percentOff,
      });
  const current = linkSavings === 0 ? "bundle" : bundleSavings === 0 ? "design link" : "bundle and design link";

  async function removeLink() {
    setFailed(false);
    if (!(await remove())) return setFailed(true);
    if (giftCards.active) void giftCards.send();
  }

  let message = "";
  if (saved && savingsCents === 0) {
    message = `${saved.percentOff}% off will be applied at checkout.`;
  } else if (saved && useCode) {
    message = `Saves more than your ${current}: ${saved.percentOff}% off full prices at checkout instead.`;
  } else if (saved) {
    message = `Your ${current} ${current.includes(" and ") ? "save" : "saves"} more, so we're keeping this code for your next order.`;
  }

  return (
    <div className={`space-y-4 empty:hidden ${className}`}>
      {link && !useCode && (
        <div className={boxClass}>
          <div className="flex items-start justify-between gap-3">
            <p className={titleClass}>
              {link.percent}% off with {link.name}&apos;s link
            </p>
            <button
              type="button"
              onClick={removeLink}
              aria-label={`Remove the discount from ${link.name}'s link`}
              className="-my-3 min-h-11 shrink-0 font-body text-sm text-muted underline underline-offset-4 hover:text-white"
            >
              Remove
            </button>
          </div>
          <p className="mt-1 font-body text-sm text-muted">
            {quote ? "Already in the total below: " : "Comes off at checkout: "}
            <span className="text-white">{formatCents(linkSavings)}</span>. It can&apos;t be combined with a discount code. To use a
            code on the payment page, remove it first.
          </p>
          {failed && (
            <p role="alert" className="mt-1 font-body text-sm text-redline">
              That didn&apos;t work. Please try again.
            </p>
          )}
        </div>
      )}
      {!quote && !saved && creatorCodes && <CreatorCodeEntry />}
      {!quote && saved && (
        <div className={boxClass}>
          <p className={titleClass}>
            Code <span className="font-mono text-ignition">{saved.code}</span>
          </p>
          <p className="mt-1 font-body text-sm text-muted">{message}</p>
        </div>
      )}
    </div>
  );
}
