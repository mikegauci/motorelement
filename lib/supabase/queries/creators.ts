import { orIlike, type ListParams, type ListResult } from "@/lib/admin/list";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { CreatorRow } from "@/lib/creators/creators";
import type { QueryResult } from "./types";

export const CREATOR_STATUSES = ["applied", "approved", "paused", "rejected", "erased"] as const;
export const CREATOR_SORTABLE = ["created_at", "name"] as const;

export type CreatorSummary = CreatorRow & { status: (typeof CREATOR_STATUSES)[number] };

export async function listCreators(params: ListParams<"status">): Promise<QueryResult<ListResult<CreatorSummary>>> {
  let query = requireServiceClient().from("creators").select("*", { count: "exact" });
  if (params.q) {
    const search = orIlike(["name", "email", "code", "instagram", "tiktok"], params.q);
    if (!search) return { data: { rows: [], total: 0 }, error: null };
    query = query.or(search);
  }
  if (params.filters.status) query = query.eq("status", params.filters.status);
  const { data, error, count } = await query
    .order(params.sort.column, { ascending: params.sort.ascending })
    .order("id")
    .range(params.from, params.to)
    .returns<CreatorSummary[]>();
  if (error) return { data: null, error: error.message };
  return { data: { rows: data, total: count ?? 0 }, error: null };
}
