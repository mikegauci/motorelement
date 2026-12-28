"use client";

import Link from "next/link";
import { CartPreview } from "@/components/shared/CartPreview";
import { useCart } from "@/hooks/useCart";
import { Button } from "@/components/ui/Button";
import { Minus, Plus, Trash2 } from "lucide-react";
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
import { BrandTeeEditor, UpsellOffers } from "@/components/shop/upsell/UpsellOffers";
import { EditTrigger, useCartEditActions } from "@/components/shared/cartEdit";
import { SavedCodeNote } from "@/components/shop/SavedCodeNote";
import { CartGiftCards, GiftCardTotals } from "@/components/shop/giftCards/CartGiftCards";
import { ListingFeeRows } from "@/components/shop/corner/ListingFeeRows";
import { cartListingFeeCents } from "@/lib/customersCorner/fees";
import { useCartGiftCards } from "@/hooks/useCartGiftCards";
import { bundleLabel, brandTeeLabel, cartLineKey, isBundleApplied } from "@/lib/shop/upsells";
import { useCartOffers } from "@/components/providers/OfferSettingsProvider";
import { effectivePercent } from "@/lib/offers/settings";
import { cartItemOppositeSide, oppositeSideLabel } from "@/lib/shop/oppositeSide";
import { STANDARD_SHIPPING_CENTS } from "@/lib/shop/shipping";

