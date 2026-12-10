"use client";

import { useState } from "react";
import { Download, Send } from "lucide-react";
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

async function uploadPublicArtwork(kind: "print" | "thumbnail", blob: Blob): Promise<string> {
  const target = await directUpload(
    STUDIO_UPLOAD_ENDPOINT,
    { kind },
    blob,
    kind === "thumbnail" ? "image/jpeg" : "image/png"
  );
  if (!target.publicUrl) throw new Error("Upload failed: no public URL");
  return target.publicUrl;
}

export default function StudioActions({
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
  const [etsyOrderNumber, setEtsyOrderNumber] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState<ExportedFile[]>([]);
  const [exportError, setExportError] = useState<string | null>(null);

  const [shipping, setShipping] = useState<ShippingForm>(EMPTY_SHIPPING);
  const [email, setEmail] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState("");
  const [draftOnly, setDraftOnly] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [orderResult, setOrderResult] = useState<OrderResult | null>(null);
  const [importNote, setImportNote] = useState<string | null>(null);

  function handleImportEtsyOrder(order: EtsyOrder) {
    setEtsyOrderNumber(order.receiptId);
    setShipping({ ...EMPTY_SHIPPING, ...order.shipping, country: order.shipping.country || "US" });
    setEmail(order.email);
    const item = order.items[0];
    setQuantity(Math.min(20, Math.max(1, item?.quantity ?? 1)));
    const noteLines = order.items.map((it) => {
      const variant = it.variations.map((v) => v.value).join(" / ");
      const personal = it.personalization ? ` · Personalisation: "${it.personalization}"` : "";
      return `${it.quantity} × ${it.title}${variant ? ` · ${variant}` : ""}${personal}`;
    });
    if (order.buyerMessage) noteLines.push(`Buyer note: ${order.buyerMessage}`);
    setNotes(noteLines.join("\n").slice(0, 1000));
    const tokens = (item?.variations ?? []).flatMap((v) => [v.value, ...v.value.split(/[\/,]/)]);
    const matched = selectOptionsByTitle(tokens);
    const missing = [
      !matched.color && "colour",
      !matched.size && "size",
    ].filter(Boolean);
    const extraItems = order.items.length > 1 ? ` This order has ${order.items.length} items; only the first is prefilled.` : "";
    setImportNote(
      `Filled from Etsy #${order.receiptId}.${missing.length ? ` Check the ${missing.join(" and ")}: no exact match for "${item?.variations.map((v) => v.value).join(" / ") || "no variation"}".` : ""}${extraItems} Etsy doesn't share phone numbers.`
    );
    setOrderResult(null);
    setOrderError(null);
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
  const canSubmit =
    ready && !!variantId && !!sizeTitle && !!etsyOrderNumber.trim() && !missingShipping && !submitting;

  async function handleSubmitOrder() {
    if (!canSubmit || !sizeTitle) return;
    const destination = draftOnly
      ? "a Printify order on hold (draft)"
      : "a Printify order and SEND IT TO PRODUCTION";
    const confirmed = window.confirm(
      `Create Etsy order #${etsyOrderNumber.trim()}: ${quantity} × ${product.name} ${colorTitle ?? ""} ${sizeTitle}, shipped to ${shipping.name}.\n\nThis creates ${destination} unless PRINTIFY_DRY_RUN is on.`
    );
    if (!confirmed) return;

    const files = buildPrintFileBlobs(printSources);
    if (!files) return;
    setSubmitting(true);
    setOrderError(null);
    setOrderResult(null);
    try {
      const thumbnail = buildThumbnail();
      const [artworkUrl, textUrl, thumbnailUrl] = await Promise.all([
        files.artwork.then((blob) => uploadPublicArtwork("print", blob)),
        files.text
          ? files.text.then((blob) => uploadPublicArtwork("print", blob))
          : Promise.resolve(null),
        thumbnail
          ? thumbnail
              .then((blob) => uploadPublicArtwork("thumbnail", blob))
              .catch(() => null)
          : Promise.resolve(null),
      ]);
      const artwork: { front?: string; back?: string } = { [files.artworkSide]: artworkUrl };
      if (textUrl) artwork[files.textSide] = textUrl;

      const res = await fetch("/api/admin/studio/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: product.id,
          size: sizeTitle,
          color: colorTitle ?? "",
          quantity,
          artwork,
          thumbnailUrl: thumbnailUrl ?? undefined,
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
          {quantity} × {product.name} · {colorTitle ?? "—"} · {sizeTitle ?? "—"}. Nothing is charged
          through Stripe.
        </p>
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
          <Send size={18} /> {submitting ? "CREATING ORDER..." : "CREATE ETSY ORDER"}
        </Button>
        {!ready && (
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
