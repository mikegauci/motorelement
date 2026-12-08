import { createClient } from "@/lib/supabase/server";
import { createPublicClient } from "@/lib/supabase/public";
import { requireServiceClient } from "@/lib/supabase/storage";
import type {
  PrintAreaPlacement,
  PrintAreaPosition,
  ProductImage,
  ProductVariant,
} from "@/types/product";
import type { QueryResult } from "./types";

interface VariantRow {
  id: string;
  product_id: string;
  printify_product_id: string;
  printify_variant_id: number;
  title: string;
  color: string | null;
  color_hex: string | null;
  size: string;
  price: number;
  cost: number | null;
  enabled: boolean;
  available: boolean;
  printify_removed: boolean;
  sort_order: number;
  synced_at: string | null;
}

interface ImageRow {
  id: string;
  product_id: string;
  url: string;
  storage_path: string | null;
  alt: string;
  color: string | null;
  sort_order: number;
}

interface PrintAreaRow {
  id: string;
  product_id: string;
  position: string;
  color: string | null;
  x: number | string;
  y: number | string;
  scale: number | string;
  angle: number | string;
}

function toVariant(row: VariantRow): ProductVariant {
  return {
    id: row.id,
    productId: row.product_id,
    printifyProductId: row.printify_product_id,
    printifyVariantId: Number(row.printify_variant_id),
    title: row.title,
    color: row.color,
    colorHex: row.color_hex,
    size: row.size,
    price: row.price,
    cost: row.cost,
    enabled: row.enabled,
    available: row.available,
    printifyRemoved: row.printify_removed,
    sortOrder: row.sort_order,
    syncedAt: row.synced_at,
  };
}

function toImage(row: ImageRow): ProductImage {
  return {
    id: row.id,
    productId: row.product_id,
    url: row.url,
    storagePath: row.storage_path,
    alt: row.alt,
    color: row.color,
    sortOrder: row.sort_order,
  };
}

function toPrintArea(row: PrintAreaRow): PrintAreaPlacement {
  return {
    id: row.id,
    productId: row.product_id,
    position: row.position as PrintAreaPosition,
    color: row.color,
    x: Number(row.x),
    y: Number(row.y),
    scale: Number(row.scale),
    angle: Number(row.angle),
  };
}

export function isPurchasable(variant: ProductVariant) {
  return variant.enabled && variant.available && !variant.printifyRemoved;
}

export function optionKey(value: string | null | undefined) {
  return (value ?? "").toLowerCase().replace(/[\s_-]+/g, " ").trim();
}

export async function getStorefrontVariants(
  productId: string
): Promise<QueryResult<ProductVariant[]>> {
  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from("product_variants")
    .select("*")
    .eq("product_id", productId)
    .order("sort_order")
    .order("size");

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: data.map(toVariant), error: null };
}

export async function getAdminVariants(
  productId: string
): Promise<QueryResult<ProductVariant[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("product_variants")
    .select("*")
    .eq("product_id", productId)
    .order("sort_order")
    .order("size");

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: data.map(toVariant), error: null };
}

export async function findCheckoutVariant(
  productId: string,
  size: string,
  color: string
): Promise<QueryResult<ProductVariant>> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase
    .from("product_variants")
    .select("*")
    .eq("product_id", productId)
    .ilike("size", size.replace(/[%_\\]/g, ""));

  if (error) {
    return { data: null, error: error.message };
  }

  const wanted = optionKey(color);
  const match = (data as VariantRow[])
    .map(toVariant)
    .find((variant) => optionKey(variant.color) === wanted);
  return match ? { data: match, error: null } : { data: null, error: "Variant not found." };
}

export async function updateVariant(
  id: string,
  input: { price: number; enabled: boolean }
): Promise<QueryResult<ProductVariant>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("product_variants")
    .update({
      price: input.price,
      enabled: input.enabled,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (error) {
    return { data: null, error: error.message };
  }
  if (!data) {
    return { data: null, error: "Variant not found." };
  }

  return { data: toVariant(data), error: null };
}

export async function getStorefrontImages(
  productId: string
): Promise<QueryResult<ProductImage[]>> {
  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from("product_images")
    .select("*")
    .eq("product_id", productId)
    .order("sort_order")
    .order("created_at");

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: data.map(toImage), error: null };
}

