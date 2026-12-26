import { isStripeTestMode } from "@/lib/stripe/client";
import { requireServiceClient } from "@/lib/supabase/storage";
import { creatorBalance } from "./balances";
import { creatorClicks, type CreatorClicks } from "./clicks";
import { creatorUrl, type DashboardCreator } from "./creators";
import { minimumPayout } from "./payouts";

const ORDERS_PER_PAGE = 20;
const PAYOUT_LIMIT = 200;

export type CommissionState = "pending" | "ready" | "in_payout" | "comes_off" | "refunded" | "cancelled";

export interface DashboardOrder {
  day: string;
  commission: number;
  original: number | null;
  readyFrom: string | null;
  state: CommissionState;
}

export interface DashboardPayout {
  day: string;
  amount: number;
  paid: boolean;
  paypal: string | null;
}

export interface CreatorDashboard {
  code: string;
  url: string;
  active: boolean;
  paypal: string | null;
  minimum: number;
  balance: { pending: number; ready: number; owedBack: number; sending: number; paid: number };
  clicks: CreatorClicks;
  orders: { rows: DashboardOrder[]; total: number; page: number; pages: number };
  payouts: DashboardPayout[];
}

interface CommissionAmounts {
  amount: number;
  paid_out: number;
  payable_at: string | null;
  cancelled_at: string | null;
}

export function maskEmail(email: string | null): string | null {
  if (!email) return null;
  const at = email.lastIndexOf("@");
  return at < 1 ? "•••" : `${email[0]}•••${email.slice(at)}`;
}

export function commissionState(row: CommissionAmounts, now = Date.now()): CommissionState {
  if (row.amount < row.paid_out) return "comes_off";
  if (row.cancelled_at) return "cancelled";
  if (row.amount === 0) return "refunded";
  if (row.amount === row.paid_out) return "in_payout";
  return row.payable_at && Date.parse(row.payable_at) <= now ? "ready" : "pending";
}

export function pageNumber(value: unknown): number {
  const page = typeof value === "string" && /^\d{1,5}$/.test(value) ? Number(value) : 1;
  return Math.max(1, page);
}

const day = (value: string) => new Date(value).toISOString().slice(0, 10);

async function dashboardOrders(creatorId: string, requested: number): Promise<CreatorDashboard["orders"]> {
  const db = requireServiceClient();
  const { count, error: countError } = await db
    .from("creator_commissions")
    .select("id", { count: "exact", head: true })
    .eq("creator_id", creatorId)
    .eq("test_mode", isStripeTestMode());
  if (countError) throw new Error(`Creator order count: ${countError.message}`);
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / ORDERS_PER_PAGE));
  const page = Math.min(requested, pages);
  if (total === 0) return { rows: [], total, page, pages };
  const from = (page - 1) * ORDERS_PER_PAGE;
  const { data, error } = await db
    .from("creator_commissions")
    .select("earned, amount, paid_out, payable_at, cancelled_at, created_at")
    .eq("creator_id", creatorId)
    .eq("test_mode", isStripeTestMode())
    .order("created_at", { ascending: false })
    .order("id")
    .range(from, from + ORDERS_PER_PAGE - 1);
  if (error) throw new Error(`Creator orders: ${error.message}`);
  const rows = data.map((row) => {
    const state = commissionState(row);
    return {
      day: day(row.created_at),
      commission: row.amount,
      original: row.amount === row.earned ? null : row.earned,
      readyFrom: state === "pending" && row.payable_at ? day(row.payable_at) : null,
      state,
    };
  });
  return { rows, total, page, pages };
}

async function dashboardPayouts(creatorId: string): Promise<DashboardPayout[]> {
  const { data, error } = await requireServiceClient()
    .from("creator_payouts")
    .select("amount, status, paid_at, created_at, paypal_email")
    .eq("creator_id", creatorId)
    .eq("test_mode", isStripeTestMode())
    .order("created_at", { ascending: false })
    .limit(PAYOUT_LIMIT);
  if (error) throw new Error(`Creator payouts: ${error.message}`);
  return data.map((row) => ({
    day: day(row.paid_at ?? row.created_at),
    amount: row.amount,
    paid: row.status === "paid",
    paypal: maskEmail(row.paypal_email),
  }));
}

export async function creatorDashboard(creator: DashboardCreator, page: number): Promise<CreatorDashboard> {
  const [balance, clicks, orders, payouts] = await Promise.all([
    creatorBalance(creator),
    creatorClicks(creator),
    dashboardOrders(creator.id, page),
    dashboardPayouts(creator.id),
  ]);
  return {
    code: creator.code,
    url: creatorUrl(creator.code),
    active: creator.status === "approved",
    paypal: maskEmail(creator.paypal_email),
    minimum: minimumPayout(creator.status),
    balance: {
      pending: balance.pending,
      ready: Math.max(0, balance.ready),
      owedBack: Math.max(0, -balance.ready),
      sending: balance.sending,
      paid: balance.paid,
    },
    clicks,
    orders,
    payouts,
  };
}
