import { createClient } from "@/lib/supabase/server";
import { createPublicClient } from "@/lib/supabase/public";
import { requireServiceClient } from "@/lib/supabase/storage";
import { unitsLeft } from "@/lib/drops/phase";
import { toProduct, type ProductRow } from "./products";
import type { DropStock, ProductDrop, StorefrontDrop } from "@/types/drop";
import type { Product } from "@/types/product";
import type { QueryResult } from "./types";

interface DropRow {
  product_id: string;
  source_product_id: string | null;
  available_from: string;
  available_until: string;
  stock_cap: number | null;
  background_url: string;
  background_label: string;
}

function toDrop(row: DropRow): ProductDrop {
  return {
    productId: row.product_id,
    sourceProductId: row.source_product_id,
    availableFrom: row.available_from,
    availableUntil: row.available_until,
    stockCap: row.stock_cap,
    backgroundUrl: row.background_url,
    backgroundLabel: row.background_label,
  };
}

export async function getStorefrontDrop(
  productId: string
): Promise<QueryResult<ProductDrop | null>> {
  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from("product_drops")
    .select("*")
    .eq("product_id", productId)
    .maybeSingle();

  if (error) return { data: null, error: error.message };
  return { data: data ? toDrop(data) : null, error: null };
}

export async function getStorefrontDrops(): Promise<QueryResult<StorefrontDrop[]>> {
  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from("product_drops")
    .select("*, product:products!product_drops_product_id_fkey(*)")
    .gt("available_until", new Date().toISOString())
    .order("available_from");

  if (error) return { data: null, error: error.message };
  return {
    data: data
      .filter((row) => row.product)
      .map((row) => ({
        drop: toDrop(row),
        product: toProduct(row.product as unknown as ProductRow),
      })),
    error: null,
  };
}

export async function getDropProductIds(): Promise<QueryResult<Set<string>>> {
  const supabase = createPublicClient();
  const { data, error } = await supabase.from("product_drops").select("product_id");
  if (error) return { data: null, error: error.message };
  return { data: new Set(data.map((row) => row.product_id)), error: null };
}

export async function getDropsByProductIds(
  ids: string[]
): Promise<QueryResult<Map<string, ProductDrop>>> {
  if (ids.length === 0) return { data: new Map(), error: null };
  const supabase = requireServiceClient();
  const { data, error } = await supabase
    .from("product_drops")
    .select("*")
    .in("product_id", ids);

  if (error) return { data: null, error: error.message };
  return {
    data: new Map((data as DropRow[]).map((row) => [row.product_id, toDrop(row)])),
    error: null,
  };
}

export async function getDropStock(
  drops: Pick<ProductDrop, "productId" | "stockCap">[],
  { includePending = true }: { includePending?: boolean } = {}
): Promise<QueryResult<Map<string, DropStock>>> {
  if (drops.length === 0) return { data: new Map(), error: null };
  const supabase = createPublicClient();
  const { data, error } = await supabase.rpc("drop_units_taken", {
    p_product_ids: drops.map((drop) => drop.productId),
    p_include_pending: includePending,
  });

  if (error) return { data: null, error: error.message };
  const taken = new Map(data.map((row) => [row.product_id, Number(row.taken)]));
  return {
    data: new Map(
      drops.map((drop) => {
        const units = taken.get(drop.productId) ?? 0;
        return [
          drop.productId,
          {
            productId: drop.productId,
            stockCap: drop.stockCap,
            taken: units,
            left: unitsLeft(drop.stockCap, units),
          },
        ];
      })
    ),
    error: null,
  };
}

export async function claimDropStock(
  orderId: string
): Promise<QueryResult<{ productId: string; stockCap: number; taken: number }[]>> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase.rpc("claim_drop_stock", { p_order_id: orderId });
  if (error) return { data: null, error: error.message };
  return {
    data: (data as { product_id: string; stock_cap: number; taken: number }[]).map((row) => ({
      productId: row.product_id,
      stockCap: row.stock_cap,
      taken: Number(row.taken),
    })),
    error: null,
  };
}

export async function getAdminDrop(
  productId: string
): Promise<QueryResult<ProductDrop | null>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("product_drops")
    .select("*")
    .eq("product_id", productId)
    .maybeSingle();

  if (error) return { data: null, error: error.message };
  return { data: data ? toDrop(data) : null, error: null };
}

export async function getAdminDropProductIds(
  productIds: string[]
): Promise<QueryResult<Set<string>>> {
  if (productIds.length === 0) return { data: new Set(), error: null };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("product_drops")
    .select("product_id")
    .in("product_id", productIds);

  if (error) return { data: null, error: error.message };
  return { data: new Set(data.map((row) => row.product_id)), error: null };
}

