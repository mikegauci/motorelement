import { catalogSlug, storefrontSlug } from "@/lib/shop/productSlugs";
import { storefrontName } from "@/lib/shop/productNames";
import { createClient } from "@/lib/supabase/server";
import { createPublicClient } from "@/lib/supabase/public";
import { requireServiceClient } from "@/lib/supabase/storage";
import { orIlike, type ListParams, type ListResult } from "@/lib/admin/list";
import type {
  Product,
  ProductType,
  ProductVisibility,
} from "@/types/product";
import type { QueryResult } from "./types";

export interface ProductRow {
  id: string;
  slug: string;
  name: string;
  type: string;
  base_price: number;
  printify_blueprint_id: string;
  active: boolean;
  visibility: string;
  thumbnail_url: string | null;
  description: string | null;
  sort_order: number;
  printify_synced_at: string | null;
  etsy_listing_ids?: string[] | null;
}

export function toProduct(row: ProductRow): Product {
  return {
    id: row.id,
    slug: storefrontSlug(row.slug),
    name: storefrontName(row.name),
    type: row.type as ProductType,
    basePrice: row.base_price,
    printifyBlueprintId: row.printify_blueprint_id,
    active: row.active,
    visibility: row.visibility as ProductVisibility,
    thumbnailUrl: row.thumbnail_url,
    description: row.description,
    sortOrder: row.sort_order,
    printifySyncedAt: row.printify_synced_at,
    etsyListingIds: row.etsy_listing_ids ?? [],
  };
}

export const PRODUCT_SORTABLE = ["sort_order", "name", "base_price", "type"] as const;

export async function listProducts(
  params: ListParams<"type" | "visibility" | "status">
): Promise<QueryResult<ListResult<Product>>> {
  const supabase = await createClient();
  let query = supabase.from("products").select("*", { count: "exact" });

  const search = params.q ? orIlike(["name", "slug"], catalogSlug(params.q.toLowerCase())) : null;
  if (search) query = query.or(search);
  if (params.filters.type) query = query.eq("type", params.filters.type);
  if (params.filters.visibility) {
    query = query.eq("visibility", params.filters.visibility);
  }
  if (params.filters.status) {
    query = query.eq("active", params.filters.status === "active");
  }

  const { data, error, count } = await query
    .order(params.sort.column, { ascending: params.sort.ascending })
    .order("name")
    .order("id")
    .range(params.from, params.to);

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: { rows: data.map(toProduct), total: count ?? 0 }, error: null };
}

export async function getAllProducts(): Promise<QueryResult<Product[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .order("sort_order")
    .order("name");

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: data.map(toProduct), error: null };
}

export async function getProductForAdmin(
  id: string
): Promise<QueryResult<Product>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    return { data: null, error: error.message };
  }
  if (!data) {
    return { data: null, error: "Product not found." };
  }

  return { data: toProduct(data), error: null };
}

export async function createProduct(input: {
  name: string;
  slug: string;
  type: ProductType;
  printifyProductId: string;
}): Promise<QueryResult<Product>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .insert({
      name: input.name,
      slug: input.slug,
      type: input.type,
      printify_blueprint_id: input.printifyProductId,
      base_price: 0,
      active: false,
      visibility: "hidden",
      sort_order: 10,
    })
    .select("*")
    .single();

  if (error) {
    return {
      data: null,
      error: error.code === "23505" ? "That slug is already used." : error.message,
    };
  }

  return { data: toProduct(data), error: null };
}

export async function updateProduct(
  id: string,
  input: {
    name: string;
    slug: string;
    type: ProductType;
    visibility: ProductVisibility;
    description: string | null;
    sortOrder: number;
    etsyListingIds: string[];
  }
): Promise<QueryResult<Product>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .update({
      name: input.name,
      slug: input.slug,
      type: input.type,
      visibility: input.visibility,
      description: input.description,
      sort_order: input.sortOrder,
      etsy_listing_ids: input.etsyListingIds,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (error) {
    return {
      data: null,
      error: error.code === "23505" ? "That slug is already used." : error.message,
    };
  }
  if (!data) {
    return { data: null, error: "Product not found." };
  }

  return { data: toProduct(data), error: null };
}

export async function setProductThumbnail(
  id: string,
  thumbnailUrl: string | null
): Promise<QueryResult<Product>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .update({ thumbnail_url: thumbnailUrl, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (error) {
    return { data: null, error: error.message };
  }
  if (!data) {
    return { data: null, error: "Product not found." };
  }

  return { data: toProduct(data), error: null };
}

export async function setProductActive(
  id: string,
  active: boolean
): Promise<QueryResult<Product>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .update({ active, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (error) {
    return { data: null, error: error.message };
  }
  if (!data) {
    return { data: null, error: "Product not found." };
  }

  return { data: toProduct(data), error: null };
}

const toStorefrontProduct = toProduct;

export async function getActiveProducts(): Promise<QueryResult<Product[]>> {
  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("active", true)
    .eq("visibility", "public")
    .order("sort_order")
    .order("name");

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: data.map(toStorefrontProduct), error: null };
}

export async function getProductById(
  id: string
): Promise<QueryResult<Product>> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("id", id)
    .single();

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: toProduct(data), error: null };
}

export async function getProductBySlug(
  slug: string
): Promise<QueryResult<Product>> {
  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("slug", catalogSlug(slug))
    .eq("active", true)
    .eq("visibility", "public")
    .single();

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: toStorefrontProduct(data), error: null };
}

export async function getProductsByIds(
  ids: string[]
): Promise<QueryResult<Product[]>> {
  if (ids.length === 0) return { data: [], error: null };
  const supabase = requireServiceClient();
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .in("id", ids);

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: data.map(toProduct), error: null };
}

export async function getStorefrontProductsByIds(
  ids: string[]
): Promise<QueryResult<Product[]>> {
  if (ids.length === 0) return { data: [], error: null };
  const supabase = requireServiceClient();
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .in("id", ids);

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: data.map(toStorefrontProduct), error: null };
}
