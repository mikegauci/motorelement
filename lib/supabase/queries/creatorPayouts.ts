import { allRows } from "@/lib/supabase/pages";
import { payoutContribution } from "@/lib/creators/commissionState";
import type { ListParams, ListResult } from "@/lib/admin/list";
import type { CommissionRow, PayoutRow } from "@/lib/creators/payouts";
import { CREATOR_PAYABLE_DAYS } from "@/lib/creators/terms";
import { isStripeTestMode } from "@/lib/stripe/client";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { QueryResult } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;
const ORDER_COLUMNS =
  "id, order_number, status, total, amount_shipping, amount_discount, amount_refunded, discount_code, paid_at, shipped_at, delivered_at";

interface CommissionOrder {
  id: string;
  order_number: number | null;
  status: string;
  total: number;
  amount_shipping: number;
  amount_discount: number;
  amount_refunded: number;
  discount_code: string | null;
  paid_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
}

export type CreatorOrder = CommissionRow & { orders: CommissionOrder | null };
type PayoutLine = { amount: number; creator_commissions: CreatorOrder };
export type NamedPayout = PayoutRow & { creators: { name: string; code: string } };

export const COMMISSION_SORTABLE = ["created_at", "amount"] as const;

export async function listCreatorOrders(creatorId: string, params: ListParams): Promise<QueryResult<ListResult<CreatorOrder>>> {
  const { data, error, count } = await requireServiceClient()
    .from("creator_commissions")
    .select(`*, orders(${ORDER_COLUMNS})`, { count: "exact" })
    .eq("creator_id", creatorId)
    .order(params.sort.column, { ascending: params.sort.ascending })
    .order("id")
    .range(params.from, params.to)
    .returns<CreatorOrder[]>();
  if (error) return { data: null, error: error.message };
  return { data: { rows: data, total: count ?? 0 }, error: null };
}

export async function listUnpaidCreatorOrders(creatorId: string): Promise<CreatorOrder[]> {
  const now = Date.now();
  return allRows("Creator orders", (from, to) => requireServiceClient()
    .from("creator_commissions")
    .select(`*, orders(${ORDER_COLUMNS})`)
    .eq("creator_id", creatorId)
    .or(`payable_at.lte.${new Date(now).toISOString()},paid_out.gt.0`)
    .order("payable_at").order("id").range(from, to)
    .returns<CreatorOrder[]>(), { accept: row => payoutContribution(row, undefined, now) !== 0 });
}

export async function listPayoutLines(payoutId: string): Promise<PayoutLine[]> {
  return allRows("Payout orders", (from, to) => requireServiceClient()
    .from("creator_payout_items")
    .select(`amount, creator_commissions(*, orders(${ORDER_COLUMNS}))`)
    .eq("payout_id", payoutId)
    .order("commission_id").range(from, to)
    .returns<PayoutLine[]>());
}

export async function listCreatorPayouts(creatorId: string): Promise<PayoutRow[]> {
  return allRows("Creator payouts", (from, to) => requireServiceClient()
    .from("creator_payouts")
    .select("*")
    .eq("creator_id", creatorId)
    .order("created_at", { ascending: false }).order("id").range(from, to));
}

export async function listOpenPayouts(): Promise<NamedPayout[]> {
  return allRows("Open payouts", (from, to) => requireServiceClient()
    .from("creator_payouts")
    .select("*, creators(name, code)")
    .eq("status", "open")
    .eq("test_mode", isStripeTestMode())
    .order("created_at").order("id").range(from, to)
    .returns<NamedPayout[]>());
}

export async function listPaidPayouts(params: ListParams): Promise<ListResult<NamedPayout>> {
  const { data, error, count } = await requireServiceClient()
    .from("creator_payouts")
    .select("*, creators(name, code)", { count: "exact" })
    .eq("status", "paid")
    .eq("test_mode", isStripeTestMode())
    .order("paid_at", { ascending: false })
    .order("id")
    .range(params.from, params.to)
    .returns<NamedPayout[]>();
  if (error) throw new Error(`Payout history: ${error.message}`);
  return { rows: data, total: count ?? 0 };
}

export type LateDelivery = CommissionRow & {
  orders: { id: string; order_number: number | null; shipped_at: string };
  creators: { name: string };
};

export async function listLateDeliveries(): Promise<LateDelivery[]> {
  const cutoff = new Date(Date.now() - CREATOR_PAYABLE_DAYS * DAY_MS).toISOString();
  return allRows("Late deliveries", (from, to) => requireServiceClient()
    .from("creator_commissions")
    .select("*, orders!inner(id, order_number, shipped_at, status), creators(name)")
    .eq("test_mode", isStripeTestMode())
    .is("cancelled_at", null)
    .is("delivered_at", null)
    .eq("orders.status", "shipped")
    .lt("orders.shipped_at", cutoff)
    .order("created_at").order("id").range(from, to)
    .returns<LateDelivery[]>());
}