function formatPrice(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

export default function CartPage() {
  const { items, updateQuantity, removeItem, unitPrice, clear, totalItems, totalPrice } =
    useCart();
  const offers = useCartOffers();
  const giftCards = useCartGiftCards("standard");

  const { actionFor, editingBrand, closeBrandEditor } = useCartEditActions(true);
  const downloadFee = downloadArtworkFeeCents(items);
  const downloadLines = items.filter((item) => item.downloadArtwork).length;
  const sourceFilesFee = designerSourceFilesFeeCents(items);
  const sourceFilesUnits = designerSourceFilesUnits(items);
  const illustrationFee = designerIllustrationFeeCents(items);
  const illustrationUnits = designerIllustrationUnits(items);
  const priorityFee = designerPriorityFeeCents(items);
  const priorityUnits = designerPriorityUnits(items);
  const itemsSubtotal =
    totalPrice - downloadFee - illustrationFee - sourceFilesFee - priorityFee - cartListingFeeCents(items);

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-24 text-center">
        <h1 className="font-heading text-display text-white">YOUR CART</h1>
        <p className="mt-8 text-muted">Your cart is empty.</p>
        <Link href="/products" className="mt-6 inline-block">
          <Button variant="outline">Continue Shopping</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-24">
      <div className="flex items-center justify-between">
        <h1 className="font-heading text-display text-white">YOUR CART</h1>
        <button
          onClick={clear}
          className="font-sub text-xs font-bold uppercase tracking-widest text-muted transition-colors hover:text-redline"
        >
          Clear All
        </button>
      </div>

      <div className="mt-12 grid gap-12 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          {items.map((item) => (
            <div key={cartLineKey(item)}>
            <div
              className="flex flex-col gap-4 border border-border bg-obsidian p-4 sm:flex-row sm:items-center sm:gap-6 sm:p-6"
            >
              <div className="flex items-start gap-4 sm:contents">
                <div className="relative h-16 w-16 shrink-0 overflow-hidden bg-carbon sm:h-20 sm:w-20">
                  {item.thumbnailUrl ? (
                    <CartPreview src={item.thumbnailUrl} title={item.name} item={item} edit={actionFor(item)} />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center font-sub text-xs font-bold uppercase tracking-widest text-muted">
                      {item.type}
                    </span>
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <h3 className="font-heading text-base text-white truncate sm:text-xl">
                    <EditTrigger action={actionFor(item)} className="truncate transition-colors hover:text-ignition">
                      {item.name}
                    </EditTrigger>
                  </h3>
                  <p className="mt-1 font-sub text-[10px] font-bold uppercase tracking-widest text-muted sm:text-xs">
                    {item.color && `${item.color} · `}Size: {item.size}
                    {item.illustrationMode === "designer"
                      ? item.designerPriority
                        ? " · Designer Priority"
                        : " · Designer"
                      : ""}
                    {item.includeSourceFiles ? " · Source files" : ""}
                    {item.downloadArtwork ? " · Download" : ""}
                    {item.lineKind === "brand" && ` · ${brandTeeLabel(item)}${effectivePercent(offers.brandTee) ? ` · ${offers.brandTee.percent}% off` : ""}`}
                  </p>
                  {cartItemOppositeSide(item) && (
                    <p className="mt-1 font-sub text-[10px] font-bold uppercase tracking-widest text-ignition sm:text-xs">
                      {oppositeSideLabel(cartItemOppositeSide(item)!)}
                    </p>
                  )}
                  {isBundleApplied(item, items, offers) && (
                    <p className="mt-1 font-sub text-[10px] font-bold uppercase tracking-widest text-ignition sm:text-xs">
                      {bundleLabel(offers.bundle.percent)}
                    </p>
                  )}
                </div>

                <button
                  onClick={() => removeItem(cartLineKey(item))}
                  className="shrink-0 text-muted transition-colors hover:text-redline sm:hidden"
                  aria-label="Remove item"
                >
                  <Trash2 size={16} />
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-border pt-4 sm:contents sm:border-0 sm:pt-0">
                <div className="flex items-center gap-2 sm:gap-3">
                  <button
                    onClick={() =>
                      updateQuantity(cartLineKey(item), item.quantity - 1)
                    }
                    className="flex h-8 w-8 items-center justify-center border border-border text-muted transition-colors hover:text-white"
                  >
                    <Minus size={14} />
                  </button>
                  <span className="w-8 text-center font-mono text-sm text-white">
                    {item.quantity}
                  </span>
                  <button
                    onClick={() =>
                      updateQuantity(cartLineKey(item), item.quantity + 1)
                    }
                    className="flex h-8 w-8 items-center justify-center border border-border text-muted transition-colors hover:text-white"
                  >
                    <Plus size={14} />
                  </button>
                </div>

                <p className="font-mono text-sm text-emerald-400 sm:w-20 sm:text-right">
                  {formatPrice(unitPrice(item) * item.quantity)}
                </p>
              </div>

              <button
                onClick={() => removeItem(cartLineKey(item))}
                className="hidden shrink-0 text-muted transition-colors hover:text-redline sm:block"
                aria-label="Remove item"
              >
                <Trash2 size={16} />
              </button>
            </div>
            {item.lineKind === "brand" && editingBrand === cartLineKey(item) && (
              <div className="border border-t-0 border-border bg-obsidian p-4 sm:p-6">
                <BrandTeeEditor item={item} onDone={closeBrandEditor} />
              </div>
            )}
            </div>
          ))}
          <UpsellOffers layout="page" />
        </div>

        <div className="border border-border bg-obsidian p-6 sm:p-8 h-fit">
          <h2 className="font-heading text-2xl text-white">ORDER SUMMARY</h2>

          <div className="mt-6 space-y-3">
            <div className="flex justify-between font-body text-sm">
              <span className="text-muted">
                Items ({totalItems})
              </span>
              <span className="text-emerald-400">
                {formatPrice(itemsSubtotal)}
              </span>
            </div>
            {downloadFee > 0 && (
              <div className="flex justify-between font-body text-sm">
                <span className="text-muted">
                  {DOWNLOAD_ARTWORK_LABEL}
                  {downloadLines > 1 ? ` × ${downloadLines}` : ""}
                </span>
                <span className="text-emerald-400">
                  {formatPrice(downloadLines * DOWNLOAD_ARTWORK_PRICE_CENTS)}
                </span>
              </div>
            )}
            {sourceFilesFee > 0 && (
              <div className="flex justify-between font-body text-sm">
                <span className="text-muted">
                  {DESIGNER_SOURCE_FILES_LABEL}
                  {sourceFilesUnits > 1 ? ` × ${sourceFilesUnits}` : ""}
                </span>
                <span className="text-emerald-400">
                  {formatPrice(sourceFilesFee)}
                </span>
              </div>
            )}
            {illustrationFee > 0 && (
              <div className="flex justify-between font-body text-sm">
                <span className="text-muted">
                  {DESIGNER_ILLUSTRATION_LABEL}
                  {illustrationUnits > 1 ? ` × ${illustrationUnits}` : ""}
                </span>
                <span className="text-emerald-400">
                  {formatPrice(illustrationFee)}
                </span>
              </div>
            )}
            {priorityFee > 0 && (
              <div className="flex justify-between font-body text-sm">
                <span className="text-muted">
                  {DESIGNER_PRIORITY_LABEL}
                  {priorityUnits > 1 ? ` × ${priorityUnits}` : ""}
                </span>
                <span className="text-emerald-400">
                  {formatPrice(priorityFee)}
                </span>
              </div>
            )}
            <ListingFeeRows />
            <div className="flex justify-between font-body text-sm">
              <span className="text-muted">Shipping</span>
              <span className="text-emerald-400">
                From {formatPrice(STANDARD_SHIPPING_CENTS)}
              </span>
            </div>
          </div>

          {!giftCards.quote && <SavedCodeNote className="mt-6" />}
          <CartGiftCards giftCards={giftCards} className="mt-6 border-t border-border pt-6" />

          <div className="mt-6 border-t border-border pt-6">
            {giftCards.quote ? (
              <GiftCardTotals giftCards={giftCards} />
            ) : (
              <div className="flex justify-between font-heading text-xl">
                <span className="text-white">TOTAL</span>
                <span className="text-emerald-400">{formatPrice(totalPrice)}</span>
              </div>
            )}
          </div>

          <Link href="/checkout" className="mt-8 block">
            <Button variant="primary" size="lg" className="w-full">
              Proceed to Checkout
            </Button>
          </Link>

          <Link
            href="/products"
            className="mt-4 block text-center font-sub text-xs font-bold uppercase tracking-widest text-muted transition-colors hover:text-white"
          >
            Continue Shopping
          </Link>
        </div>
      </div>
    </div>
  );
}
