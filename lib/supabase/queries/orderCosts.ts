import { requireServiceClient } from "@/lib/supabase/storage";
import type { ProfitOrder } from "@/lib/orders/profit";

const DAY_MS = 24 * 60 * 60 * 1000;
const SETTLING_DAYS = 45;
const BATCH = 40;

export interface CostUpdate {
  payment_fee?: number;
  printify_cost?: number;
  printify_shipping?: number;
  channel_revenue?: number;
  channel_fees?: number;
}

export interface CostOrder {
  id: string;
  channel: string;
  external_order_id: string | null;
  stripe_payment_id: string | null;
  printify_order_id: string | null;
}

export async function getOrderCosts(orderId: string): Promise<(ProfitOrder & { paid_at: string | null }) | null> {
  const { data, error } = await requireServiceClient()
    .from("orders")
    .select(
      "channel, status, total, amount_discount, amount_refunded, printify_order_id, paid_at, payment_fee, printify_cost, printify_shipping, channel_revenue, channel_fees, creator_commission, corner_commission, order_items(product_id, quantity, unit_cost, price, line_total)"
    )
    .eq("id", orderId)
    .maybeSingle();
  if (error) {
    console.error("[order-costs] lookup failed", orderId, error.message);
    return null;
  }
  return data;
}

export async function listOrdersNeedingCosts(): Promise<CostOrder[]> {
  const now = Date.now();
  const settling = new Date(now - SETTLING_DAYS * DAY_MS).toISOString();
  // Older orders with missing provider data stay eligible, but a broken
  // integration must not monopolise every batch. Retry them at most daily.
  const retryBefore = new Date(now - DAY_MS).toISOString();
  const missing = [
    "and(channel.neq.etsy,payment_fee.is.null)",
    "and(channel.eq.etsy,external_order_id.not.is.null,or(channel_revenue.is.null,channel_fees.is.null))",
    "and(printify_order_id.not.is.null,or(printify_cost.is.null,printify_shipping.is.null))",
  ].join(",");
  const { data, error } = await requireServiceClient()
    .from("orders")
    .select("id, channel, external_order_id, stripe_payment_id, printify_order_id")
    .not("paid_at", "is", null)
    .or(`costs_synced_at.is.null,paid_at.gte.${settling},and(costs_synced_at.lt.${retryBefore},or(${missing}))`)
    .order("costs_synced_at", { ascending: true, nullsFirst: true })
    .order("id")
    .limit(BATCH);
  if (error) throw new Error(`Orders for cost sync failed: ${error.message}`);
  return data;
}

export async function saveOrderCosts(orderId: string, update: CostUpdate) {
  const { error } = await requireServiceClient()
    .from("orders")
    .update({ ...update, costs_synced_at: new Date().toISOString() })
    .eq("id", orderId);
  if (error) throw new Error(`Saving order costs failed: ${error.message}`);
}
