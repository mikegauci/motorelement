"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { bundleLabel, brandTeeLabel, cartLineKey, isBundleApplied } from "@/lib/shop/upsells";
import { useCartOffers } from "@/components/providers/OfferSettingsProvider";
import { effectivePercent } from "@/lib/offers/settings";
import { cartItemOppositeSide, oppositeSideLabel } from "@/lib/shop/oppositeSide";
import { wallArtBlockedCountries } from "@/lib/shop/wallArt";
import { SHIPPING_COUNTRIES } from "@/lib/shop/siteInfo";
import { useCart, type CartItem } from "@/hooks/useCart";
import { Button } from "@/components/ui/Button";
import { dollars, trackEvent } from "@/lib/analytics/ga";
import { carSource } from "@/lib/analytics/carSource";
import { sharedSource } from "@/lib/analytics/sharedSource";
import { clearCheckoutLinks, ownLinksForCheckout } from "@/lib/sharedDesigns/ownLinks";
import { analyticsId } from "@/lib/observability/client";
import { SavedCodeNote } from "@/components/shop/SavedCodeNote";
import { CartGiftCards, GiftCardTotals } from "@/components/shop/giftCards/CartGiftCards";
import { useCartGiftCards } from "@/hooks/useCartGiftCards";
import { toCheckoutItem } from "@/lib/checkout/cartItem";
import { ListingFeeRows } from "@/components/shop/corner/ListingFeeRows";
import {
  DOWNLOAD_ARTWORK_LABEL,
  DOWNLOAD_ARTWORK_PRICE_CENTS,
  downloadArtworkFeeCents,
} from "@/lib/shop/downloadArtwork";
import {
  DESIGNER_SOURCE_FILES_LABEL,
  DESIGNER_ILLUSTRATION_LABEL,
  DESIGNER_PRIORITY_LABEL,
  designerSourceFilesFeeCents,
  designerIllustrationFeeCents,
  designerIllustrationUnits,
  designerPriorityFeeCents,
  designerSourceFilesUnits,
  designerPriorityUnits,
} from "@/lib/shop/designerAddons";
import {
  EXPRESS_DESIGNER_NOTE,
  EXPRESS_SHIPPING_COUNTRY,
  EXPRESS_SHIPPING_ESTIMATE,
  STANDARD_SHIPPING_ESTIMATE,
  isExpressEligible,
  shippingCents,
  shippingLabel,
  toShippingCountry,
  type ShippingCountry,
  type ShippingMethod,
} from "@/lib/shop/shipping";

const SHIPPING_CHOICES: Array<{ method: ShippingMethod; detail: string }> = [
  { method: "standard", detail: STANDARD_SHIPPING_ESTIMATE },
  { method: "express", detail: `${EXPRESS_SHIPPING_ESTIMATE} · US addresses only` },
];

