"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import { EditorCard, MoveButtons, SaveBar, TextInput, Toggle, moveItem } from "@/components/admin/content/fields";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { buttonClass, inputClass, labelClass } from "@/components/admin/ui/classes";
import { useAdminAction } from "@/components/admin/ui/useAdminAction";
import {
  cartOfferSettings,
  fillCopy,
  offerSettingsSchema,
  type OfferSettings,
  type PostPurchaseStage,
} from "@/lib/offers/settings";
import type { UpsellCatalog, UpsellProduct } from "@/types/upsell";
import { previewArtworkEmailAction, saveOfferSettingsAction } from "./actions";
import { CartOfferPreview } from "./CartOfferPreview";
import { OfferPreview } from "./OfferPreview";

type Tab = keyof OfferSettings;

const TABS: { key: Tab; label: string; summary: string }[] = [
  {
    key: "bundle",
    label: "Cart bundle",
    summary: "Shown in the cart drawer and cart page: the customer's design on other products, discounted while the original is in the cart.",
  },
  {
    key: "brandTee",
    label: "Branded tee",
    summary: "The Motor Element Tee add-on, shown in the cart when it has at least one custom item.",
  },
  {
    key: "confirmation",
    label: "Post-checkout",
    summary: "Shown on the order confirmation page after payment, for AI-illustrated items. Buying creates a linked order.",
  },
  {
    key: "artwork",
    label: "Artwork ready",
    summary: "Emailed and shown on the order page when designer artwork is approved and sent to print.",
  },
];

const LEGACY_TYPE_ORDER = ["t-shirt", "hoodie", "poster", "canvas", "mug"];

function defaultPostPurchaseIds(products: UpsellProduct[]) {
  return LEGACY_TYPE_ORDER.flatMap((type) => {
    const product = products.find((p) => p.type === type && p.variants.length);
    return product ? [product.id] : [];
  });
}

function resolveLists(settings: OfferSettings, cart: UpsellCatalog, postPurchase: UpsellProduct[]): OfferSettings {
  return {
    ...settings,
    bundle: { ...settings.bundle, productIds: settings.bundle.productIds ?? cart.products.map((p) => p.id) },
    confirmation: {
      ...settings.confirmation,
      productIds: settings.confirmation.productIds ?? defaultPostPurchaseIds(postPurchase),
    },
    artwork: {
      ...settings.artwork,
      productIds: settings.artwork.productIds ?? defaultPostPurchaseIds(postPurchase),
    },
  };
}

function NumberInput({
  label,
  value,
  onChange,
  min,
  max,
  suffix,
  hint,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  suffix: string;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={1}
          value={Number.isFinite(value) ? value : ""}
          onChange={(event) => onChange(event.target.value === "" ? NaN : Math.round(Number(event.target.value)))}
          aria-invalid={!Number.isInteger(value) || value < min || value > max}
          className={`${inputClass} max-w-[8rem]`}
        />
        <span className="font-body text-sm text-muted">{suffix}</span>
      </div>
      {hint && <p className="font-body text-xs text-muted">{hint}</p>}
    </div>
  );
}

