import { printifyFetch, shopPath } from "@/lib/printify/client";
import { createClient } from "@/lib/supabase/server";
import { optionKey } from "@/lib/supabase/queries/catalog";
import type { Product, ProductVariant } from "@/types/product";

interface PrintifyVariant {
  id: number;
  title: string;
  price: number;
  cost?: number;
  is_enabled: boolean;
  is_available: boolean;
  options: number[];
}

interface PrintifyOptionValue {
  id: number;
  title: string;
  colors?: string[];
}

interface PrintifyOption {
  name: string;
  type: string;
  values: PrintifyOptionValue[];
}

interface PrintifyProduct {
  id: string;
  title: string;
  variants: PrintifyVariant[];
  options: PrintifyOption[];
}

export interface SyncSummary {
  updated: number;
  added: number;
  removed: number;
  skipped: number;
}

const HEX_PATTERN = /^#[0-9a-fA-F]{6}$/;

function isColorsOption(option: PrintifyOption) {
  const name = option.name.toLowerCase();
  return option.type === "color" || name.includes("color");
}

function isSizesOption(option: PrintifyOption) {
  const name = option.name.toLowerCase();
  return option.type === "size" || name.includes("size");
}

function describeVariant(product: PrintifyProduct, variant: PrintifyVariant) {
  const colorsOption = product.options.find(isColorsOption);
  const sizesOption = product.options.find(isSizesOption);
  const colorIndex = colorsOption?.values.findIndex((v) => variant.options.includes(v.id)) ?? -1;
  const sizeIndex = sizesOption?.values.findIndex((v) => variant.options.includes(v.id)) ?? -1;
  const color = colorIndex >= 0 ? colorsOption!.values[colorIndex] : null;
  const size = sizeIndex >= 0 ? sizesOption!.values[sizeIndex] : null;
  const hex = color?.colors?.[0];
  return {
    color: color?.title ?? null,
    colorHex: hex && HEX_PATTERN.test(hex) ? hex : null,
    size: size?.title ?? variant.title,
    colorIndex: Math.max(colorIndex, 0),
    sizeIndex: Math.max(sizeIndex, 0),
  };
}

async function fetchPrintifyProduct(printifyProductId: string) {
  try {
    return await printifyFetch<PrintifyProduct>(
      shopPath(`/products/${encodeURIComponent(printifyProductId)}.json`)
    );
  } catch (error) {
    if (error instanceof Error && error.message.includes("Printify API 404")) {
      return null;
    }
    throw error;
  }
}

function inheritedColor(variants: ProductVariant[]) {
  const colors = new Set(variants.map((variant) => variant.color).filter(Boolean));
  if (colors.size !== 1) return { color: null, colorHex: null };
  const sample = variants.find((variant) => variant.color);
  return { color: sample?.color ?? null, colorHex: sample?.colorHex ?? null };
}

export async function syncProductFromPrintify(
  product: Product,
  existing: ProductVariant[]
): Promise<SyncSummary> {
  const supabase = await createClient();
  const now = new Date().toISOString();
  const summary: SyncSummary = { updated: 0, added: 0, removed: 0, skipped: 0 };
  const printifyIds = Array.from(
    new Set([product.printifyBlueprintId, ...existing.map((v) => v.printifyProductId)])
  );
  const takenOptions = new Set(
    existing.map((variant) => `${optionKey(variant.color)}|${optionKey(variant.size)}`)
  );
  const sizePrices = new Map(existing.map((variant) => [optionKey(variant.size), variant.price]));

  for (const printifyProductId of printifyIds) {
    const local = existing.filter((v) => v.printifyProductId === printifyProductId);
    const remote = await fetchPrintifyProduct(printifyProductId);

    if (!remote) {
      for (const variant of local.filter((v) => !v.printifyRemoved)) {
        const { error } = await supabase
          .from("product_variants")
          .update({ printify_removed: true, synced_at: now, updated_at: now })
          .eq("id", variant.id);
        if (error) throw new Error(error.message);
        summary.removed += 1;
      }
      continue;
    }

    const remoteById = new Map(remote.variants.map((variant) => [variant.id, variant]));
    const fallback = inheritedColor(local);

    for (const variant of local) {
      const match = remoteById.get(variant.printifyVariantId);
      if (!match) {
        if (!variant.printifyRemoved) {
          const { error } = await supabase
            .from("product_variants")
            .update({ printify_removed: true, synced_at: now, updated_at: now })
            .eq("id", variant.id);
          if (error) throw new Error(error.message);
          summary.removed += 1;
        }
        continue;
      }
      const details = describeVariant(remote, match);
      const { error } = await supabase
        .from("product_variants")
        .update({
          title: match.title,
          cost: Number.isInteger(match.cost) ? match.cost : variant.cost,
          available: match.is_enabled && match.is_available,
          printify_removed: false,
          ...(details.color ? { color: details.color } : {}),
          ...(details.colorHex ? { color_hex: details.colorHex } : {}),
          synced_at: now,
          updated_at: now,
        })
        .eq("id", variant.id);
      if (error) throw new Error(error.message);
      summary.updated += 1;
    }

    const known = new Set(local.map((variant) => variant.printifyVariantId));
    const additions = remote.variants
      .filter((variant) => variant.is_enabled && !known.has(variant.id))
      .map((variant) => {
        const details = describeVariant(remote, variant);
        const color = details.color ?? fallback.color;
        return {
          product_id: product.id,
          printify_product_id: printifyProductId,
          printify_variant_id: variant.id,
          title: variant.title,
          color,
          color_hex: details.colorHex ?? (details.color ? null : fallback.colorHex),
          size: details.size,
          price: sizePrices.get(optionKey(details.size)) ?? Math.max(variant.price, variant.cost ?? 0),
          cost: Number.isInteger(variant.cost) ? variant.cost! : null,
          enabled: false,
          available: variant.is_available,
          sort_order: details.colorIndex * 100 + details.sizeIndex,
          synced_at: now,
        };
      })
      .filter((row) => {
        const key = `${optionKey(row.color)}|${optionKey(row.size)}`;
        if (takenOptions.has(key)) {
          summary.skipped += 1;
          return false;
        }
        takenOptions.add(key);
        return true;
      });

    if (additions.length > 0) {
      const { error } = await supabase.from("product_variants").insert(additions);
      if (error) throw new Error(error.message);
      summary.added += additions.length;
    }
  }

  const { error } = await supabase
    .from("products")
    .update({ printify_synced_at: now })
    .eq("id", product.id);
  if (error) throw new Error(error.message);

  return summary;
}
