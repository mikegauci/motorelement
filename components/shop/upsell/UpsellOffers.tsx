"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { Plus, X } from "lucide-react";
import { useCart, type CartItem } from "@/hooks/useCart";
import { resolveDesignerPlaceholderUrl } from "@/components/shop/customizer/constants";
import {
  BRAND_TEE_NAME,
  BUNDLE_DISCOUNT_PERCENT,
  UPSELL_DISMISS_KEY,
  bundleUnitPrice,
  designRef,
  formatCents,
  hasBrandTee,
} from "@/lib/shop/upsells";
import type { BrandTeeOffer, UpsellCatalog, UpsellProduct } from "@/types/upsell";
import {
  renderMockup,
  renderPrintFile,
  trimmedArtwork,
  uploadAsset,
} from "./upsellArtwork";

let catalogRequest: Promise<UpsellCatalog> | null = null;

function loadCatalog() {
  if (!catalogRequest) {
    catalogRequest = fetch("/api/upsells")
      .then((res) => (res.ok ? res.json() : { products: [], brandTee: null }))
      .catch(() => {
        catalogRequest = null;
        return { products: [], brandTee: null };
      });
  }
  return catalogRequest;
}

function normalize(value: string | null | undefined) {
  return (value ?? "").toLowerCase().replace(/[\s_-]+/g, " ").trim();
}

const COLOR_FAMILIES = [
  ["black"],
  ["white"],
  ["navy"],
  ["grey", "gray", "heather", "ash", "charcoal"],
];

function closestColor(colors: string[], wanted: string | undefined) {
  const target = normalize(wanted);
  const exact = colors.find((color) => normalize(color) === target);
  if (exact) return exact;
  const family = COLOR_FAMILIES.find((words) => words.some((word) => target.includes(word)));
  const related = family
    ? colors.find((color) => family.some((word) => normalize(color).includes(word)))
    : undefined;
  return related ?? colors.find((color) => normalize(color) === "white") ?? colors[0] ?? "";
}

function unique(values: string[]) {
  return Array.from(new Set(values));
}

function useObjectUrl(factory: (() => Promise<Blob>) | null, key: string) {
  const [state, setState] = useState<{ url: string | null; blob: Blob | null }>({
    url: null,
    blob: null,
  });
  const factoryRef = useRef(factory);
  factoryRef.current = factory;
  useEffect(() => {
    const factory = factoryRef.current;
    if (!factory) return;
    let cancelled = false;
    let created: string | null = null;
    setState({ url: null, blob: null });
    factory()
      .then((blob) => {
        if (cancelled) return;
        created = URL.createObjectURL(blob);
        setState({ url: created, blob });
      })
      .catch((err) => console.error("[upsell] mockup failed", err));
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [key]);
  return state;
}

function OptionSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  if (options.length < 2) return null;
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-1">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        className="w-full border border-border bg-obsidian px-2 py-1.5 font-sub text-[11px] font-bold uppercase tracking-wider text-white focus:border-white focus:outline-none"
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}

