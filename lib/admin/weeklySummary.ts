import { getVisitorSummary } from "@/lib/analytics/visitors";
import type { WeekFigures, WeeklySummary } from "@/lib/email/sendWeeklySummary";
import { requireServiceClient } from "@/lib/supabase/storage";
import { getDashboardMetrics, previousRange, type MetricsRange } from "@/lib/supabase/queries/metrics";
import { ATTENTION_CONDITION } from "@/lib/supabase/queries/orders";

const DAY_MS = 24 * 60 * 60 * 1000;

export function lastWeek(now: Date): MetricsRange {
  const today = Date.parse(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`);
  const monday = today - ((now.getUTCDay() + 6) % 7) * DAY_MS;
  return {
    preset: "custom",
    label: "Last week",
    from: new Date(monday - 7 * DAY_MS).toISOString(),
    to: new Date(monday - 1).toISOString(),
  };
}

export async function buildWeeklySummary(now = new Date()): Promise<WeeklySummary> {
  const range = lastWeek(now);
  const before = previousRange(range)!;
  const supabase = requireServiceClient();
  const [metrics, earlier, visitors, earlierVisitors, attention, messages] = await Promise.all([
    getDashboardMetrics(range, supabase),
    getDashboardMetrics(before, supabase),
    getVisitorSummary(range),
    getVisitorSummary(before),
    supabase.from("orders").select("id", { count: "exact", head: true }).or(ATTENTION_CONDITION),
    supabase.from("contact_messages").select("id", { count: "exact", head: true }).eq("status", "new"),
  ]);
  if (!metrics.data || !earlier.data) throw new Error(metrics.error ?? earlier.error ?? "Metrics unavailable");
  if (attention.error || messages.error) throw new Error((attention.error ?? messages.error)!.message);

  const figures = (
    data: NonNullable<typeof metrics.data>,
    seen: typeof visitors
  ): WeekFigures => ({
    visitors: seen.status === "ok" ? seen.data.visitors : null,
    orders: data.channels.web.orders + data.channels.etsy.orders,
    revenue: data.netRevenue + data.channels.etsy.revenue,
    profit: data.profit,
  });

  return {
    from: range.from!.slice(0, 10),
    to: range.to!.slice(0, 10),
    current: figures(metrics.data, visitors),
    previous: figures(earlier.data, earlierVisitors),
    sources: visitors.status === "ok" ? visitors.data.sources : [],
    ordersToCheck: attention.count ?? 0,
    newMessages: messages.count ?? 0,
    ordersMissingCosts: metrics.data.ordersMissingCosts,
  };
}
