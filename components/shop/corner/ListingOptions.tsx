"use client";

import { useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { PRIMARY_BUILD_HREF } from "@/components/shop/homeCta";
import { useCart } from "@/hooks/useCart";
import type { CornerListing } from "@/lib/customersCorner/listings";
import { isApparel, isLandscapeSize, listingPath, PAGE_IMAGE_WIDTH, previewPath } from "@/lib/customersCorner/path";
import type { CornerProductOption } from "@/lib/customersCorner/products";
import type { PrintSide } from "@/lib/shop/oppositeSide";
import { formatCents } from "@/lib/shop/upsells";
import { VARIANT_COLOR_PARAM, VARIANT_SIZE_PARAM, variantParamKey } from "@/lib/shop/variantParams";

type Wanted = { color: string | null; size: string | null };

const optionClass = (active: boolean) =>
  `min-h-11 border px-4 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${
    active ? "border-ignition bg-ignition/10 text-white" : "border-border text-neutral-300 hover:border-white/40 hover:text-white"
  }`;

const matching = (options: string[], wanted: string | null) =>
  options.find((option) => variantParamKey(option) === variantParamKey(wanted));

function choose(product: CornerProductOption, listing: CornerListing, wanted: Wanted) {
  const names = product.colors.map(({ name }) => name);
  const color = matching(names, wanted.color) ?? matching(names, listing.color) ?? matching(names, "black") ?? names[0];
  const sizes = product.sizes.filter((size) => product.variants.some((variant) => variant.color === color && variant.size === size));
  const size =
    matching(sizes, wanted.size) ??
    (isApparel(product.type) ? matching(sizes, "L") : sizes.find((option) => isLandscapeSize(option) === listing.landscape)) ??
    sizes[0];
  return { color, size };
}

function isDark(hex: string) {
  const value = parseInt(hex.replace("#", ""), 16);
  return ((value >> 16) & 255) * 0.299 + ((value >> 8) & 255) * 0.587 + (value & 255) * 0.114 < 140;
}

export function ListingOptions({
  listing,
  name,
  products,
  initial,
  linkPercent,
}: {
  listing: CornerListing;
  name: string;
  products: CornerProductOption[];
  initial: Wanted & { product: string | null };
  linkPercent: number | null;
}) {
  const { addItem, openCart } = useCart();
  const first = products.find(({ type }) => type === initial.product) ?? products[0];
  const [type, setType] = useState(first?.type);
  const [picked, setPicked] = useState<Wanted>(() => (first ? choose(first, listing, initial) : { color: null, size: null }));
  const [side, setSide] = useState<PrintSide>(listing.main_side);
  const product = products.find((option) => option.type === type);

  const credit = (
    <p className="mt-3 text-neutral-300">
      Made from {listing.first_name}&apos;s own car
      {listing.instagram && (
        <>
          {" · "}
          <a
            href={`https://www.instagram.com/${listing.instagram}/`}
            target="_blank"
            rel="nofollow ugc noopener noreferrer"
            className="break-all text-white underline decoration-ignition underline-offset-4"
          >
            @{listing.instagram}
          </a>
        </>
      )}
    </p>
  );

  if (!product || !picked.color || !picked.size) {
    return (
      <div className="py-12">
        <h1 className="break-words font-heading text-[46px] uppercase leading-none text-white lg:text-7xl">{name}</h1>
        {credit}
        <p className="mt-8 text-neutral-300">This design is sold out right now.</p>
      </div>
    );
  }

  const apparel = isApparel(product.type);
  const variant = product.variants.find(({ color, size }) => color === picked.color && size === picked.size);
  const twoSided = apparel && listing.two_sided;
  const src = previewPath(listing.slug, { type: product.type, color: picked.color, side, size: picked.size }, PAGE_IMAGE_WIDTH);

  const addToCart = () => {
    if (!variant) return;
    const query = new URLSearchParams({ product: product.type, [VARIANT_COLOR_PARAM]: variant.color, [VARIANT_SIZE_PARAM]: variant.size });
    addItem({
      productId: product.id,
      name: `${name} ${product.label}`,
      type: product.type,
      size: variant.size,
      color: variant.color,
      price: variant.price,
      thumbnailUrl: previewPath(
        listing.slug,
        { type: product.type, color: variant.color, side: listing.main_side, size: variant.size },
        PAGE_IMAGE_WIDTH
      ),
      listing: { slug: listing.slug, path: `${listingPath(listing)}?${query}` },
    });
    openCart();
  };

  const changeProduct = (next: CornerProductOption) => {
    setType(next.type);
    setPicked(choose(next, listing, picked));
  };

  return (
    <div className="mt-5 grid gap-8 lg:grid-cols-[1.15fr_1fr] lg:gap-14">
      <div className="lg:sticky lg:top-28 lg:self-start">
        <div className="aspect-square overflow-hidden bg-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={`${picked.color} ${product.label.toLowerCase()}${twoSided ? `, ${side}` : ""}, with artwork of a ${name}`}
            width={PAGE_IMAGE_WIDTH}
            height={PAGE_IMAGE_WIDTH}
            fetchPriority="high"
            className="h-full w-full object-cover"
          />
        </div>
        {twoSided && (
          <div role="group" aria-label="Side shown" className="mt-3 flex gap-2">
            {(["front", "back"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={side === option}
                onClick={() => setSide(option)}
                className={`flex-1 ${optionClass(side === option)}`}
              >
                {option === "front" ? "Front" : "Back"}
              </button>
            ))}
          </div>
        )}
      </div>

      <div>
        <h1 className="text-balance break-words font-heading text-[42px] uppercase leading-none text-white lg:text-6xl">
          {name} {product.label}
        </h1>
        {credit}
        <p className="mt-6 text-3xl font-bold text-white" aria-live="polite">
          {variant ? formatCents(variant.price) : "Not available"}
        </p>
        <p className="mt-1 text-sm text-neutral-400">
          {twoSided ? "Printed on the front and back. " : ""}In US dollars, before shipping.
        </p>
        {linkPercent !== null && (
          <p className="mt-4 border border-dashed border-ignition/60 px-4 py-3 text-sm text-white">
            You used {listing.first_name}&apos;s link, so {linkPercent}% comes off at checkout.
          </p>
        )}

        {products.length > 1 && (
          <fieldset className="mt-8">
            <legend className="mb-3 text-sm text-neutral-400">Product</legend>
            <div className="flex flex-wrap gap-2">
              {products.map((option) => (
                <button
                  key={option.type}
                  type="button"
                  aria-pressed={option.type === type}
                  onClick={() => changeProduct(option)}
                  className={optionClass(option.type === type)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        <fieldset className="mt-8">
          <legend className="mb-3 text-sm text-neutral-400">
            {apparel ? "Color" : "Background"}: <span className="text-white">{picked.color}</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {product.colors.map(({ name: color, hex }) => {
              const active = color === picked.color;
              return (
                <button
                  key={color}
                  type="button"
                  aria-label={color}
                  aria-pressed={active}
                  title={color}
                  onClick={() => setPicked(choose(product, listing, { ...picked, color }))}
                  className={`relative h-11 w-11 rounded-full border-2 transition-colors ${
                    active ? "border-ignition" : "border-border hover:border-white/40"
                  }`}
                >
                  <span className="absolute inset-1 rounded-full" style={{ backgroundColor: hex }} />
                  {active && (
                    <Check
                      size={16}
                      aria-hidden
                      className={`absolute inset-0 m-auto ${isDark(hex) ? "text-white" : "text-black"}`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="mt-8">
          <legend className="mb-3 text-sm text-neutral-400">
            Size: <span className="text-white">{picked.size}</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {product.sizes.map((size) => (
              <button
                key={size}
                type="button"
                aria-pressed={size === picked.size}
                disabled={!product.variants.some((option) => option.color === picked.color && option.size === size)}
                onClick={() => setPicked({ ...picked, size })}
                className={optionClass(size === picked.size)}
              >
                {size}
              </button>
            ))}
          </div>
        </fieldset>

        <button
          type="button"
          disabled={!variant}
          onClick={addToCart}
          className="mt-10 min-h-[52px] w-full bg-ignition px-8 font-sub text-base font-bold uppercase tracking-widest text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          Add to cart
        </button>
        <p className="mt-6 text-sm text-neutral-400">
          Have a car of your own?{" "}
          <Link href={PRIMARY_BUILD_HREF} className="text-white underline decoration-ignition underline-offset-4">
            Turn your photo into artwork
          </Link>
        </p>
      </div>
    </div>
  );
}
