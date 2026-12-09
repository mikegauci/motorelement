"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BUNDLE_LABEL, cartItemKey, isBundleApplied } from "@/lib/shop/upsells";
import { useCart, type CartItem } from "@/hooks/useCart";
import { Button } from "@/components/ui/Button";
import {
  DOWNLOAD_ARTWORK_LABEL,
  DOWNLOAD_ARTWORK_PRICE_CENTS,
  downloadArtworkFeeCents,
} from "@/lib/shop/downloadArtwork";
import {
  DESIGNER_SOURCE_FILES_LABEL,
  DESIGNER_PRIORITY_LABEL,
  designerSourceFilesFeeCents,
  designerPriorityFeeCents,
  designerSourceFilesUnits,
  designerPriorityUnits,
} from "@/lib/shop/designerAddons";

function formatPrice(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

function artworkBySide(item: CartItem) {
  const artwork: { front?: string; back?: string } = {};
  if (item.artworkUrl) artwork[item.artworkSide ?? "front"] = item.artworkUrl;
  if (item.textArtworkUrl && item.textArtworkSide) {
    artwork[item.textArtworkSide] ??= item.textArtworkUrl;
  }
  return artwork;
}

function toCheckoutItem(item: CartItem) {
  const isDesigner = item.illustrationMode === "designer";
  return {
    productId: item.productId,
    ...(item.lineKind ? { kind: item.lineKind } : {}),
    ...(item.bundleSourceRef ? { bundleSourceRef: item.bundleSourceRef } : {}),
    size: item.size,
    color: item.color,
    quantity: item.quantity,
    illustrationMode: isDesigner ? "designer" : "ai",
    thumbnailUrl: item.thumbnailUrl,
    customersCornerOptIn: !!item.customersCornerOptIn,
    generatedCarImageId: item.generatedCarImageId,
    ...(item.customersCornerOptIn
      ? { corner: { photoRef: item.cornerPhotoRef, mockupUrl: item.cornerMockupUrl } }
      : {}),
    addons: {
      downloadArtwork: !!item.downloadArtwork,
      includeSourceFiles: !!item.includeSourceFiles,
      designerPriority: !!item.designerPriority,
    },
    ...(isDesigner
      ? {
          designer: {
            artworkSide: item.artworkSide,
            customerPhotoUrl: item.customerPhotoUrl,
            customerNotes: item.customerNotes,
            aiArtworkUrl: item.aiArtworkUrl,
            backgroundUrl: item.backgroundUrl,
            requestedText: item.requestedText,
            textPlacement: item.textPlacement,
            textCorner: item.textCorner,
            cornerImageUrl: item.cornerImageUrl,
            cornerImageLabel: item.cornerImageLabel,
          },
        }
      : {
          artwork: artworkBySide(item),
          downloads: item.downloadArtwork
            ? {
                full: item.downloadFullUrl,
                carOnly: item.downloadCarOnlyUrl,
              }
            : undefined,
        }),
  };
}

function isDesignerItem(item: CartItem) {
  return item.illustrationMode === "designer";
}

export default function CheckoutPage() {
  const { items, totalPrice, totalItems, unitPrice } = useCart();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [marketingOptIn, setMarketingOptIn] = useState(false);

  const downloadFee = downloadArtworkFeeCents(items);
  const downloadLines = items.filter((item) => item.downloadArtwork).length;
  const sourceFilesFee = designerSourceFilesFeeCents(items);
  const sourceFilesUnits = designerSourceFilesUnits(items);
  const priorityFee = designerPriorityFeeCents(items);
  const priorityUnits = designerPriorityUnits(items);
  const hasDesigner = items.some(isDesignerItem);

  useEffect(() => {
    if (items.length === 0 && !loading) {
      router.replace("/cart");
    }
  }, [items.length, loading, router]);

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
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        setError(data.error || "Checkout failed. Please try again.");
        setLoading(false);
        return;
      }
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

            {hasDesigner && (
              <p className="mt-2 rounded bg-white/5 px-3 py-2 font-body text-xs text-muted">
                Designer items are illustrated after payment. We&apos;ll be in
                touch with your artwork before anything is printed.
              </p>
            )}

            <div className="mt-6 divide-y divide-border">
              {items.map((item) => (
                <div
                  key={cartItemKey(item)}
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
                          : " · Designer (1–3 days)"
                        : ""}
                      {item.includeSourceFiles ? " · Source files" : ""}
                      {item.downloadArtwork ? " · Download" : ""}
                      {isBundleApplied(item, items) ? ` · ${BUNDLE_LABEL}` : ""}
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
            </div>

            <div className="mt-6 border-t border-border pt-6">
              <div className="flex justify-between font-heading text-xl">
                <span className="text-white">
                  TOTAL ({totalItems} {totalItems === 1 ? "item" : "items"})
                </span>
                <span className="text-white">{formatPrice(totalPrice)}</span>
              </div>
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
              disabled={loading}
            >
              {loading ? "REDIRECTING..." : "PAY SECURELY"}
            </Button>

            <p className="mt-4 text-center font-body text-xs text-muted">
              You&apos;ll enter shipping and payment details on Stripe. Prices
              and promo codes are confirmed there.
            </p>
          </>
      </div>
    </div>
  );
}
