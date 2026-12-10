import { createClient } from "@/lib/supabase/server";
import { buildPublicUrl, requireServiceClient } from "@/lib/supabase/storage";
import type { ListParams, ListResult } from "@/lib/admin/list";
import { parseCarTags, type CarTags } from "@/lib/shop/recommendations";

export type GenerationKind = "car" | "background";

export const GENERATION_KINDS: GenerationKind[] = ["car", "background"];

export const GENERATION_SORTABLE = ["created_at"] as const;

export const GENERATION_BUCKETS = {
  car: { bucket: "car-images" },
  background: { bucket: "backgrounds" },
} as const;

export interface GenerationOrderLink {
  itemId: string;
  orderId: string;
  status: string;
}

export interface Generation {
  id: string;
  kind: GenerationKind;
  imageUrl: string;
  bytes: number;
  model: string | null;
  tags: CarTags | null;
  createdAt: string;
  orders: GenerationOrderLink[];
}

type QueryResult<T> = { data: T; error: null } | { data: null; error: string };

type GenerationRow = {
  id: string;
  storage_path: string;
  bytes: number;
  metadata: unknown;
  tags?: unknown;
  created_at: string;
  order_items?: { id: string; order_id: string; orders: { status: string } | null }[];
};

function modelFrom(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object") return null;
  const endpoint = (metadata as Record<string, unknown>).fal_endpoint_id;
  return typeof endpoint === "string" ? endpoint : null;
}

function toGeneration(kind: GenerationKind, row: GenerationRow): Generation {
  return {
    id: row.id,
    kind,
    imageUrl: buildPublicUrl(GENERATION_BUCKETS[kind].bucket, row.storage_path),
    bytes: row.bytes,
    model: modelFrom(row.metadata),
    tags: parseCarTags(row.tags),
    createdAt: row.created_at,
    orders: (row.order_items ?? []).map((item) => ({
      itemId: item.id,
      orderId: item.order_id,
      status: item.orders?.status ?? "unknown",
    })),
  };
}

export async function listGenerations(
  kind: GenerationKind,
  params: ListParams<"ordered">
): Promise<QueryResult<ListResult<Generation>>> {
  const supabase = await createClient();
  const ordered = params.filters.ordered;

  if (kind === "background") {
    if (ordered === "yes") return { data: { rows: [], total: 0 }, error: null };
    const { data, error, count } = await supabase
      .from("generated_backgrounds")
      .select("id, storage_path, bytes, metadata, created_at", { count: "exact" })
      .order(params.sort.column, { ascending: params.sort.ascending })
      .order("id")
      .range(params.from, params.to);
    if (error) return { data: null, error: error.message };
    return {
      data: { rows: data.map((row) => toGeneration(kind, row)), total: count ?? 0 },
      error: null,
    };
  }

  const embed =
    ordered === "yes"
      ? "order_items!inner(id, order_id, orders(status))"
      : "order_items(id, order_id, orders(status))";
  let query = supabase
    .from("generated_car_images")
    .select(`id, storage_path, bytes, metadata, tags, created_at, ${embed}`, { count: "exact" });
  if (ordered === "no") query = query.is("order_items", null);

  const { data, error, count } = await query
    .order(params.sort.column, { ascending: params.sort.ascending })
    .order("id")
    .range(params.from, params.to);
  if (error) return { data: null, error: error.message };
  return {
    data: {
      rows: (data as unknown as GenerationRow[]).map((row) => toGeneration(kind, row)),
      total: count ?? 0,
    },
    error: null,
  };
}

export async function carImageExists(id: string): Promise<boolean> {
  const { data } = await requireServiceClient()
    .from("generated_car_images")
    .select("id")
    .eq("id", id)
    .maybeSingle();
  return !!data;
}
