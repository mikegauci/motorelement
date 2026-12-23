import { EtsyNotConnectedError, isEtsyConfigured } from "@/lib/etsy/client";
import { getEtsyFinances } from "@/lib/etsy/finances";
import { captureServerError } from "@/lib/observability/server";
import { loadEcbRates, usdRate } from "@/lib/orders/exchangeRates";
import { getPrintifyOrderCosts } from "@/lib/printify/helpers";
import { getPaymentFee } from "@/lib/stripe/refunds";
import {
  listOrdersNeedingCosts,
  saveOrderCosts,
  type CostOrder,
  type CostUpdate,
} from "@/lib/supabase/queries/orderCosts";

type Rates = () => ReturnType<typeof loadEcbRates>;

async function etsyCosts(order: CostOrder, rates: Rates): Promise<CostUpdate> {
  if (!order.external_order_id || !isEtsyConfigured()) return {};
  const finances = await getEtsyFinances(order.external_order_id);
  if (!finances) return {};
  const rate = finances.currency === "USD" ? 1 : usdRate(finances.currency, finances.day, await rates());
  return {
    channel_revenue: Math.max(0, Math.round(finances.revenue * rate * 100)),
    channel_fees: Math.max(0, Math.round(finances.fees * rate * 100)),
  };
}

async function stripeCosts(order: CostOrder): Promise<CostUpdate> {
  if (!order.stripe_payment_id) return { payment_fee: 0 };
  const fee = await getPaymentFee(order.stripe_payment_id);
  return fee === null ? {} : { payment_fee: fee };
}

async function printifyCosts(order: CostOrder): Promise<CostUpdate> {
  if (!order.printify_order_id) return {};
  const costs = await getPrintifyOrderCosts(order.printify_order_id);
  return { printify_cost: costs.products, printify_shipping: costs.shipping };
}

export async function syncOrderCosts(): Promise<{ orders: number; failed: number }> {
  const orders = await listOrdersNeedingCosts();
  let loading: ReturnType<typeof loadEcbRates> | null = null;
  const rates: Rates = () => (loading ??= loadEcbRates());
  let failed = 0;

  for (const order of orders) {
    const results = await Promise.allSettled([
      order.channel === "etsy" ? etsyCosts(order, rates) : stripeCosts(order),
      printifyCosts(order),
    ]);
    const update: CostUpdate = {};
    let problem = false;
    for (const result of results) {
      if (result.status === "fulfilled") {
        Object.assign(update, result.value);
        continue;
      }
      if (result.reason instanceof EtsyNotConnectedError) continue;
      problem = true;
      console.error("[order-costs]", order.id, result.reason instanceof Error ? result.reason.message : result.reason);
      await captureServerError(result.reason, "order_costs", { orderId: order.id });
    }
    if (problem) failed += 1;
    await saveOrderCosts(order.id, update);
  }
  return { orders: orders.length, failed };
}