function ProductPicker({
  products,
  selected,
  onChange,
  hint,
}: {
  products: UpsellProduct[];
  selected: string[];
  onChange: (ids: string[]) => void;
  hint: string;
}) {
  const [adding, setAdding] = useState("");
  const byId = new Map(products.map((p) => [p.id, p]));
  const available = products.filter((p) => !selected.includes(p.id));
  return (
    <div className="flex flex-col gap-2">
      <p className={labelClass}>Eligible products, in recommendation order</p>
      {selected.length === 0 ? (
        <p className="border border-dashed border-border px-3 py-4 font-body text-sm text-muted">
          No products selected. Customers see no offer.
        </p>
      ) : (
        <ol className="flex flex-col gap-1.5">
          {selected.map((id, index) => {
            const product = byId.get(id);
            return (
              <li key={id} className="flex items-center gap-3 border border-border bg-carbon px-3 py-2">
                <span className="w-5 font-mono text-xs text-muted">{index + 1}</span>
                <span className="min-w-0 flex-1 truncate font-body text-sm text-white">
                  {product ? product.name : "Unavailable product"}
                  <span className="ml-2 text-xs text-muted">{product ? product.type : "hidden or no stock"}</span>
                </span>
                <MoveButtons
                  index={index}
                  count={selected.length}
                  label={product?.name ?? "product"}
                  onMove={(from, to) => onChange(moveItem(selected, from, to))}
                />
                <button
                  type="button"
                  className={buttonClass.ghost}
                  aria-label={`Remove ${product?.name ?? "product"}`}
                  onClick={() => onChange(selected.filter((value) => value !== id))}
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {available.length > 0 && (
        <div className="flex gap-2">
          <select
            aria-label="Product to add"
            className={inputClass}
            value={adding}
            onChange={(event) => setAdding(event.target.value)}
          >
            <option value="">Add a product…</option>
            {available.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.type})
              </option>
            ))}
          </select>
          <button
            type="button"
            className={buttonClass.secondary}
            disabled={!adding}
            onClick={() => {
              onChange([...selected, adding]);
              setAdding("");
            }}
          >
            <Plus className="h-4 w-4" aria-hidden />
            Add
          </button>
        </div>
      )}
      <p className="font-body text-xs text-muted">{hint}</p>
    </div>
  );
}

function CopyFields({
  value,
  percent,
  onChange,
}: {
  value: { heading: string; description: string; buttonText: string };
  percent: number;
  onChange: (patch: Partial<{ heading: string; description: string; buttonText: string }>) => void;
}) {
  return (
    <>
      <TextInput label="Heading" value={value.heading} maxLength={60} onChange={(heading) => onChange({ heading })} />
      <TextInput
        label="Description"
        value={value.description}
        rows={2}
        maxLength={200}
        onChange={(description) => onChange({ description })}
        hint={`{percent} becomes the discount. Shows as: “${fillCopy(value.description, { percent })}”`}
      />
      <TextInput
        label="Button text"
        value={value.buttonText}
        maxLength={30}
        onChange={(buttonText) => onChange({ buttonText })}
      />
    </>
  );
}

function ArtworkEmailPreview({ artwork }: { artwork: OfferSettings["artwork"] }) {
  const [html, setHtml] = useState("");
  const [error, setError] = useState("");
  const key = JSON.stringify(artwork);
  const valid = offerSettingsSchema.shape.artwork.safeParse(artwork).success;
  const message = valid ? error : "Fix the highlighted fields to refresh the email preview.";
  useEffect(() => {
    const parsed = offerSettingsSchema.shape.artwork.safeParse(JSON.parse(key));
    if (!parsed.success) return;
    let active = true;
    const timer = setTimeout(async () => {
      const result = await previewArtworkEmailAction({ artwork: parsed.data }).catch(() => null);
      if (!active) return;
      if (result?.ok) {
        setHtml(result.data);
        setError("");
      } else {
        setError("Email preview unavailable.");
      }
    }, 500);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [key]);
  return (
    <details className="mx-auto mt-6 max-w-2xl border border-border" open>
      <summary className="cursor-pointer p-4 text-white">Artwork-ready email</summary>
      {message && <p className="px-4 pb-3 text-sm text-muted">{message}</p>}
      {html && (
        <iframe sandbox="" srcDoc={html} title="Artwork-ready email" className="h-[850px] w-full border-none" />
      )}
    </details>
  );
}

export function OffersManager({
  initial,
  postPurchaseProducts,
  cartCatalog,
}: {
  initial: OfferSettings;
  postPurchaseProducts: UpsellProduct[];
  cartCatalog: UpsellCatalog;
}) {
  const start = useMemo(
    () => resolveLists(initial, cartCatalog, postPurchaseProducts),
    [initial, cartCatalog, postPurchaseProducts]
  );
  const [saved, setSaved] = useState(start);
  const [value, setValue] = useState(start);
  const [tab, setTab] = useState<Tab>("bundle");
  const dirty = JSON.stringify(value) !== JSON.stringify(saved);
  const validation = offerSettingsSchema.safeParse(value);
  const { run, pending } = useAdminAction(saveOfferSettingsAction, { onSuccess: () => setSaved(value) });

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function update<K extends Tab>(key: K, patch: Partial<OfferSettings[K]>) {
    setValue((current) => ({ ...current, [key]: { ...current[key], ...patch } }));
  }

  const active = TABS.find((t) => t.key === tab)!;
  const firstIssue = validation.success ? null : validation.error.issues[0];

  function postPurchaseFields(stage: PostPurchaseStage) {
    const offer = value[stage];
    return (
      <>
        <EditorCard title="Offer">
          <Toggle label="Offer is on" checked={offer.enabled} onChange={(enabled) => update(stage, { enabled })} />
          <NumberInput
            label="Discount"
            value={offer.percent}
            min={0}
            max={90}
            suffix="% off"
            onChange={(percent) => update(stage, { percent })}
          />
          <NumberInput
            label="Expires after"
            value={offer.expiryHours}
            min={1}
            max={720}
            suffix="hours"
            hint={stage === "artwork" ? "Counted from artwork approval." : "Counted from payment."}
            onChange={(expiryHours) => update(stage, { expiryHours })}
          />
          <Toggle
            label="Free standard shipping on the linked order"
            checked={offer.freeShipping}
            onChange={(freeShipping) => update(stage, { freeShipping })}
          />
          <p className="font-body text-xs text-muted">
            Discount, shipping and expiry are locked when the offer is issued. Changes apply to new orders
            {stage === "artwork" ? " and to artwork approved from now on" : ""}.
          </p>
        </EditorCard>
        <EditorCard title="Products">
          <ProductPicker
            products={postPurchaseProducts}
            selected={offer.productIds ?? []}
            onChange={(productIds) => update(stage, { productIds })}
            hint="Customers see the first two products in this list, skipping product types they just bought and wall art where it can't ship."
          />
        </EditorCard>
        <EditorCard title="Copy">
          <CopyFields value={offer} percent={offer.percent} onChange={(patch) => update(stage, patch)} />
          {stage === "artwork" && (
            <TextInput
              label="Email button text"
              value={value.artwork.emailButtonText}
              maxLength={40}
              onChange={(emailButtonText) => update("artwork", { emailButtonText })}
            />
          )}
        </EditorCard>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div role="tablist" aria-label="Offers" className="flex flex-wrap gap-2 border-b border-border pb-3">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 font-sub text-sm font-bold uppercase tracking-widest transition-colors ${
              tab === t.key ? "border-ignition bg-ignition/10 text-white" : "border-border text-muted hover:text-white"
            }`}
          >
            {t.label}
            <StatusBadge tone={value[t.key].enabled ? "success" : "neutral"}>
              {value[t.key].enabled ? `${value[t.key].percent}%` : "Off"}
            </StatusBadge>
          </button>
        ))}
      </div>
      <p className="font-body text-sm text-muted">{active.summary}</p>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          {tab === "bundle" && (
            <>
              <EditorCard title="Offer">
                <Toggle label="Offer is on" checked={value.bundle.enabled} onChange={(enabled) => update("bundle", { enabled })} />
                <NumberInput
                  label="Discount"
                  value={value.bundle.percent}
                  min={0}
                  max={90}
                  suffix="% off"
                  onChange={(percent) => update("bundle", { percent })}
                />
                <p className="font-body text-xs text-muted">
                  Cart prices update for everyone when saved, including items already in carts. Checkout always
                  charges the saved settings. Shipping follows the main order.
                </p>
              </EditorCard>
              <EditorCard title="Products">
                <ProductPicker
                  products={cartCatalog.products}
                  selected={value.bundle.productIds ?? []}
                  onChange={(productIds) => update("bundle", { productIds })}
                  hint="Every listed product is offered in this order, except the product type already in the cart."
                />
              </EditorCard>
              <EditorCard title="Copy">
                <CopyFields value={value.bundle} percent={value.bundle.percent} onChange={(patch) => update("bundle", patch)} />
              </EditorCard>
            </>
          )}
          {tab === "brandTee" && (
            <>
              <EditorCard title="Offer">
                <Toggle label="Offer is on" checked={value.brandTee.enabled} onChange={(enabled) => update("brandTee", { enabled })} />
                <NumberInput
                  label="Discount"
                  value={value.brandTee.percent}
                  min={0}
                  max={90}
                  suffix="% off"
                  onChange={(percent) => update("brandTee", { percent })}
                />
                <p className="font-body text-xs text-muted">
                  {cartCatalog.brandTee
                    ? "Applies to the Motor Element Tee. When off, tees already in carts are charged full price."
                    : "The Motor Element Tee isn't available right now, so this offer won't show."}
                </p>
              </EditorCard>
              <EditorCard title="Copy">
                <CopyFields value={value.brandTee} percent={value.brandTee.percent} onChange={(patch) => update("brandTee", patch)} />
              </EditorCard>
            </>
          )}
          {(tab === "confirmation" || tab === "artwork") && postPurchaseFields(tab)}
        </div>

        <div className="min-w-0">
          <p className={labelClass}>Live preview · unsaved changes included</p>
          {tab === "bundle" || tab === "brandTee" ? (
            <CartOfferPreview catalog={cartCatalog} offers={cartOfferSettings(value)} />
          ) : (
            <>
              <OfferPreview products={postPurchaseProducts} stage={tab} offer={value[tab]} />
              {tab === "artwork" && <ArtworkEmailPreview artwork={value.artwork} />}
            </>
          )}
        </div>
      </div>

      <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-border bg-void/95 py-4">
        <SaveBar
          dirty={dirty && validation.success}
          pending={pending}
          onSave={() => run({ settings: value })}
          label="Save offers"
        />
        {dirty && (
          <button type="button" className={buttonClass.secondary} disabled={pending} onClick={() => setValue(saved)}>
            Discard changes
          </button>
        )}
        {firstIssue && (
          <span role="alert" className="font-body text-xs text-redline">
            {TABS.find((t) => t.key === firstIssue.path[0])?.label ?? "Offers"}: check{" "}
            {String(firstIssue.path[firstIssue.path.length - 1])} ({firstIssue.message})
          </span>
        )}
      </div>
    </div>
  );
}
