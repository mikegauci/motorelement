import type { ListParams, ListResult } from "@/lib/admin/list";
import { payoutContribution } from "@/lib/customersCorner/commissionState";
import type { OwnerCommission, OwnerPayout } from "@/lib/customersCorner/owners";
import { OWNER_PAYABLE_DAYS } from "@/lib/customersCorner/terms";
import { isStripeTestMode } from "@/lib/stripe/client";
import { allRows } from "@/lib/supabase/pages";
import { requireServiceClient } from "@/lib/supabase/storage";

const ORDER = "orders(id, order_number, status, paid_at, shipped_at)";
const LISTING = "customers_corner_listings(id, brand, model, year)";
const OWNER = "customers_corner_owners(customers(name, email))";
const DAY_MS = 24 * 60 * 60 * 1000;

interface SaleOrder {
  id: string;
  order_number: number | null;
  status: string;
  paid_at: string | null;
  shipped_at: string | null;
}

export type OwnerSale = OwnerCommission & {
  orders: SaleOrder | null;
  customers_corner_listings: { id: string; brand: string; model: string; year: number | null } | null;
};

type WithOwner = { customers_corner_owners: { customers: { name: string | null; email: string | null } | null } };
export type NamedSale = OwnerSale & WithOwner;
export type NamedOwnerPayout = OwnerPayout & WithOwner;

export const SALE_SORTABLE = ["created_at", "amount"] as const;

export async function listOwnerSales(ownerId: string, params: ListParams): Promise<ListResult<OwnerSale>> {
  const { data, error, count } = await requireServiceClient()
    .from("customers_corner_commissions")
    .select(`*, ${ORDER}, ${LISTING}`, { count: "exact" })
    .eq("owner_id", ownerId)
    .order(params.sort.column, { ascending: params.sort.ascending })
    .order("id")
    .range(params.from, params.to)
    .returns<OwnerSale[]>();
  if (error) throw new Error(`Corner sales: ${error.message}`);
  return { rows: data, total: count ?? 0 };
}

export async function listDueSales(ownerId: string): Promise<OwnerSale[]> {
  const now = Date.now();
  return allRows<OwnerSale>("Corner due sales", (from, to) => requireServiceClient()
    .from("customers_corner_commissions")
    .select(`*, ${ORDER}, ${LISTING}`)
    .eq("owner_id", ownerId)
    .or(`payable_at.lte.${new Date(now).toISOString()},paid_out.gt.0`)
    .order("payable_at").order("id").range(from, to)
    .returns<OwnerSale[]>(), { accept: (row) => payoutContribution(row, now) !== 0 });
}

export async function listPayoutSales(payoutId: string) {
  type Line = { amount: number; customers_corner_commissions: OwnerSale };
  return allRows<Line>("Corner payout sales", (from, to) => requireServiceClient()
    .from("customers_corner_payout_items")
    .select(`amount, customers_corner_commissions(*, ${ORDER}, ${LISTING})`)
    .eq("payout_id", payoutId)
    .order("commission_id").range(from, to)
    .returns<Line[]>());
}

export async function listOwnerPayouts(ownerId: string): Promise<OwnerPayout[]> {
  return allRows<OwnerPayout>("Corner owner payouts", (from, to) => requireServiceClient()
    .from("customers_corner_payouts")
    .select("*")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false }).order("id").range(from, to));
}

export async function listOpenOwnerPayouts(): Promise<NamedOwnerPayout[]> {
  return allRows<NamedOwnerPayout>("Open corner payouts", (from, to) => requireServiceClient()
    .from("customers_corner_payouts")
    .select(`*, ${OWNER}`)
    .eq("status", "open")
    .eq("test_mode", isStripeTestMode())
    .order("created_at").order("id").range(from, to)
    .returns<NamedOwnerPayout[]>());
}

export async function listPaidOwnerPayouts(params: ListParams): Promise<ListResult<NamedOwnerPayout>> {
  const { data, error, count } = await requireServiceClient()
    .from("customers_corner_payouts")
    .select(`*, ${OWNER}`, { count: "exact" })
    .eq("status", "paid")
    .eq("test_mode", isStripeTestMode())
    .order("paid_at", { ascending: false })
    .order("id")
    .range(params.from, params.to)
    .returns<NamedOwnerPayout[]>();
  if (error) throw new Error(`Corner payout history: ${error.message}`);
  return { rows: data, total: count ?? 0 };
}

const named = `*, ${ORDER}, ${LISTING}, ${OWNER}`;

export async function listSalesInReview(): Promise<NamedSale[]> {
  return allRows<NamedSale>("Corner reviews", (from, to) => requireServiceClient()
    .from("customers_corner_commissions")
    .select(named)
    .eq("test_mode", isStripeTestMode())
    .eq("status", "review")
    .order("created_at").order("id").range(from, to)
    .returns<NamedSale[]>());
}

export async function listLateSales(): Promise<NamedSale[]> {
  return allRows<NamedSale>("Late corner deliveries", (from, to) => requireServiceClient()
    .from("customers_corner_commissions")
    .select(named.replace("orders(", "orders!inner("))
    .eq("test_mode", isStripeTestMode())
    .neq("status", "cancelled")
    .is("delivered_at", null)
    .eq("orders.status", "shipped")
    .lt("orders.shipped_at", new Date(Date.now() - OWNER_PAYABLE_DAYS * DAY_MS).toISOString())
    .order("created_at").order("id").range(from, to)
    .returns<NamedSale[]>());
}
