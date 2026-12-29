import { collectRows } from "@/lib/supabase/pages";
import { orderProfit } from "@/lib/orders/profit";
import { storefrontName } from "@/lib/shop/productNames";
import { createClient } from "@/lib/supabase/server";
import type { OrderStatus } from "@/types/order";
import type { GenerationKind } from "@/lib/generation/labels";

const RANGE_PRESETS = ["7d", "30d", "90d", "all"] as const;
type RangePreset = (typeof RANGE_PRESETS)[number];

export interface MetricsRange {
  preset: RangePreset | "custom";
  from: string | null;
  to: string | null;
  label: string;
}

interface DayPoint {
  date: string;
  revenue: number;
  orders: number;
}

interface ChannelMetrics {
  orders: number;
  revenue: number;
  printifyCost: number;
  shipping: number;
  fees: number;
  profit: number;
}

export interface DashboardMetrics {
  bestSellers: Array<{ id: string; name: string; units: number }>;
  grossRevenue: number;
  refunded: number;
  netRevenue: number;
  discounts: number;
  paidOrders: number;
  averageOrderValue: number;
  printifyCost: number;
  shippingCost: number;
  fees: number;
  creatorCommission: number;
  cornerCommission: number;
  ordersMissingCosts: number;
  productProfit: Array<{ id: string; name: string; units: number; revenue: number; profit: number }>;
  generationSpend: number;
  profit: number;
  statusCounts: Partial<Record<OrderStatus, number>>;
  channels: { web: ChannelMetrics; etsy: ChannelMetrics };
  series: { bucket: "day" | "week"; points: DayPoint[] };
  generation: {
    jobs: number;
    completed: number;
    failed: number;
    open: number;
    adminJobs: number;
    byKind: Array<{ kind: GenerationKind; jobs: number; spend: number }>;
  };
  discountCodes: Array<{ code: string; orders: number; amount: number }>;
  failedCount: number;
  failedFulfillments: Array<{
    id: string;
    orderNumber: number | null;
    createdAt: string;
    customerEmail: string | null;
    total: number;
    channel: string;
  }>;
  recentOrders: Array<{
    id: string;
    orderNumber: number | null;
    total: number;
    status: OrderStatus;
    channel: string;
    createdAt: string;
  }>;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const PRESET_DAYS: Record<Exclude<RangePreset, "all">, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};
const PRESET_LABELS: Record<RangePreset, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  all: "All time",
};
const COST_STATUSES_EXCLUDED: OrderStatus[] = ["cancelled", "pending", "expired"];

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function utcDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function parseMetricsRange(
  searchParams: Record<string, string | string[] | undefined>
): MetricsRange {
  const from = first(searchParams.from);
  const to = first(searchParams.to);
  if ((from && DATE_PATTERN.test(from)) || (to && DATE_PATTERN.test(to))) {
    const validFrom = from && DATE_PATTERN.test(from) ? from : null;
    const validTo = to && DATE_PATTERN.test(to) ? to : null;
    return {
      preset: "custom",
      from: validFrom ? `${validFrom}T00:00:00.000Z` : null,
      to: validTo ? `${validTo}T23:59:59.999Z` : null,
      label: `${validFrom ?? "Start"} → ${validTo ?? "today"}`,
    };
  }

  const requested = first(searchParams.range);
  const preset: RangePreset = RANGE_PRESETS.includes(requested as RangePreset)
    ? (requested as RangePreset)
    : "30d";
  if (preset === "all") {
    return { preset, from: null, to: null, label: PRESET_LABELS.all };
  }
  const start = new Date(Date.now() - (PRESET_DAYS[preset] - 1) * DAY_MS);
  return {
    preset,
    from: `${utcDay(start)}T00:00:00.000Z`,
    to: null,
    label: PRESET_LABELS[preset],
  };
}

export function previousRange(range: MetricsRange): MetricsRange | null {
  if (!range.from) return null;
  const start = Date.parse(range.from);
  const end = Date.parse((range.to ?? utcDay(new Date())).slice(0, 10));
  if (!Number.isFinite(start + end) || end < start) return null;
  return {
    preset: "custom",
    label: "Previous period",
    from: new Date(start - (end - start + DAY_MS)).toISOString(),
    to: new Date(start - 1).toISOString(),
  };
}