export async function getAdminImages(
  productId: string
): Promise<QueryResult<ProductImage[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("product_images")
    .select("*")
    .eq("product_id", productId)
    .order("sort_order")
    .order("created_at");

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: data.map(toImage), error: null };
}

export async function addProductImage(input: {
  productId: string;
  url: string;
  storagePath: string;
  alt: string;
}): Promise<QueryResult<ProductImage>> {
  const supabase = await createClient();
  const { data: last } = await supabase
    .from("product_images")
    .select("sort_order")
    .eq("product_id", input.productId)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data, error } = await supabase
    .from("product_images")
    .insert({
      product_id: input.productId,
      url: input.url,
      storage_path: input.storagePath,
      alt: input.alt,
      sort_order: (last?.sort_order ?? -1) + 1,
    })
    .select("*")
    .single();

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: toImage(data), error: null };
}

export async function deleteProductImage(
  id: string
): Promise<QueryResult<ProductImage>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("product_images")
    .delete()
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (error) {
    return { data: null, error: error.message };
  }
  if (!data) {
    return { data: null, error: "Image not found." };
  }

  const image = toImage(data);
  if (image.storagePath) {
    const { error: storageError } = await requireServiceClient()
      .storage.from("product-images")
      .remove([image.storagePath]);
    if (storageError) {
      console.error("[deleteProductImage] storage cleanup failed", storageError);
    }
  }
  return { data: image, error: null };
}

export async function reorderProductImages(
  productId: string,
  orderedIds: string[]
): Promise<QueryResult<number>> {
  const supabase = await createClient();
  const results = await Promise.all(
    orderedIds.map((id, index) =>
      supabase
        .from("product_images")
        .update({ sort_order: index })
        .eq("id", id)
        .eq("product_id", productId)
    )
  );
  const failed = results.find((result) => result.error);
  if (failed?.error) {
    return { data: null, error: failed.error.message };
  }
  return { data: orderedIds.length, error: null };
}

export async function getAdminPrintAreas(
  productId: string
): Promise<QueryResult<PrintAreaPlacement[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("print_areas")
    .select("*")
    .eq("product_id", productId)
    .order("position")
    .order("color", { nullsFirst: true });

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: data.map(toPrintArea), error: null };
}

export async function getFulfillmentPrintAreas(
  productId: string
): Promise<QueryResult<PrintAreaPlacement[]>> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase
    .from("print_areas")
    .select("*")
    .eq("product_id", productId);

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: (data as PrintAreaRow[]).map(toPrintArea), error: null };
}

export async function savePrintArea(input: {
  id?: string;
  productId: string;
  position: PrintAreaPosition;
  color: string | null;
  x: number;
  y: number;
  scale: number;
  angle: number;
}): Promise<QueryResult<PrintAreaPlacement>> {
  const supabase = await createClient();
  const values = {
    product_id: input.productId,
    position: input.position,
    color: input.color,
    x: input.x,
    y: input.y,
    scale: input.scale,
    angle: input.angle,
    updated_at: new Date().toISOString(),
  };
  const query = input.id
    ? supabase
        .from("print_areas")
        .update(values)
        .eq("id", input.id)
        .eq("product_id", input.productId)
        .select("*")
        .maybeSingle()
    : supabase.from("print_areas").insert(values).select("*").maybeSingle();
  const { data, error } = await query;

  if (error) {
    return {
      data: null,
      error:
        error.code === "23505"
          ? "That side already has a placement for this color."
          : error.message,
    };
  }
  if (!data) {
    return { data: null, error: "Placement not found." };
  }

  return { data: toPrintArea(data), error: null };
}

export async function deletePrintArea(
  id: string
): Promise<QueryResult<PrintAreaPlacement>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("print_areas")
    .delete()
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (error) {
    return { data: null, error: error.message };
  }
  if (!data) {
    return { data: null, error: "Placement not found." };
  }

  return { data: toPrintArea(data), error: null };
}