export async function saveDrop(input: {
  productId: string;
  availableFrom: string;
  availableUntil: string;
  stockCap: number | null;
  backgroundUrl: string;
  backgroundLabel: string;
}): Promise<QueryResult<ProductDrop>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("product_drops")
    .update({
      available_from: input.availableFrom,
      available_until: input.availableUntil,
      stock_cap: input.stockCap,
      background_url: input.backgroundUrl,
      background_label: input.backgroundLabel,
      updated_at: new Date().toISOString(),
    })
    .eq("product_id", input.productId)
    .select("*")
    .maybeSingle();

  if (error) return { data: null, error: error.message };
  if (!data) return { data: null, error: "Drop not found." };
  return { data: toDrop(data), error: null };
}

export async function createDropFromProduct(input: {
  source: Product;
  name: string;
  slug: string;
  availableFrom: string;
  availableUntil: string;
  stockCap: number | null;
  backgroundUrl: string;
  backgroundLabel: string;
}): Promise<QueryResult<Product>> {
  const supabase = await createClient();
  const { source } = input;

  const { data: created, error: productError } = await supabase
    .from("products")
    .insert({
      name: input.name,
      slug: input.slug,
      type: source.type,
      printify_blueprint_id: source.printifyBlueprintId,
      base_price: source.basePrice,
      description: source.description,
      thumbnail_url: source.thumbnailUrl,
      printify_synced_at: source.printifySyncedAt,
      active: false,
      visibility: "hidden",
      sort_order: source.sortOrder,
    })
    .select("*")
    .single();

  if (productError) {
    return {
      data: null,
      error: productError.code === "23505" ? "That slug is already used." : productError.message,
    };
  }

  const fail = async (message: string): Promise<QueryResult<Product>> => {
    await supabase.from("product_drops").delete().eq("product_id", created.id);
    await supabase.from("product_images").delete().eq("product_id", created.id);
    await supabase.from("print_areas").delete().eq("product_id", created.id);
    await supabase.from("product_variants").delete().eq("product_id", created.id);
    await supabase.from("products").delete().eq("id", created.id);
    return { data: null, error: message };
  };

  const [variants, printAreas, images] = await Promise.all([
    supabase.from("product_variants").select("*").eq("product_id", source.id),
    supabase.from("print_areas").select("*").eq("product_id", source.id),
    supabase.from("product_images").select("*").eq("product_id", source.id),
  ]);
  if (variants.error || printAreas.error || images.error) {
    return fail(
      variants.error?.message ?? printAreas.error?.message ?? images.error?.message ?? "Copy failed."
    );
  }

  if (variants.data.length > 0) {
    const { error } = await supabase.from("product_variants").insert(
      variants.data.map((variant) => ({
        product_id: created.id,
        printify_product_id: variant.printify_product_id,
        printify_variant_id: variant.printify_variant_id,
        title: variant.title,
        color: variant.color,
        color_hex: variant.color_hex,
        size: variant.size,
        price: variant.price,
        cost: variant.cost,
        enabled: variant.enabled,
        available: variant.available,
        printify_removed: variant.printify_removed,
        sort_order: variant.sort_order,
        synced_at: variant.synced_at,
      }))
    );
    if (error) return fail(error.message);
  }

  if (printAreas.data.length > 0) {
    const { error } = await supabase.from("print_areas").insert(
      printAreas.data.map((area) => ({
        product_id: created.id,
        position: area.position,
        color: area.color,
        x: area.x,
        y: area.y,
        scale: area.scale,
        angle: area.angle,
      }))
    );
    if (error) return fail(error.message);
  }

  if (images.data.length > 0) {
    const { error } = await supabase.from("product_images").insert(
      images.data.map((image) => ({
        product_id: created.id,
        url: image.url,
        storage_path: null,
        alt: image.alt,
        color: image.color,
        sort_order: image.sort_order,
      }))
    );
    if (error) return fail(error.message);
  }

  const { error: dropError } = await supabase.from("product_drops").insert({
    product_id: created.id,
    source_product_id: source.id,
    available_from: input.availableFrom,
    available_until: input.availableUntil,
    stock_cap: input.stockCap,
    background_url: input.backgroundUrl,
    background_label: input.backgroundLabel,
  });
  if (dropError) return fail(dropError.message);

  const { data: refreshed } = await supabase
    .from("products")
    .select("*")
    .eq("id", created.id)
    .single();

  return { data: toProduct(refreshed ?? created), error: null };
}
