"use client";

import { useHydrated } from "@/hooks/useHydrated";
import { useLayoutEffect, useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Download, Plus, Send, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { directUpload } from "@/lib/uploads/directUpload";
import styles from "@/components/shop/customizer/styles";
import { useCustomizer } from "@/components/shop/customizer/CustomizerContext";
import {
  buildCarOnlyPrintBlob,
  buildPrintFileBlobs,
} from "@/components/shop/customizer/printFiles";
import type { ProductActionContext } from "@/components/shop/ProductPage";
import EtsyOrderPicker from "@/components/admin/studio/EtsyOrderPicker";
import type { EtsyOrder } from "@/lib/etsy/orders";

type ExportedFile = { filename: string; url: string };

type OrderResult = {
  orderId: string;
  outcome: string;
  printifyOrderId: string | null;
  draftOnly: boolean;
  sentToProduction: boolean;
  productionError: string | null;
  status: string;
};

type ShippingForm = {
  name: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
};

const EMPTY_SHIPPING: ShippingForm = {
  name: "",
  phone: "",
  line1: "",
  line2: "",
  city: "",
  state: "",
  postalCode: "",
  country: "US",
};

type EtsyUnit = {
  key: string;
  itemIndex: number;
  label: string;
  tokens: string[];
};

type StudioLine = {
  key: string;
  productId: string;
  productName: string;
  color: string;
  size: string;
  quantity: number;
  artwork: { front?: string; back?: string };
  thumbnailUrl: string | null;
  label: string;
  unitKeys: string[];
};

type StudioDraft = {
  etsyOrderNumber: string;
  shipping: ShippingForm;
  email: string;
  notes: string;
  draftOnly: boolean;
  lines: StudioLine[];
  units: EtsyUnit[];
  importNote: string | null;
};

type StudioTabState = {
  activeUnit: string | null;
  quantity: number;
};

const DRAFT_STORAGE_KEY = "studio-etsy-draft";
const TAB_STORAGE_KEY = "studio-etsy-tab";

function parseStored<T>(raw: string | null): T | null {
  try {
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function readStorage(storage: "localStorage" | "sessionStorage", key: string): string | null {
  try {
    return window[storage].getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(storage: "localStorage" | "sessionStorage", key: string, value: unknown) {
  try {
    const next = value === null ? null : JSON.stringify(value);
    if (window[storage].getItem(key) === next) return;
    if (next === null) window[storage].removeItem(key);
    else window[storage].setItem(key, next);
  } catch {}
}

function etsyUnits(order: EtsyOrder): EtsyUnit[] {
  return order.items.flatMap((item, itemIndex) => {
    const variant = item.variations.map((v) => v.value).join(" · ");
    const personal = item.personalization ? ` · "${item.personalization}"` : "";
    const base = `${variant || item.title.slice(0, 40)}${personal}`;
    const tokens = item.variations.flatMap((v) => [v.value, ...v.value.split(/[\/,]/)]);
    return Array.from({ length: item.quantity }, (_, unit) => ({
      key: `${itemIndex}-${unit}`,
      itemIndex,
      label: item.quantity > 1 ? `${base} (${unit + 1} of ${item.quantity})` : base,
      tokens,
    }));
  });
}

function nextLineKey() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

const SHIPPING_FIELDS: Array<{ key: keyof ShippingForm; label: string; required?: boolean }> = [
  { key: "name", label: "Recipient name", required: true },
  { key: "phone", label: "Phone" },
  { key: "line1", label: "Address line 1", required: true },
  { key: "line2", label: "Address line 2" },
  { key: "city", label: "City", required: true },
  { key: "state", label: "State / region" },
  { key: "postalCode", label: "Postal code", required: true },
  { key: "country", label: "Country (2-letter)", required: true },
];

function slugPart(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function exportBaseName(etsyOrderNumber: string) {
  const etsy = slugPart(etsyOrderNumber.replace(/^#/, ""));
  if (etsy) return `etsy-${etsy}`;
  const day = new Date().toISOString().slice(0, 10);
  return `studio-${day}-${Math.random().toString(36).slice(2, 8)}`;
}

const STUDIO_UPLOAD_ENDPOINT = "/api/admin/studio/files";

async function uploadStudioFile(blob: Blob, filename: string): Promise<ExportedFile> {
  const target = await directUpload(
    STUDIO_UPLOAD_ENDPOINT,
    { kind: "export", filename },
    blob,
    "image/png"
  );
  if (!target.url || !target.filename) throw new Error("Upload failed: no download link");
  return { filename: target.filename, url: target.url };
}

async function uploadPublicArtwork(
  kind: "print" | "text" | "thumbnail",
  blob: Blob,
  designId: string
): Promise<string> {
  const target = await directUpload(
    STUDIO_UPLOAD_ENDPOINT,
    { kind, designId },
    blob,
    kind === "thumbnail" ? "image/jpeg" : "image/png"
  );
  if (!target.publicUrl) throw new Error("Upload failed: no public URL");
  return target.publicUrl;
}

export default function StudioActions(props: ProductActionContext) {
  return useHydrated() ? <StudioForm {...props} /> : null;
}

function StudioForm({
  product,
  variantId,
  colorTitle,
  sizeTitle,
  ready,
  printSources,
  buildThumbnail,
  selectOptionsByTitle,
}: ProductActionContext) {
  const { artworkHasExtras } = useCustomizer();
  const [draft] = useState(() => parseStored<StudioDraft>(readStorage("localStorage", DRAFT_STORAGE_KEY)));
  const [tab] = useState(() => draft ? parseStored<StudioTabState>(readStorage("sessionStorage", TAB_STORAGE_KEY)) : null);
  const [etsyOrderNumber, setEtsyOrderNumber] = useState(draft?.etsyOrderNumber ?? "");
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState<ExportedFile[]>([]);
  const [exportError, setExportError] = useState<string | null>(null);

  const [shipping, setShipping] = useState<ShippingForm>({ ...EMPTY_SHIPPING, ...(draft?.shipping ?? {}) });
  const [email, setEmail] = useState(draft?.email ?? "");
  const [quantity, setQuantity] = useState(tab?.quantity || 1);
  const [notes, setNotes] = useState(draft?.notes ?? "");
  const [draftOnly, setDraftOnly] = useState(draft?.draftOnly ?? true);
  const [submitting, setSubmitting] = useState(false);
  const [adding, setAdding] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [orderResult, setOrderResult] = useState<OrderResult | null>(null);
  const [importNote, setImportNote] = useState<string | null>(draft?.importNote ?? null);
  const [lines, setLines] = useState<StudioLine[]>(draft?.lines ?? []);
  const [units, setUnits] = useState<EtsyUnit[]>(draft?.units ?? []);
  const [activeUnit, setActiveUnit] = useState<string | null>(tab?.activeUnit ?? null);
  const selectOptionsRef = useRef(selectOptionsByTitle);
  useLayoutEffect(() => { selectOptionsRef.current = selectOptionsByTitle })

  const applyDraft = useCallback((draft: StudioDraft | null) => {
    setEtsyOrderNumber(draft?.etsyOrderNumber ?? "");
    setShipping({ ...EMPTY_SHIPPING, ...(draft?.shipping ?? {}) });
    setEmail(draft?.email ?? "");
    setNotes(draft?.notes ?? "");
    setDraftOnly(draft?.draftOnly ?? true);
    setLines(draft?.lines ?? []);
    setUnits(draft?.units ?? []);
    setImportNote(draft?.importNote ?? null);
  }, []);

  useEffect(() => {
    const unit = draft?.units?.find((u) => u.key === tab?.activeUnit);
    if (unit) selectOptionsRef.current(unit.tokens);

    function handleStorage(event: StorageEvent) {
      if (event.key !== DRAFT_STORAGE_KEY && event.key !== null) return;
      const next = parseStored<StudioDraft>(event.newValue);
      applyDraft(next);
      setActiveUnit((current) =>
        next?.units?.some((unit) => unit.key === current) ? current : null
      );
    }
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [applyDraft, draft, tab]);

  useEffect(() => {
    const empty =
      !etsyOrderNumber && lines.length === 0 && units.length === 0 && !shipping.name && !notes;
    writeStorage(
      "localStorage",
      DRAFT_STORAGE_KEY,
      empty
        ? null
        : { etsyOrderNumber, shipping, email, notes, draftOnly, lines, units, importNote }
    );
  }, [etsyOrderNumber, shipping, email, notes, draftOnly, lines, units, importNote]);

  useEffect(() => {
    writeStorage("sessionStorage", TAB_STORAGE_KEY, { activeUnit, quantity });
  }, [activeUnit, quantity]);

  const coveredUnits = new Set(lines.flatMap((line) => line.unitKeys));
  const pendingUnits = units.filter((unit) => !coveredUnits.has(unit.key));

  function focusUnit(unit: EtsyUnit | undefined) {
    setActiveUnit(unit?.key ?? null);
    setQuantity(1);
    if (unit) selectOptionsByTitle(unit.tokens);
  }

  function handleImportEtsyOrder(order: EtsyOrder) {
    if (
      lines.length > 0 &&
      etsyOrderNumber !== order.receiptId &&
      !window.confirm(`Discard the ${lines.length} design(s) added for Etsy #${etsyOrderNumber}?`)
    ) {
      return;
    }
    const sameOrder = etsyOrderNumber === order.receiptId;
    const keptLines = sameOrder ? lines : [];
    const nextUnits = etsyUnits(order);
    const covered = new Set(keptLines.flatMap((line) => line.unitKeys));
    const first = nextUnits.find((unit) => !covered.has(unit.key));
    setLines(keptLines);
    setUnits(nextUnits);
    setEtsyOrderNumber(order.receiptId);
    setShipping({ ...EMPTY_SHIPPING, ...order.shipping, country: order.shipping.country || "US" });
    setEmail(order.email);
    const noteLines = order.items.map((it) => {
      const variant = it.variations.map((v) => v.value).join(" / ");
      const personal = it.personalization ? ` · Personalisation: "${it.personalization}"` : "";
      return `${it.quantity} × ${it.title}${variant ? ` · ${variant}` : ""}${personal}`;
    });
    if (order.buyerMessage) noteLines.push(`Buyer note: ${order.buyerMessage}`);
    setNotes(noteLines.join("\n").slice(0, 1000));
    setActiveUnit(first?.key ?? null);
    setQuantity(1);
    const matched = first ? selectOptionsByTitle(first.tokens) : { color: null, size: null };
    const missing = first
      ? [!matched.color && "colour", !matched.size && "size"].filter(Boolean)
      : [];
    const multi =
      nextUnits.length > 1
        ? ` ${nextUnits.length} items: design each one and press "Add design to order", then create the order once.`
        : "";
    setImportNote(
      `Filled from Etsy #${order.receiptId}.${missing.length ? ` Check the ${missing.join(" and ")}: no exact match for "${first?.label}".` : ""}${multi} Etsy doesn't share phone numbers.`
    );
    setOrderResult(null);
    setOrderError(null);
  }

  async function uploadCurrentDesign(): Promise<{
    artwork: { front?: string; back?: string };
    thumbnailUrl: string | null;
  } | null> {
    const files = buildPrintFileBlobs(printSources);
    if (!files) return null;
    const thumbnail = buildThumbnail();
    const designId = crypto.randomUUID();
    const [artworkUrl, textUrl, thumbnailUrl] = await Promise.all([
      files.artwork.then((blob) => uploadPublicArtwork("print", blob, designId)),
      files.text
        ? files.text.then((blob) => uploadPublicArtwork("text", blob, designId))
        : Promise.resolve(null),
      thumbnail
        ? thumbnail.then((blob) => uploadPublicArtwork("thumbnail", blob, designId)).catch(() => null)
        : Promise.resolve(null),
    ]);
    const artwork: { front?: string; back?: string } = { [files.artworkSide]: artworkUrl };
    if (textUrl) artwork[files.textSide] = textUrl;
    return { artwork, thumbnailUrl };
  }

  function currentLine(design: {
    artwork: { front?: string; back?: string };
    thumbnailUrl: string | null;
  }): StudioLine {
    const active = units.find((unit) => unit.key === activeUnit);
    const unitKeys = active
      ? [
          active.key,
          ...pendingUnits
            .filter((unit) => unit.key !== active.key && unit.itemIndex === active.itemIndex)
            .slice(0, quantity - 1)
            .map((unit) => unit.key),
        ]
      : [];
    return {
      key: nextLineKey(),
      productId: product.id,
      productName: product.name,
      color: colorTitle ?? "",
      size: sizeTitle ?? "",
      quantity,
      artwork: design.artwork,
      thumbnailUrl: design.thumbnailUrl,
      label: active ? `Etsy item: ${active.label.replace(/ \(\d+ of \d+\)$/, "")}` : "",
      unitKeys,
    };
  }

  const canDesign = ready && !!variantId && !!sizeTitle;

  async function handleAddDesign() {
    if (!canDesign || adding) return;
    setAdding(true);
    setOrderError(null);
    try {
      const design = await uploadCurrentDesign();
      if (!design) return;
      const line = currentLine(design);
      setLines((prev) => [...prev, line]);
      const covered = new Set([...Array.from(coveredUnits), ...line.unitKeys]);
      focusUnit(units.find((unit) => !covered.has(unit.key)));
    } catch (err) {
      setOrderError((err as Error).message || "Could not add the design");
    } finally {
      setAdding(false);
    }
  }

  function handleRemoveLine(key: string) {
    setLines((prev) => prev.filter((line) => line.key !== key));
  }

  async function handleExport() {
    const files = buildPrintFileBlobs(printSources);
    if (!files) return;
    setExporting(true);
    setExportError(null);
    try {
      const base = `${exportBaseName(etsyOrderNumber)}-${product.slug}`;
      const jobs: Array<Promise<ExportedFile>> = [
        files.artwork.then((blob) => uploadStudioFile(blob, `${base}-${files.artworkSide}.png`)),
      ];
      if (files.text) {
        jobs.push(files.text.then((blob) => uploadStudioFile(blob, `${base}-${files.textSide}.png`)));
      }
      const carOnly = artworkHasExtras ? buildCarOnlyPrintBlob(printSources) : null;
      if (carOnly) {
        jobs.push(carOnly.then((blob) => uploadStudioFile(blob, `${base}-car-only.png`)));
      }
      setExported(await Promise.all(jobs));
    } catch (err) {
      setExportError((err as Error).message || "Export failed");
    } finally {
      setExporting(false);
    }
  }

  const missingShipping = SHIPPING_FIELDS.some(
    (field) => field.required && !shipping[field.key].trim()
  );
  const hasDesigns = lines.length > 0 || canDesign;
  const canSubmit =
    hasDesigns && !!etsyOrderNumber.trim() && !missingShipping && !submitting && !adding;

  async function handleSubmitOrder() {
    if (!canSubmit) return;
    const destination = draftOnly
      ? "a Printify order on hold (draft)"
      : "a Printify order and SEND IT TO PRODUCTION";
    const summary =
      lines.length > 0
        ? lines
            .map((line) => `• ${line.quantity} × ${line.productName} ${line.color} ${line.size}${line.label ? ` (${line.label})` : ""}`)
            .join("\n")
        : `• ${quantity} × ${product.name} ${colorTitle ?? ""} ${sizeTitle ?? ""}`;
    const pendingWarning =
      lines.length > 0 && pendingUnits.length > 0
        ? `\n\n${pendingUnits.length} Etsy item(s) have no design yet and will NOT be ordered.`
        : "";
    const confirmed = window.confirm(
      `Create Etsy order #${etsyOrderNumber.trim()}, shipped to ${shipping.name}:\n${summary}${pendingWarning}\n\nThis creates ${destination} unless PRINTIFY_DRY_RUN is on.`
    );
    if (!confirmed) return;

    setSubmitting(true);
    setOrderError(null);
    setOrderResult(null);
    try {
      let orderLines = lines;
      if (orderLines.length === 0) {
        const design = await uploadCurrentDesign();
        if (!design) return;
        orderLines = [currentLine(design)];
      }
      const res = await fetch("/api/admin/studio/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lines: orderLines.map((line) => ({
            productId: line.productId,
            size: line.size,
            color: line.color,
            quantity: line.quantity,
            artwork: line.artwork,
            thumbnailUrl: line.thumbnailUrl ?? undefined,
            label: line.label,
          })),
          etsyOrderNumber: etsyOrderNumber.trim(),
          email: email.trim(),
          notes: notes.trim(),
          draftOnly,
          shipping,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Order failed (${res.status})`);
      setOrderResult(json as OrderResult);
      setLines([]);
      setUnits([]);
      setActiveUnit(null);
    } catch (err) {
      setOrderError((err as Error).message || "Order failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-10">
      <div className="space-y-2">
        <EtsyOrderPicker onPick={handleImportEtsyOrder} />
        {importNote && <p className={styles.hint}>{importNote}</p>}
        {units.length > 1 && (
          <ul className="space-y-1.5 pt-1">
            {units.map((unit) => {
              const done = coveredUnits.has(unit.key);
              const active = unit.key === activeUnit;
              return (
                <li key={unit.key}>
                  <button
                    type="button"
                    onClick={() => focusUnit(unit)}
                    disabled={done}
                    className={`w-full border px-3 py-2 text-left font-body text-xs transition ${
                      active
                        ? "border-ignition bg-ignition/10 text-white"
                        : done
                          ? "border-border text-muted line-through"
                          : "border-border text-white hover:border-white/40"
                    }`}
                  >
                    {done ? "✓ " : active ? "▸ " : ""}
                    {unit.label}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label className={styles.label} htmlFor="studio-etsy-order">
          Etsy order #
        </label>
        <input
          id="studio-etsy-order"
          className={styles.input}
          placeholder="e.g. 3456789012"
          value={etsyOrderNumber}
          onChange={(e) => setEtsyOrderNumber(e.target.value)}
        />
        <p className={styles.hint}>Used to name exported files and to link the manual order.</p>
      </div>

      <section className="space-y-3">
        <h2 className="font-sub text-xs font-bold uppercase tracking-widest text-white">
          Export print files
        </h2>
        <p className={styles.hint}>
          Full-resolution print-area PNGs, stored privately. Links are signed on click.
        </p>
        <Button
          variant="outline"
          size="lg"
          className="w-full flex items-center justify-center gap-2 disabled:!opacity-35"
          onClick={handleExport}
          disabled={!ready || exporting}
        >
          <Download size={18} /> {exporting ? "EXPORTING..." : "EXPORT PRINT FILES"}
        </Button>
        {exportError && <p className="font-body text-xs text-redline">{exportError}</p>}
        {exported.length > 0 && (
          <ul className="space-y-1">
            {exported.map((file) => (
              <li key={file.url}>
                <a
                  href={file.url}
                  className="font-mono text-xs text-white underline underline-offset-2 hover:text-ignition"
                >
                  {file.filename}
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="font-sub text-xs font-bold uppercase tracking-widest text-white">
          Manual Etsy order
        </h2>
        <p className={styles.hint}>
          Current design: {quantity} × {product.name} · {colorTitle ?? "—"} · {sizeTitle ?? "—"}.
          Nothing is charged through Stripe.
        </p>
        <Button
          variant="outline"
          size="lg"
          className="w-full flex items-center justify-center gap-2 disabled:!opacity-35"
          onClick={handleAddDesign}
          disabled={!canDesign || adding || submitting}
        >
          <Plus size={18} /> {adding ? "ADDING..." : "ADD DESIGN TO ORDER"}
        </Button>
        {lines.length > 0 && (
          <div className="space-y-2">
            <p className={styles.label}>Designs in this order ({lines.length})</p>
            <ul className="space-y-2">
              {lines.map((line) => (
                <li
                  key={line.key}
                  className="flex items-center gap-3 border border-border bg-carbon p-2"
                >
                  {line.thumbnailUrl ? (
                    <Image
                      src={line.thumbnailUrl}
                      alt=""
                      width={48}
                      height={48}
                      unoptimized
                      className="h-12 w-12 object-cover"
                    />
                  ) : (
                    <span className="h-12 w-12 bg-void" />
                  )}
                  <span className="flex-1 font-body text-xs text-white">
                    {line.quantity} × {line.productName} · {line.color || "—"} · {line.size}
                    {line.label && <span className="block text-muted">{line.label}</span>}
                  </span>
                  <button
                    type="button"
                    aria-label="Remove design"
                    onClick={() => handleRemoveLine(line.key)}
                    className="p-1 text-muted hover:text-redline"
                  >
                    <X size={16} />
                  </button>
                </li>
              ))}
            </ul>
            {pendingUnits.length > 0 && (
              <p className={styles.hint}>
                {pendingUnits.length} Etsy item(s) still need a design. Switching product keeps
                this order.
              </p>
            )}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {SHIPPING_FIELDS.map((field) => (
            <div key={field.key} className="flex flex-col gap-1.5">
              <label className={styles.label} htmlFor={`studio-${field.key}`}>
                {field.label}
                {field.required ? " *" : ""}
              </label>
              <input
                id={`studio-${field.key}`}
                className={styles.input}
                value={shipping[field.key]}
                maxLength={field.key === "country" ? 2 : 200}
                onChange={(e) =>
                  setShipping((prev) => ({
                    ...prev,
                    [field.key]:
                      field.key === "country" ? e.target.value.toUpperCase() : e.target.value,
                  }))
                }
              />
            </div>
          ))}
          <div className="flex flex-col gap-1.5">
            <label className={styles.label} htmlFor="studio-email">
              Email (optional)
            </label>
            <input
              id="studio-email"
              type="email"
              className={styles.input}
              placeholder="info@motorelement.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={styles.label} htmlFor="studio-quantity">
              Quantity
            </label>
            <input
              id="studio-quantity"
              type="number"
              min={1}
              max={20}
              className={styles.input}
              value={quantity}
              onChange={(e) =>
                setQuantity(Math.min(20, Math.max(1, Number.parseInt(e.target.value, 10) || 1)))
              }
            />
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className={styles.label} htmlFor="studio-notes">
            Notes
          </label>
          <textarea
            id="studio-notes"
            className={styles.textarea}
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
        <label className="flex items-center gap-2 font-body text-sm text-white">
          <input
            type="checkbox"
            checked={draftOnly}
            onChange={(e) => setDraftOnly(e.target.checked)}
          />
          Printify draft only (approve in Printify before it prints)
        </label>
        <Button
          variant="success"
          size="lg"
          className="w-full flex items-center justify-center gap-2 disabled:!opacity-35"
          onClick={handleSubmitOrder}
          disabled={!canSubmit}
        >
          <Send size={18} />{" "}
          {submitting
            ? "CREATING ORDER..."
            : lines.length > 1
              ? `CREATE ETSY ORDER (${lines.length} DESIGNS)`
              : "CREATE ETSY ORDER"}
        </Button>
        {!hasDesigns && (
          <p className={styles.hint}>Create or upload an illustration and pick a variant first.</p>
        )}
        {orderError && <p className="font-body text-xs text-redline">{orderError}</p>}
        {orderResult && (
          <div className="border border-border bg-carbon p-4 font-mono text-xs text-white space-y-1">
            <p>Order {orderResult.orderId}</p>
            <p>Status: {orderResult.status} · Fulfillment: {orderResult.outcome}</p>
            {orderResult.outcome === "dry_run" && <p>PRINTIFY_DRY_RUN is on; nothing was sent to Printify.</p>}
            {orderResult.printifyOrderId && <p>Printify order: {orderResult.printifyOrderId}</p>}
            {orderResult.printifyOrderId && orderResult.draftOnly && (
              <p>Draft only: approve it in Printify to print.</p>
            )}
            {orderResult.sentToProduction && <p>Sent to production.</p>}
            {orderResult.productionError && (
              <p className="text-redline">Send to production failed: {orderResult.productionError}</p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