function buildSeries(
  rows: Array<{ day: string; revenue: number }>,
  range: MetricsRange
): DashboardMetrics["series"] {
  const start = range.from
    ? range.from.slice(0, 10)
    : rows.reduce<string | null>((min, row) => (!min || row.day < min ? row.day : min), null);
  const end = range.to ? range.to.slice(0, 10) : utcDay(new Date());
  if (!start || start > end) return { bucket: "day", points: [] };

  const days = Math.round((Date.parse(end) - Date.parse(start)) / DAY_MS) + 1;
  const bucket = days > 92 ? "week" : "day";
  const step = bucket === "week" ? 7 : 1;
  const points: DayPoint[] = [];
  const index = new Map<string, DayPoint>();
  for (let offset = 0; offset < days; offset += step) {
    const point = { date: utcDay(new Date(Date.parse(start) + offset * DAY_MS)), revenue: 0, orders: 0 };
    points.push(point);
  }
  for (const point of points) index.set(point.date, point);

  for (const row of rows) {
    const offset = Math.floor((Date.parse(row.day) - Date.parse(start)) / DAY_MS);
    if (offset < 0 || offset >= days) continue;
    const key = utcDay(new Date(Date.parse(start) + (offset - (offset % step)) * DAY_MS));
    const point = index.get(key);
    if (!point) continue;
    point.revenue += row.revenue;
    point.orders += 1;
  }
  return { bucket, points };
}