function formatPrice(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

function isDesignerItem(item: CartItem) {
  return item.illustrationMode === "designer";
}

export function CheckoutForm({ detectedCountry }: { detectedCountry: ShippingCountry }) {
  const { items, hydrated, totalPrice, totalItems, unitPrice } = useCart();
  const offers = useCartOffers();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [shippingChoice, setShippingChoice] = useState<ShippingMethod>("standard");
  const [countryChoice, setCountryChoice] = useState<ShippingCountry>(detectedCountry);
  const trackedCheckout = useRef(false);

  useEffect(() => {
    if (!hydrated || items.length === 0 || trackedCheckout.current) return;
    trackedCheckout.current = true;
    trackEvent("begin_checkout", {
      currency: "USD",
      value: dollars(totalPrice),
      items: items.map((item) => ({
        item_id: item.productId,
        item_name: item.name,
        item_variant: [item.color, item.size].filter(Boolean).join(" / "),
        price: dollars(item.price),
        quantity: item.quantity,
      })),
    });
  }, [hydrated, items, totalPrice]);

  const downloadFee = downloadArtworkFeeCents(items);
  const downloadLines = items.filter((item) => item.downloadArtwork).length;
  const sourceFilesFee = designerSourceFilesFeeCents(items);
  const sourceFilesUnits = designerSourceFilesUnits(items);
  const illustrationFee = designerIllustrationFeeCents(items);
  const illustrationUnits = designerIllustrationUnits(items);
  const priorityFee = designerPriorityFeeCents(items);
  const priorityUnits = designerPriorityUnits(items);
  const hasDesigner = items.some(isDesignerItem);
  const blockedCountries = wallArtBlockedCountries(items.map((item) => item.type));
  const availableCountries = SHIPPING_COUNTRIES.filter(({ code }) => !blockedCountries.includes(code));
  const shippingCountry = blockedCountries.includes(countryChoice) ? "US" : countryChoice;
  const expressEligible =
    shippingCountry === EXPRESS_SHIPPING_COUNTRY &&
    isExpressEligible(items.map((item) => item.type));
  const shippingMethod: ShippingMethod = expressEligible ? shippingChoice : "standard";
  const shippingFee = shippingCents(shippingMethod, shippingCountry);
  const giftCards = useCartGiftCards(shippingMethod, shippingCountry);
  const blockedCountryNames = blockedCountries
    .map((code) => SHIPPING_COUNTRIES.find((country) => country.code === code)?.name ?? code);

  useEffect(() => {
    if (hydrated && items.length === 0 && !loading) {
      router.replace("/cart");
    }
  }, [hydrated, items.length, loading, router]);

  async function handleCheckout() {
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: items.map(toCheckoutItem),
          marketingOptIn,
          shippingMethod,
          shippingCountry,
          analyticsId: analyticsId(),
          car: carSource(),
          ...(sharedSource() && { sharedDesign: sharedSource() }),
          ...ownLinksForCheckout(),
          ...(giftCards.quote && { giftCardTotal: giftCards.quote.due }),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        setError(data.error || "Checkout failed. Please try again.");
        if (data.code === "GIFT_CARD_CHANGED") void giftCards.send();
        setLoading(false);
        return;
      }
      clearCheckoutLinks();
      window.location.assign(data.url);
    } catch {
      setError("Network error. Please try again.");
      setLoading(false);
    }
  }

  if (items.length === 0) return null;

  return (
    <div className="mx-auto max-w-2xl px-6 py-24">
      <h1 className="font-heading text-display text-white">CHECKOUT</h1>

      <div className="mt-12 border border-border bg-obsidian p-8">
        <>
            <h2 className="font-heading text-2xl text-white">ORDER REVIEW</h2>

            {blockedCountryNames.length > 0 && (
              <p className="mt-2 rounded bg-white/5 px-3 py-2 font-body text-xs text-muted">
                Canvas prints can&apos;t ship to {blockedCountryNames.join(", ")}.
              </p>
            )}

            {hasDesigner && (
              <p className="mt-2 rounded bg-white/5 px-3 py-2 font-body text-xs text-muted">
                Designer items are illustrated after payment. We&apos;ll be in
                touch with your artwork before anything is printed.
              </p>
            )}

            <div className="mt-6 divide-y divide-border">
              {items.map((item) => (
                <div
                  key={cartLineKey(item)}
                  className="flex items-center justify-between py-4"
                >
                  <div>
                    <p className="font-body text-sm text-white">{item.name}</p>
                    <p className="font-sub text-xs font-bold uppercase tracking-widest text-muted">
                      {item.type}
                      {item.color && ` · ${item.color}`}
                      {" · "}Size {item.size} &middot; Qty{" "}
                      {item.quantity}
                      {item.illustrationMode === "designer"
                        ? item.designerPriority
                          ? " · Designer Priority (<24h)"
                          : " · Designer (1 to 3 days)"
                        : ""}
                      {item.includeSourceFiles ? " · Source files" : ""}
                      {item.downloadArtwork ? " · Download" : ""}
                      {item.lineKind === "brand" && ` · ${brandTeeLabel(item)}${effectivePercent(offers.brandTee) ? ` · ${offers.brandTee.percent}% off` : ""}`}
                      {cartItemOppositeSide(item)
                        ? ` · ${oppositeSideLabel(cartItemOppositeSide(item)!)}`
                        : ""}
                      {isBundleApplied(item, items, offers) ? ` · ${bundleLabel(offers.bundle.percent)}` : ""}
                    </p>
                  </div>
                  <p className="font-mono text-sm text-white">
                    {formatPrice(unitPrice(item) * item.quantity)}
                  </p>
                </div>
              ))}
              {downloadFee > 0 && (
                <div className="flex items-center justify-between py-4">
                  <div>
                    <p className="font-body text-sm text-white">
                      {DOWNLOAD_ARTWORK_LABEL}
                    </p>
                    <p className="font-sub text-xs font-bold uppercase tracking-widest text-muted">
                      High-res digital copy
                      {downloadLines > 1 ? ` · × ${downloadLines}` : ""}
                    </p>
                  </div>
                  <p className="font-mono text-sm text-white">
                    {formatPrice(downloadLines * DOWNLOAD_ARTWORK_PRICE_CENTS)}
                  </p>
                </div>
              )}
              {sourceFilesFee > 0 && (
                <div className="flex items-center justify-between py-4">
                  <div>
                    <p className="font-body text-sm text-white">
                      {DESIGNER_SOURCE_FILES_LABEL}
                    </p>
                    <p className="font-sub text-xs font-bold uppercase tracking-widest text-muted">
                      Editable designer source files
                      {sourceFilesUnits > 1 ? ` · × ${sourceFilesUnits}` : ""}
                    </p>
                  </div>
                  <p className="font-mono text-sm text-white">
                    {formatPrice(sourceFilesFee)}
                  </p>
                </div>
              )}
              {illustrationFee > 0 && (
                <div className="flex items-center justify-between py-4">
                  <div>
                    <p className="font-body text-sm text-white">
                      {DESIGNER_ILLUSTRATION_LABEL}
                    </p>
                    <p className="font-sub text-xs font-bold uppercase tracking-widest text-muted">
                      Hand-finished by our designer
                      {illustrationUnits > 1 ? ` · × ${illustrationUnits}` : ""}
                    </p>
                  </div>
                  <p className="font-mono text-sm text-white">
                    {formatPrice(illustrationFee)}
                  </p>
                </div>
              )}
              {priorityFee > 0 && (
                <div className="flex items-center justify-between py-4">
                  <div>
                    <p className="font-body text-sm text-white">
                      {DESIGNER_PRIORITY_LABEL}
                    </p>
                    <p className="font-sub text-xs font-bold uppercase tracking-widest text-muted">
                      Under 24 hours
                      {priorityUnits > 1 ? ` · × ${priorityUnits}` : ""}
                    </p>
                  </div>
                  <p className="font-mono text-sm text-white">
                    {formatPrice(priorityFee)}
                  </p>
                </div>
              )}
              <ListingFeeRows className="py-4 font-body text-sm" />
            </div>

            <fieldset className="mt-6 border-t border-border pt-6">
              <legend className="sr-only">Shipping</legend>
              <h3 className="font-heading text-xl text-white">SHIPPING</h3>
              <label className="mt-4 block">
                <span className="font-body text-sm text-white">Ship to</span>
                <select
                  value={shippingCountry}
                  onChange={(event) => {
                    const country = toShippingCountry(event.target.value);
                    if (country) setCountryChoice(country);
                  }}
                  className="mt-2 w-full border border-border bg-obsidian px-4 py-3 font-body text-sm text-white focus:border-ignition focus:outline-none"
                >
                  {availableCountries.map(({ code, name }) => (
                    <option key={code} value={code}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="mt-4 space-y-3">
                {SHIPPING_CHOICES.filter(
                  (choice) => choice.method === "standard" || expressEligible
                ).map((choice) => (
                  <label
                    key={choice.method}
                    className={`flex cursor-pointer items-start justify-between gap-4 border px-4 py-3 ${
                      shippingMethod === choice.method ? "border-ignition" : "border-border"
                    }`}
                  >
                    <span className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="shipping"
                        value={choice.method}
                        checked={shippingMethod === choice.method}
                        onChange={() => setShippingChoice(choice.method)}
                        className="mt-1 h-4 w-4 shrink-0 accent-ignition"
                      />
                      <span>
                        <span className="block font-body text-sm text-white">
                          {shippingLabel(choice.method)}
                        </span>
                        <span className="block font-body text-xs text-muted">
                          {choice.detail}
                        </span>
                      </span>
                    </span>
                    <span className="font-mono text-sm text-white">
                      {formatPrice(shippingCents(choice.method, shippingCountry))}
                    </span>
                  </label>
                ))}
              </div>
              {expressEligible ? (
                shippingMethod === "express" && hasDesigner ? (
                  <p className="mt-3 font-body text-xs text-muted">{EXPRESS_DESIGNER_NOTE}</p>
                ) : null
              ) : shippingCountry === EXPRESS_SHIPPING_COUNTRY && (
                <p className="mt-3 font-body text-xs text-muted">
                  Express shipping (under 1 week) is available for US orders when every item is a t-shirt.
                </p>
              )}
            </fieldset>

            <SavedCodeNote giftCards={giftCards} className="mt-6" />
            <CartGiftCards giftCards={giftCards} className="mt-6 border-t border-border pt-6" />

            <div className="mt-6 border-t border-border pt-6">
              {giftCards.quote ? (
                <GiftCardTotals giftCards={giftCards} />
              ) : (
                <div className="flex justify-between font-heading text-xl">
                  <span className="text-white">
                    TOTAL ({totalItems} {totalItems === 1 ? "item" : "items"})
                  </span>
                  <span className="text-white">{formatPrice(totalPrice + shippingFee)}</span>
                </div>
              )}
            </div>

            <label className="mt-6 flex cursor-pointer items-start gap-3 font-body text-sm text-muted">
              <input
                type="checkbox"
                checked={marketingOptIn}
                onChange={(event) => setMarketingOptIn(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-ignition"
              />
              <span>
                Email me about new designs and offers. Unsubscribe anytime. See
                our{" "}
                <Link href="/privacy" className="underline hover:text-white">
                  privacy policy
                </Link>
                .
              </span>
            </label>

            {error && (
              <p className="mt-4 font-body text-sm text-redline">{error}</p>
            )}

            <Button
              variant="primary"
              size="lg"
              className="mt-8 w-full"
              onClick={handleCheckout}
              disabled={loading || (giftCards.active && giftCards.loading)}
            >
              {loading ? "REDIRECTING..." : giftCards.quote?.due === 0 ? "PLACE ORDER" : "PAY SECURELY"}
            </Button>

            <p className="mt-4 text-center font-body text-xs text-muted">
              {giftCards.quote
                ? giftCards.quote.due === 0
                  ? "You'll enter your shipping address on Stripe. There is nothing left to pay."
                  : "You'll enter shipping and payment details on Stripe. Your gift card is applied to the total there."
                : "You'll enter shipping and payment details on Stripe. Prices and promo codes are confirmed there."}
            </p>
          </>
      </div>
    </div>
  );
}
