import { createClient } from "@/lib/supabase/server";
import { createPublicClient } from "@/lib/supabase/public";
import { requireServiceClient } from "@/lib/supabase/storage";
import type {
  Product,
  ProductType,
  ProductVisibility,
} from "@/types/product";
import type { QueryResult } from "./types";

function toProduct(row: {
  id: string;
  slug: string;
  name: string;
  type: string;
  base_price: number;
  printify_blueprint_id: string;
  active: boolean;
  visibility: string;
  thumbnail_url: string | null;
}): Product {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    type: row.type as ProductType,
    basePrice: row.base_price,
    printifyBlueprintId: row.printify_blueprint_id,
    active: row.active,
    visibility: row.visibility as ProductVisibility,
    thumbnailUrl: row.thumbnail_url,
  };
}

export async function getAllProducts(): Promise<QueryResult<Product[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .order("name");

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: data.map(toProduct), error: null };
}

export async function setProductActive(
  id: string,
  active: boolean
): Promise<QueryResult<Product>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .update({ active })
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

export async function getActiveProducts(): Promise<QueryResult<Product[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("active", true)
    .eq("visibility", "public")
    .order("name");

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: data.map(toProduct), error: null };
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
    .eq("slug", slug)
    .eq("active", true)
    .eq("visibility", "public")
    .single();

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: toProduct(data), error: null };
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
