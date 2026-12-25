import { orIlike, type ListParams, type ListResult } from "@/lib/admin/list";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Tables } from "@/types/supabase";
import type { QueryResult } from "./types";

export const REFERRAL_STATUSES = ["review", "invited", "pending", "released", "cancelled", "blocked"] as const;
export const REFERRAL_SORTABLE = ["created_at"] as const;

type Referral = Tables<"referrals">;

export type ReferralSummary = Pick<
  Referral,
  | "id"
  | "friend_email"
  | "test_mode"
  | "reason"
  | "spent"
  | "reward_email_sent_at"
  | "reward_email_error"
  | "decided_by"
  | "created_at"
> & {
  status: (typeof REFERRAL_STATUSES)[number];
  link: { email: string | null };
  order: Pick<Tables<"orders">, "id" | "order_number"> | null;
  card: Pick<Tables<"gift_cards">, "id" | "initial_amount" | "balance" | "status"> | null;
};

const COLUMNS =
  "id, friend_email, status, reason, test_mode, spent, reward_email_sent_at, reward_email_error, decided_by, created_at, link:referral_links(email), order:orders(id, order_number), card:gift_cards(id, initial_amount, balance, status)";
const MAX_SEARCH_MATCHES = 100;

async function searchFilter(q: string): Promise<QueryResult<string>> {
  const referrerTerm = orIlike(["email"], q);
  const friendTerm = orIlike(["friend_email"], q);
  if (!referrerTerm || !friendTerm) return { data: null, error: null };
  const { data, error } = await requireServiceClient()
    .from("referral_links")
    .select("id")
    .or(referrerTerm)
    .limit(MAX_SEARCH_MATCHES);
  if (error) return { data: null, error: error.message };
  const ids = data.map((link) => link.id);
  return { data: ids.length > 0 ? `${friendTerm},link_id.in.(${ids.join(",")})` : friendTerm, error: null };
}

export async function listReferrals(
  params: ListParams<"status">
): Promise<QueryResult<ListResult<ReferralSummary>>> {
  let query = requireServiceClient().from("referrals").select(COLUMNS, { count: "exact" });
  if (params.q) {
    const search = await searchFilter(params.q);
    if (search.error) return { data: null, error: search.error };
    if (!search.data) return { data: { rows: [], total: 0 }, error: null };
    query = query.or(search.data);
  }
  if (params.filters.status) query = query.eq("status", params.filters.status);
  const { data, error, count } = await query
    .order(params.sort.column, { ascending: params.sort.ascending })
    .order("id")
    .range(params.from, params.to)
    .returns<ReferralSummary[]>();
  if (error) return { data: null, error: error.message };
  return { data: { rows: data, total: count ?? 0 }, error: null };
}
