import { requireServiceClient } from "@/lib/supabase/storage";
import { orIlike, type ListParams, type ListResult } from "@/lib/admin/list";
import type { GiftCardRow } from "@/lib/giftCards/balance";
import type { Tables } from "@/types/supabase";
import type { QueryResult } from "./types";

export type GiftCardSummary = Omit<GiftCardRow, "code_hash" | "code_encrypted"> & {
  customer: { id: string; name: string; email: string } | null;
  purchase: { recipient_name: string } | null;
};

export type GiftCardPurchase = Tables<"gift_card_purchases"> & { emails: Tables<"gift_card_emails">[] };

export type GiftCardEntry = Tables<"gift_card_entries"> & {
  hold: { order_id: string | null } | null;
};

export const GIFT_CARD_SORTABLE = ["created_at", "balance", "expires_at"] as const;
export const GIFT_CARD_STATES = ["active", "used", "expired", "disabled"] as const;
export const GIFT_CARD_KINDS = ["gift_card", "store_credit"] as const;

const COLUMNS =
  "id, kind, source, status, code_last4, initial_amount, balance, held, expires_at, customer_id, order_id, created_at, customer:customers(id, name, email), purchase:gift_card_purchases(recipient_name)";
const MAX_SEARCH_MATCHES = 100;
const MAX_ENTRIES = 500;

async function searchFilter(q: string): Promise<QueryResult<string>> {
  const customerTerm = orIlike(["name", "email"], q);
  const reference = /^gc-?(\d{1,12})$/i.exec(q)?.[1];
  const purchaseTerm = reference
    ? `purchase_number.eq.${reference}`
    : orIlike(["recipient_name", "recipient_email", "sender_name", "buyer_email"], q);
  if (!customerTerm || !purchaseTerm) return { data: null, error: null };
  const db = requireServiceClient();
  const [customers, purchases] = await Promise.all([
    db.from("customers").select("id").or(customerTerm).limit(MAX_SEARCH_MATCHES),
    db
      .from("gift_card_purchases")
      .select("gift_card_id")
      .not("gift_card_id", "is", null)
      .or(purchaseTerm)
      .limit(MAX_SEARCH_MATCHES),
  ]);
  const error = customers.error ?? purchases.error;
  if (error) return { data: null, error: error.message };
  const filters: string[] = [];
  if (customers.data?.length) filters.push(`customer_id.in.(${customers.data.map((row) => row.id).join(",")})`);
  if (purchases.data?.length) filters.push(`id.in.(${purchases.data.map((row) => row.gift_card_id).join(",")})`);
  if (/^[a-z0-9]{4}$/i.test(q)) filters.push(`code_last4.eq.${q.toUpperCase()}`);
  return { data: filters.join(","), error: null };
}

export async function listGiftCards(
  params: ListParams<"state" | "kind">
): Promise<QueryResult<ListResult<GiftCardSummary>>> {
  let query = requireServiceClient().from("gift_cards").select(COLUMNS, { count: "exact" });

  if (params.q) {
    const search = await searchFilter(params.q);
    if (search.error) return { data: null, error: search.error };
    if (!search.data) return { data: { rows: [], total: 0 }, error: null };
    query = query.or(search.data);
  }
  if (params.filters.kind) query = query.eq("kind", params.filters.kind);

  const now = new Date().toISOString();
  const { state } = params.filters;
  if (state) query = query.eq("status", state === "disabled" ? "disabled" : "active");
  if (state === "expired") query = query.lte("expires_at", now);
  if (state === "active" || state === "used") query = query.or(`expires_at.is.null,expires_at.gt.${now}`);
  if (state === "active") query = query.gt("balance", 0);
  if (state === "used") query = query.eq("balance", 0);

  const { data, error, count } = await query
    .order(params.sort.column, { ascending: params.sort.ascending, nullsFirst: false })
    .order("id")
    .range(params.from, params.to)
    .returns<GiftCardSummary[]>();
  if (error) return { data: null, error: error.message };
  return { data: { rows: data, total: count ?? 0 }, error: null };
}

export async function getGiftCard(id: string): Promise<QueryResult<GiftCardSummary>> {
  const { data, error } = await requireServiceClient()
    .from("gift_cards")
    .select(COLUMNS)
    .eq("id", id)
    .returns<GiftCardSummary[]>()
    .maybeSingle();
  return { data: data as GiftCardSummary | null, error: error?.message ?? null };
}

export async function getGiftCardSecrets(
  id: string
): Promise<QueryResult<Pick<GiftCardRow, "status" | "code_hash" | "code_encrypted">>> {
  const { data, error } = await requireServiceClient()
    .from("gift_cards")
    .select("status, code_hash, code_encrypted")
    .eq("id", id)
    .maybeSingle();
  return { data, error: error?.message ?? null };
}

export async function getGiftCardEntries(id: string): Promise<QueryResult<GiftCardEntry[]>> {
  const { data, error } = await requireServiceClient()
    .from("gift_card_entries")
    .select("*, hold:gift_card_holds(order_id)")
    .eq("gift_card_id", id)
    .order("id", { ascending: false })
    .limit(MAX_ENTRIES)
    .returns<GiftCardEntry[]>();
  return { data, error: error?.message ?? null };
}

export async function getPurchaseForCard(cardId: string): Promise<QueryResult<GiftCardPurchase>> {
  const { data, error } = await requireServiceClient()
    .from("gift_card_purchases")
    .select("*, emails:gift_card_emails(*)")
    .eq("gift_card_id", cardId)
    .order("created_at", { referencedTable: "gift_card_emails", ascending: false })
    .returns<GiftCardPurchase[]>()
    .maybeSingle();
  return { data: data as GiftCardPurchase | null, error: error?.message ?? null };
}

export async function getPurchasesByCustomer(customerId: string): Promise<QueryResult<GiftCardPurchase[]>> {
  const { data, error } = await requireServiceClient()
    .from("gift_card_purchases")
    .select("*, emails:gift_card_emails(*)")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false })
    .returns<GiftCardPurchase[]>();
  return { data, error: error?.message ?? null };
}