function OfferCard({
  title,
  mockupUrl,
  listPrice,
  price,
  badge,
  busy,
  error,
  onAdd,
  children,
}: {
  title: string;
  mockupUrl: string | null;
  listPrice?: number;
  price: number;
  badge?: string;
  busy: boolean;
  error: string | null;
  onAdd: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-3 border border-border bg-obsidian p-3">
      <div className="relative h-24 w-24 shrink-0 overflow-hidden bg-[#181818]">
        {mockupUrl ? (
          <Image
            src={mockupUrl}
            alt={`${title} with your design`}
            fill
            unoptimized
            sizes="96px"
            className="object-cover"
          />
        ) : (
          <div className="h-full w-full animate-pulse bg-white/5" />
        )}
        {badge && (
          <span className="absolute left-0 top-0 bg-ignition px-1.5 py-0.5 font-sub text-[9px] font-bold uppercase tracking-widest text-white">
            {badge}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="min-w-0">
          <h4 className="truncate font-heading text-base leading-tight text-white">{title}</h4>
          <p className="font-mono text-sm text-white">
            {listPrice != null && listPrice !== price && (
              <span className="mr-1.5 text-xs text-muted line-through">{formatCents(listPrice)}</span>
            )}
            {formatCents(price)}
          </p>
        </div>
        <div className="flex gap-2">{children}</div>
        <button
          type="button"
          onClick={onAdd}
          disabled={busy || !mockupUrl}
          className="mt-auto flex items-center justify-center gap-1.5 bg-white px-3 py-2 font-sub text-[11px] font-bold uppercase tracking-widest text-void transition-colors hover:bg-white/85 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus size={12} />
          {busy ? "Adding…" : "Add to cart"}
        </button>
        {error && <p className="font-body text-xs text-redline">{error}</p>}
      </div>
    </div>
  );
}

function BundleOffer({ product, anchor }: { product: UpsellProduct; anchor: CartItem }) {
  const { addItem } = useCart();
  const colors = useMemo(() => unique(product.variants.map((v) => v.color)), [product]);
  const [color, setColor] = useState(() => closestColor(colors, anchor.color));
  const sizes = useMemo(
    () => unique(product.variants.filter((v) => v.color === color).map((v) => v.size)),
    [product, color]
  );
  const [size, setSize] = useState(() => {
    const first = unique(product.variants.map((v) => v.size));
    return first.includes(anchor.size) ? anchor.size : first[0] ?? "";
  });
  const activeSize = sizes.includes(size) ? size : sizes[0] ?? "";
  const variant = product.variants.find((v) => v.color === color && v.size === activeSize);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isDesigner = anchor.illustrationMode === "designer";
  const sourceRef = designRef(anchor);
  const artworkSource = isDesigner ? anchor.aiArtworkUrl ?? null : anchor.artworkUrl ?? null;

  const mockup = useObjectUrl(
    () =>
      (artworkSource ? trimmedArtwork(artworkSource) : Promise.resolve(resolveDesignerPlaceholderUrl(color))).then(
        (art) => renderMockup(product.type, color, activeSize, art)
      ),
    [product.type, color, activeSize, artworkSource].join("|")
  );

  async function add() {
    if (!variant || !sourceRef || !mockup.blob) return;
    setBusy(true);
    setError(null);
    try {
      const thumbnailPromise = uploadAsset("thumbnail", mockup.blob);
      const base = {
        productId: product.id,
        name: product.name,
        type: product.type,
        size: activeSize,
        color,
        price: variant.price,
        artworkSide: "front" as const,
        lineKind: "bundle" as const,
        bundleSourceRef: sourceRef,
      };
      if (isDesigner) {
        addItem({
          ...base,
          illustrationMode: "designer",
          thumbnailUrl: await thumbnailPromise,
          customerPhotoUrl: anchor.customerPhotoUrl,
          customerNotes: anchor.customerNotes,
          aiArtworkUrl: anchor.aiArtworkUrl,
          backgroundUrl: anchor.backgroundUrl,
          requestedText: anchor.requestedText,
          textPlacement: anchor.textPlacement,
          textCorner: anchor.textCorner,
          cornerImageUrl: anchor.cornerImageUrl,
          cornerImageLabel: anchor.cornerImageLabel,
        });
      } else {
        const art = await trimmedArtwork(artworkSource!);
        const [printUrl, thumbnailUrl] = await Promise.all([
          renderPrintFile(product.type, art).then((blob) => uploadAsset("print", blob)),
          thumbnailPromise,
        ]);
        addItem({
          ...base,
          illustrationMode: "ai",
          artworkUrl: printUrl,
          thumbnailUrl,
          ...(anchor.generatedCarImageId ? { generatedCarImageId: anchor.generatedCarImageId } : {}),
        });
      }
    } catch (err) {
      console.error("[upsell] add failed", err);
      setError("Could not add this item. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!variant) return null;

  return (
    <OfferCard
      title={product.name}
      mockupUrl={mockup.url}
      listPrice={variant.price}
      price={bundleUnitPrice(variant.price)}
      badge={`-${BUNDLE_DISCOUNT_PERCENT}%`}
      busy={busy}
      error={error}
      onAdd={add}
    >
      <OptionSelect label={`${product.name} color`} value={color} options={colors} onChange={setColor} />
      <OptionSelect label={`${product.name} size`} value={activeSize} options={sizes} onChange={setSize} />
    </OfferCard>
  );
}

function BrandTeeAddon({ offer, anchor }: { offer: BrandTeeOffer; anchor: CartItem | null }) {
  const { addItem } = useCart();
  const colorNames = offer.colors.map((c) => c.color);
  const [color, setColor] = useState(() => closestColor(colorNames, anchor?.color ?? "Black"));
  const [size, setSize] = useState(() =>
    anchor && offer.sizes.includes(anchor.size) ? anchor.size : offer.sizes.includes("L") ? "L" : offer.sizes[0]
  );
  const printUrl = offer.colors.find((c) => c.color === color)?.printUrl ?? "";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mockup = useObjectUrl(
    printUrl ? () => renderMockup("t-shirt", color, size, printUrl) : null,
    [color, size, printUrl].join("|")
  );

  async function add() {
    if (!mockup.blob) return;
    setBusy(true);
    setError(null);
    try {
      const thumbnailUrl = await uploadAsset("thumbnail", mockup.blob);
      addItem({
        productId: offer.productId,
        name: BRAND_TEE_NAME,
        type: "t-shirt",
        size,
        color,
        price: offer.price,
        artworkUrl: printUrl,
        artworkSide: "front",
        thumbnailUrl,
        illustrationMode: "ai",
        lineKind: "brand",
      });
    } catch (err) {
      console.error("[upsell] brand tee add failed", err);
      setError("Could not add the tee. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <OfferCard
      title={BRAND_TEE_NAME}
      mockupUrl={mockup.url}
      price={offer.price}
      busy={busy}
      error={error}
      onAdd={add}
    >
      <OptionSelect label="Motor Element tee color" value={color} options={colorNames} onChange={setColor} />
      <OptionSelect label="Motor Element tee size" value={size} options={offer.sizes} onChange={setSize} />
    </OfferCard>
  );
}

export function UpsellOffers({ layout = "drawer" }: { layout?: "drawer" | "page" }) {
  const { items } = useCart();
  const [catalog, setCatalog] = useState<UpsellCatalog | null>(null);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    setDismissed(sessionStorage.getItem(UPSELL_DISMISS_KEY) === "1");
    let active = true;
    loadCatalog().then((data) => {
      if (active) setCatalog(data);
    });
    return () => {
      active = false;
    };
  }, []);

  const anchor = useMemo(
    () => [...items].reverse().find((item) => designRef(item)) ?? null,
    [items]
  );
  const anchorRef = anchor ? designRef(anchor) : null;

  const bundleProducts = useMemo(() => {
    if (!catalog || !anchor || !anchorRef) return [];
    return catalog.products.filter(
      (product) =>
        product.type !== anchor.type &&
        !items.some(
          (item) =>
            item.lineKind === "bundle" &&
            item.productId === product.id &&
            item.bundleSourceRef === anchorRef
        )
    );
  }, [catalog, anchor, anchorRef, items]);

  const showBrandTee =
    !!catalog?.brandTee && !hasBrandTee(items) && items.some((item) => item.lineKind !== "brand");

  if (dismissed || !catalog || (bundleProducts.length === 0 && !showBrandTee)) return null;

  function dismiss() {
    sessionStorage.setItem(UPSELL_DISMISS_KEY, "1");
    setDismissed(true);
  }

  const wrapper =
    layout === "drawer"
      ? "border-t border-border p-4"
      : "border border-border bg-carbon p-4 sm:p-6";
  const grid = layout === "drawer" ? "flex flex-col gap-3" : "grid gap-3 lg:grid-cols-2";

  return (
    <section aria-label="Complete the set" className={wrapper}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="font-heading text-lg text-white">
            {bundleProducts.length > 0 ? "COMPLETE THE SET" : "ADD THE ORIGINAL"}
          </h3>
          <p className="font-body text-xs text-muted">
            {bundleProducts.length > 0
              ? `Your design on more gear, ${BUNDLE_DISCOUNT_PERCENT}% off each.`
              : "Rep the brand with a Motor Element tee."}
          </p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          className="flex shrink-0 items-center gap-1 font-sub text-[10px] font-bold uppercase tracking-widest text-muted transition-colors hover:text-white"
        >
          No thanks
          <X size={12} />
        </button>
      </div>
      <div className={grid}>
        {anchor &&
          bundleProducts.map((product) => (
            <BundleOffer key={`${product.id}-${anchorRef}`} product={product} anchor={anchor} />
          ))}
        {showBrandTee && catalog.brandTee && (
          <BrandTeeAddon offer={catalog.brandTee} anchor={anchor} />
        )}
      </div>
    </section>
  );
}