export async function getDashboardMetrics(
  range: MetricsRange,
  client?: Awaited<ReturnType<typeof createClient>>
): Promise<{
  data: DashboardMetrics | null;
  error: string | null;
}> {
  const supabase = client ?? (await createClient());

  let ordersQuery = supabase
    .from("orders")
    .select(
      "id, order_number, total, status, channel, created_at, paid_at, customer_email, amount_refunded, amount_discount, discount_code, printify_order_id, payment_fee, printify_cost, printify_shipping, channel_revenue, channel_fees, creator_commission, corner_commission, order_items(product_id, quantity, unit_cost, price, line_total, products(name))"
    )
    .order("created_at", { ascending: false })
    .order("id");
  let jobsQuery = supabase
    .from("generation_jobs")
    .select("kind, status, est_cost_usd, admin")
    .order("created_at", { ascending: false })
    .order("id");
  if (range.from) {
    ordersQuery = ordersQuery.gte("created_at", range.from);
    jobsQuery = jobsQuery.gte("created_at", range.from);
  }
  if (range.to) {
    ordersQuery = ordersQuery.lte("created_at", range.to);
    jobsQuery = jobsQuery.lte("created_at", range.to);
  }

  const [ordersRes, jobsRes, failedRes] = await Promise.all([
    collectRows((from, to) => ordersQuery.range(from, to)),
    collectRows((from, to) => jobsQuery.range(from, to)),
    supabase
      .from("orders")
      .select("id, order_number, created_at, customer_email, total, amount_discount, channel", { count: "exact" })
      .eq("status", "fulfillment_failed")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const error = ordersRes.error ?? jobsRes.error ?? failedRes.error;
  if (error) return { data: null, error: error.message };

  const orders = ordersRes.data ?? [];
  const jobs = jobsRes.data ?? [];

  const statusCounts: DashboardMetrics["statusCounts"] = {};
  const channels: DashboardMetrics["channels"] = {
    web: { orders: 0, revenue: 0, printifyCost: 0, shipping: 0, fees: 0, profit: 0 },
    etsy: { orders: 0, revenue: 0, printifyCost: 0, shipping: 0, fees: 0, profit: 0 },
  };
  const discountCodes = new Map<string, { orders: number; amount: number }>();
  const sales = new Map<string, DashboardMetrics["bestSellers"][number]>();
  const revenueRows: Array<{ day: string; revenue: number }> = [];
  let grossRevenue = 0;
  let refunded = 0;
  let discounts = 0;
  let paidOrders = 0;
  let ordersMissingCosts = 0;
  let creatorCommission = 0;
  let cornerCommission = 0;
  const productProfit = new Map<string, DashboardMetrics["productProfit"][number]>();

  for (const order of orders) {
    const status = order.status as OrderStatus;
    statusCounts[status] = (statusCounts[status] ?? 0) + 1;
    if (!order.paid_at) continue;

    if (!COST_STATUSES_EXCLUDED.includes(status) && status !== "refunded") {
      for (const item of order.order_items ?? []) {
        const details = Array.isArray(item.products) ? item.products[0] : item.products;
        const product = sales.get(item.product_id) ?? {
          id: item.product_id, name: storefrontName(details?.name ?? "Unknown product"), units: 0,
        };
        product.units += item.quantity;
        sales.set(item.product_id, product);
      }
    }

    if (order.channel === "etsy" && status === "cancelled") continue;

    const channel = order.channel === "etsy" ? channels.etsy : channels.web;
    channel.orders += 1;

    const result = orderProfit(order);
    channel.printifyCost += result.productCost;
    channel.shipping += result.shippingCost;
    channel.fees += result.fees;
    creatorCommission += order.creator_commission;
    cornerCommission += order.corner_commission;
    channel.profit += result.profit;
    if (!result.complete) ordersMissingCosts += 1;
    for (const share of result.products) {
      const item = (order.order_items ?? []).find((entry) => entry.product_id === share.productId);
      const details = Array.isArray(item?.products) ? item.products[0] : item?.products;
      const entry = productProfit.get(share.productId) ?? {
        id: share.productId, name: storefrontName(details?.name ?? "Unknown product"), units: 0, revenue: 0, profit: 0,
      };
      entry.units += share.units;
      entry.revenue += share.revenue;
      entry.profit += share.profit;
      productProfit.set(share.productId, entry);
    }

    if (order.channel === "etsy") {
      channel.revenue += result.revenue;
      continue;
    }
    const paid = order.total - order.amount_discount;
    paidOrders += 1;
    grossRevenue += paid;
    refunded += order.amount_refunded;
    discounts += order.amount_discount;
    channel.revenue += paid;
    revenueRows.push({ day: order.created_at.slice(0, 10), revenue: paid });
    if (order.amount_discount > 0) {
      const code = order.discount_code ?? "(no code)";
      const entry = discountCodes.get(code) ?? { orders: 0, amount: 0 };
      entry.orders += 1;
      entry.amount += order.amount_discount;
      discountCodes.set(code, entry);
    }
  }
  const printifyCost = channels.web.printifyCost + channels.etsy.printifyCost;
  const shippingCost = channels.web.shipping + channels.etsy.shipping;
  const fees = channels.web.fees + channels.etsy.fees;

  const byKind = new Map<GenerationKind, { jobs: number; spend: number }>();
  let generationSpendUsd = 0;
  let completed = 0;
  let failed = 0;
  let open = 0;
  let adminJobs = 0;
  for (const job of jobs) {
    const kind = job.kind as GenerationKind;
    const entry = byKind.get(kind) ?? { jobs: 0, spend: 0 };
    entry.jobs += 1;
    if (job.admin) adminJobs += 1;
    if (job.status === "completed") completed += 1;
    if (job.status === "queued") open += 1;
    if (job.status === "failed" || job.status === "cancelled") failed += 1;
    else {
      const cost = Number(job.est_cost_usd);
      entry.spend += cost;
      generationSpendUsd += cost;
    }
    byKind.set(kind, entry);
  }
  const generationSpend = Math.round(generationSpendUsd * 100);
  const netRevenue = grossRevenue - refunded;

  return {
    data: {
      bestSellers: Array.from(sales.values()).sort((a, b) => b.units - a.units).slice(0, 5),
      grossRevenue,
      refunded,
      netRevenue,
      discounts,
      paidOrders,
      averageOrderValue: paidOrders ? Math.round(grossRevenue / paidOrders) : 0,
      printifyCost,
      shippingCost,
      fees,
      creatorCommission,
      cornerCommission,
      ordersMissingCosts,
      productProfit: Array.from(productProfit.values()).sort((a, b) => b.profit - a.profit),
      generationSpend,
      profit: channels.web.profit + channels.etsy.profit - generationSpend,
      statusCounts,
      channels,
      series: buildSeries(revenueRows, range),
      generation: {
        jobs: jobs.length,
        completed,
        failed,
        open,
        adminJobs,
        byKind: Array.from(byKind, ([kind, entry]) => ({
          kind,
          jobs: entry.jobs,
          spend: Math.round(entry.spend * 100),
        })).sort((a, b) => b.spend - a.spend),
      },
      discountCodes: Array.from(discountCodes, ([code, entry]) => ({ code, ...entry })).sort(
        (a, b) => b.amount - a.amount
      ),
      failedCount: failedRes.count ?? failedRes.data?.length ?? 0,
      failedFulfillments: (failedRes.data ?? []).map((order) => ({
        id: order.id,
        orderNumber: order.order_number,
        createdAt: order.created_at,
        customerEmail: order.customer_email,
        total: order.total - order.amount_discount,
        channel: order.channel,
      })),
      recentOrders: orders.slice(0, 5).map((order) => ({
        id: order.id,
        orderNumber: order.order_number,
        total: order.total - order.amount_discount,
        status: order.status as OrderStatus,
        channel: order.channel,
        createdAt: order.created_at,
      })),
    },
    error: null,
  };
}
