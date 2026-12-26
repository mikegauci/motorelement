"use client";

import { useEffect, useState } from "react";
import { trackEvent } from "@/lib/analytics/ga";
import { offerPrice, offerShipping, type OfferTerms, type Stage } from "@/lib/offers/rules";
import { fillCopy } from "@/lib/offers/settings";
import { formatCents } from "@/lib/shop/upsells";
import type { UpsellProduct, UpsellVariant } from "@/types/upsell";
import { bundleColor, unique } from "./upsell/previewCache";
import { renderMockup } from "./upsell/upsellArtwork";
import { useObjectUrl } from "./upsell/useObjectUrl";
import { isWallArt } from "@/lib/shop/wallArt";

type Props = {
  products: UpsellProduct[];
  stage: Stage;
  terms: OfferTerms;
  copy: { heading: string; description: string; buttonText: string };
  source: string;
  token?: string;
  expires: number;
  size: string;
  color: string;
  country?: string;
  card?: { last4: string; destination: string };
};

function Product({
  product,
  offer,
  busy,
  onBuy,
}: {
  product: UpsellProduct;
  offer: Props;
  busy: boolean;
  onBuy: (variant: UpsellVariant, total: number, quick: boolean) => void;
}) {
  const { type, variants, name } = product;
  const colors = unique(variants.map((v) => v.color));
  const [color, setColor] = useState(() => bundleColor(type, colors, offer.color));
  const sizes = variants.filter((v) => v.color === color);
  const [size, setSize] = useState(offer.size);
  const variant = sizes.find((v) => v.size === size) ?? sizes[0];
  const price = offerPrice(variant.price, offer.terms);
  const total = price + offerShipping(offer.terms, offer.country);
  const preview = useObjectUrl(
    () =>
      renderMockup(type, color, variant.size, offer.source, {
        xPct: 0.5,
        yPct: 0.5,
        scale: isWallArt(type) ? 0.78 : 1,
      }),
    ["offer", type, color, variant.size, offer.source].join("|"),
  );
  const selectStyle = "min-h-11 min-w-0 flex-1 border border-border bg-obsidian px-2 text-sm text-white";
  return (
    <article className="flex min-w-0 flex-col border border-border bg-obsidian">
      <div className="grid aspect-square place-items-center overflow-hidden bg-white text-center text-sm text-black">
        {preview.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={preview.url}
            alt={name + " with your artwork"}
            className="h-full w-full object-contain transition-transform hover:scale-[1.025]"
          />
        ) : (
          <span role="status">{preview.failed ? "Preview unavailable" : "Preparing your preview…"}</span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <h3 className="font-sub text-lg font-bold text-white">{name}</h3>
        <div className="flex items-center gap-2 font-mono">
          <s className="text-sm text-muted">{formatCents(variant.price)}</s>
          <strong className="text-white">{formatCents(price)}</strong>
        </div>
        <div className="mt-auto flex flex-wrap items-center gap-2 text-sm text-muted">
          {colors.length > 1 ? (
            <select
              disabled={busy}
              className={selectStyle}
              aria-label={name + " color"}
              value={color}
              onChange={(e) => setColor(e.target.value)}
            >
              {colors.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          ) : (
            color
          )}
          {sizes.length > 1 ? (
            <select
              disabled={busy}
              className={selectStyle}
              aria-label={name + " size"}
              value={variant.size}
              onChange={(e) => setSize(e.target.value)}
            >
              {sizes.map((v) => (
                <option key={v.size}>{v.size}</option>
              ))}
            </select>
          ) : (
            variant.size
          )}
        </div>
        <button
          disabled={busy || !preview.url}
          onClick={() => onBuy(variant, total, !!offer.card)}
          className="min-h-12 bg-ignition px-3 py-3 font-sub text-sm font-bold text-white transition hover:brightness-110 active:scale-[.98] disabled:opacity-50"
        >
          {offer.card
            ? "Pay " + formatCents(total) + " · •••• " + offer.card.last4
            : offer.copy.buttonText + " · " + formatCents(total)}
        </button>
        {offer.card && (
          <button
            className="min-h-11 text-sm text-muted underline hover:text-white"
            disabled={busy || !preview.url}
            onClick={() => onBuy(variant, total, false)}
          >
            Use another card or address
          </button>
        )}
      </div>
    </article>
  );
}

export function OfferPanel(props: Props) {
  const { stage, products, token, card, expires, terms, copy, country } = props;
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [hidden, setHidden] = useState(false);
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (token) trackEvent("offer_view", { stage });
    const timer = setTimeout(() => setExpired(true), Math.max(0, expires - Date.now()));
    return () => clearTimeout(timer);
  }, [token, stage, expires]);

  async function buy(product: UpsellProduct, variant: UpsellVariant, total: number, quick: boolean) {
    if (!token) {
      setNotice(
        "Preview only. " +
          product.name +
          " · " +
          variant.size +
          " · " +
          formatCents(total) +
          (quick ? " would be charged to your saved card." : " would open in Stripe Checkout."),
      );
      return;
    }
    setBusy(true);
    setNotice("Preparing payment…");
    trackEvent("offer_selected", { stage, product: product.type, quick });
    try {
      const response = await fetch("/api/offers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          productId: product.id,
          color: variant.color,
          size: variant.size,
          total,
          last4: quick ? card?.last4 : undefined,
        }),
      });
      const result = await response.json();
      if (response.ok && result.url) {
        window.location.assign(result.url);
        return;
      }
      setNotice(result.error || "Unable to start checkout. Check your email before retrying.");
    } catch {
      setNotice("We could not confirm payment. Check your email before retrying.");
    }
    setBusy(false);
  }
  if (hidden) return null;
  if (expired) return <p className="py-6 text-center">This offer has ended.</p>;
  return (
    <section className="mt-10 border-t border-border pt-8 text-center">
      <h2 className="font-heading text-3xl text-white">
        {copy.heading}
      </h2>
      <p className="mt-2 text-sm text-white">{fillCopy(copy.description, terms)}</p>
      <p className="mt-2 text-sm text-muted">
        {terms.freeShipping
          ? "Free standard shipping."
          : "Each total includes " + formatCents(offerShipping(terms, country)) + " standard shipping."}{" "}
        Items may ship separately.
      </p>
      {card && (
        <p className="mt-2 text-sm text-white">
          Pay charges your saved card immediately and ships to {card.destination}.
        </p>
      )}
      <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(min(100%,245px),1fr))] gap-4 text-left">
        {products.map((product) => (
          <Product
            key={product.id}
            product={product}
            offer={props}
            busy={busy}
            onBuy={(v, total, quick) => buy(product, v, total, quick)}
          />
        ))}
      </div>
      <p role="status" className="mt-4 text-sm text-white">
        {notice}
      </p>
      <p className="mt-3 text-xs text-muted">Offer ends {new Date(expires).toUTCString()}</p>
      {stage === "confirmation" && (
        <button
          disabled={busy}
          className="mt-2 min-h-11 text-sm text-muted underline hover:text-white"
          onClick={() => {
            setHidden(true);
            if (token) trackEvent("offer_dismissed", { stage });
          }}
        >
          No thanks
        </button>
      )}
    </section>
  );
}
