import { Suspense } from "react";
import { WorkQueue } from "@/components/admin/dashboard/WorkQueue";
import Link from "next/link";
import { orderRef } from "@/lib/orders/orderRef";
import type { ReactNode } from "react";
import { requireAdmin } from "@/lib/auth/admin";
import type { SearchParams } from "@/lib/admin/list";
import {
  getDashboardMetrics,
  parseMetricsRange,
  previousRange,
  type DashboardMetrics,
} from "@/lib/supabase/queries/metrics";
import { FAL_PRICE_USD } from "@/lib/generation/jobs";
import { GENERATION_KIND_LABELS } from "@/lib/generation/labels";
import type { OrderStatus } from "@/types/order";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { Section } from "@/components/admin/ui/Detail";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { buttonClass, labelClass } from "@/components/admin/ui/classes";
import {
  ORDER_STATUSES,
  ORDER_STATUS_TONES,
  formatCents,
  formatDateTime,
  humanize,
} from "@/components/admin/orders/format";
import { RangePicker } from "@/components/admin/dashboard/RangePicker";
import { RevenueChart } from "@/components/admin/dashboard/RevenueChart";
import { LiveVisitors } from "@/components/admin/analytics/LiveVisitors";

export const dynamic = "force-dynamic";

function comparison(current: number, previous?: number) {
  if (previous == null || previous === 0) return null;
  const change = ((current - previous) / Math.abs(previous)) * 100;
  return (
    <p className="mt-2 text-xs text-muted">
      <span className={change > 0 ? "text-emerald-400" : change < 0 ? "text-rose-400" : ""}>
        {change > 0 ? "+" : ""}{change.toFixed(1)}%
      </span> vs previous period
    </p>
  );
}

function Stat({
  label,
  value,
  note,
  trend,
  href,
  tone = "default",
}: {
  label: string;
  value: string;
  trend?: ReactNode;
  note?: ReactNode;
  href?: string;
  tone?: "default" | "danger";
}) {
  const body = (
    <div className="h-full border border-border bg-obsidian p-4 sm:p-5">
      <p className={labelClass}>{label}</p>
      <p
        className={`me-stat mt-2 font-heading ${
          tone === "danger" ? "text-redline" : "text-white"
        }`}
      >
        {value}
      </p>
      {trend}
      {note && <p className="mt-1 font-body text-xs text-muted">{note}</p>}
    </div>
  );
  if (!href) return body;
  return (
    <Link href={href} className="block transition-opacity hover:opacity-80">
      {body}
    </Link>
  );
}

function Table({
  headers,
  children,
}: {
  headers: Array<{ label: string; align?: "right" }>;
  children: ReactNode;
}) {
  return (
    <div className="-mx-4 overflow-x-auto sm:mx-0">
      <table className="w-full min-w-[420px] text-left">
        <thead>
          <tr className="border-b border-border">
            {headers.map((header) => (
              <th
                key={header.label}
                scope="col"
                className={`px-4 pb-3 sm:px-0 sm:pr-4 ${labelClass} ${
                  header.align === "right" ? "text-right" : ""
                }`}
              >
                {header.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="font-body text-sm text-white">{children}</tbody>
      </table>
    </div>
  );
}

const cellClass = "px-4 py-3 sm:px-0 sm:pr-4";

function ordersHref(range: { from: string | null; to: string | null }, extra: Record<string, string>) {
  const params = new URLSearchParams(extra);
  if (range.from) params.set("from", range.from.slice(0, 10));
  if (range.to) params.set("to", range.to.slice(0, 10));
  return `/admin/orders?${params.toString()}`;
}

function ChannelRow({
  label,
  metrics,
}: {
  label: string;
  metrics: DashboardMetrics["channels"]["web"];
}) {
  return (
    <tr className="border-b border-border/50">
      <td className={cellClass}>{label}</td>
      <td className={`${cellClass} text-right font-mono`}>{metrics.orders}</td>
      <td className={`${cellClass} text-right font-mono`}>{formatCents(metrics.revenue)}</td>
      <td className={`${cellClass} text-right font-mono`}>{formatCents(metrics.fees)}</td>
      <td className={`${cellClass} text-right font-mono`}>
        {formatCents(metrics.printifyCost + metrics.shipping)}
      </td>
      <td className={`${cellClass} text-right font-mono`}>{formatCents(metrics.profit)}</td>
    </tr>
  );
}

export default async function AdminDashboardPage({
  searchParams: pendingSearchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const searchParams = await pendingSearchParams;
  await requireAdmin();
  const range = parseMetricsRange(searchParams);
  const prior = previousRange(range);
  const [{ data: metrics, error }, previous] = await Promise.all([
    getDashboardMetrics(range),
    prior ? getDashboardMetrics(prior) : null,
  ]);
  const baseline = previous?.data;
  const statusEntries = ORDER_STATUSES.map(
    (status) => [status, metrics?.statusCounts[status] ?? 0] as [OrderStatus, number]
  ).filter(([, count]) => count > 0);

  return (
    <AdminPage title="Dashboard" description={`${range.label} · amounts in USD`} actions={
      <>
        <Link className={buttonClass.secondary} href="/admin/offers">Manage offers</Link>
        <Link className={buttonClass.secondary} href="/admin/studio">Open Studio</Link>
        <Link className={buttonClass.primary} href="/admin/products/new">+ Add product</Link>
      </>
    }>
      {metrics && <Suspense fallback={<div role="status" className="mb-6 rounded-xl bg-obsidian p-5 text-muted">Checking open work…</div>}>
        <WorkQueue failed={metrics.failedCount} />
      </Suspense>}
      <RangePicker
        active={range.preset}
        from={range.preset === "custom" ? range.from : null}
        to={range.preset === "custom" ? range.to : null}
      />

      {error && (
        <div className="mt-6">
          <AdminError message={error} />
        </div>
      )}

      {metrics && (
        <div className="mt-8 flex flex-col gap-5">

          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <Stat
              label="Gross revenue"
              trend={comparison(metrics.grossRevenue, baseline?.grossRevenue)}
              value={formatCents(metrics.grossRevenue)}
              note={
                metrics.discounts > 0
                  ? `After ${formatCents(metrics.discounts)} of discounts`
                  : "Web and manual, after discounts"
              }
            />
            <Stat
              label="Paid orders"
              trend={comparison(metrics.paidOrders, baseline?.paidOrders)}
              value={String(metrics.paidOrders)}
              note="Web and manual orders"
              href={ordersHref(range, { channel: "direct", payment: "paid" })}
            />
            <Stat
              label="Profit"
              trend={comparison(metrics.profit, baseline?.profit)}
              value={formatCents(metrics.profit)}
              note={
                metrics.ordersMissingCosts > 0
                  ? `${metrics.ordersMissingCosts} order(s) still waiting for exact costs. Etsy orders count once their sale price is in`
                  : "Web and Etsy, after fees, Printify, creators, design owners and AI"
              }
              tone={metrics.profit < 0 ? "danger" : "default"}
            />
            <Stat
              label="Average order value"
              value={formatCents(metrics.averageOrderValue)}
              trend={comparison(metrics.averageOrderValue, baseline?.averageOrderValue)}
              note="Web and manual orders"
            />
          </div>

          <details className="rounded-xl border border-border bg-obsidian p-4">
            <summary className="cursor-pointer font-medium">Financial breakdown</summary>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Stat
                label="Net revenue"
                trend={comparison(metrics.netRevenue, baseline?.netRevenue)}
                value={formatCents(metrics.netRevenue)}
                note={`${formatCents(metrics.refunded)} refunded · web and manual`}
              />
              <Stat
                label="Printify cost"
                value={formatCents(metrics.printifyCost + metrics.shippingCost)}
                note={`Includes ${formatCents(metrics.shippingCost)} shipping`}
              />
              <Stat
                label="Payment and Etsy fees"
                value={formatCents(metrics.fees)}
                note={`Stripe ${formatCents(metrics.channels.web.fees)} · Etsy ${formatCents(metrics.channels.etsy.fees)}`}
              />
              <Stat
                label="Creator commission"
                value={formatCents(metrics.creatorCommission)}
                href="/admin/creators/payouts"
                note="On orders in this range, paid or not"
              />
              <Stat
                label="Design owner commission"
                value={formatCents(metrics.cornerCommission)}
                href="/admin/customers-corner/payouts"
                note="Customer’s Corner sales in this range, paid or not"
              />
              <Stat
                label="AI generation spend"
                value={formatCents(metrics.generationSpend)}
                note={`${metrics.generation.jobs} jobs · estimated`}
              />
              <Stat
                label="Discounts given"
                value={formatCents(metrics.discounts)}
                href="/admin/discounts"
                note={`${metrics.discountCodes.reduce((sum, code) => sum + code.orders, 0)} orders used a code`}
              />
            </div>
          </details>

          <div className="grid gap-5 xl:grid-cols-3">
            <div className="min-w-0 xl:col-span-2 [&>section]:h-full">
              <Section title="Revenue">
                <RevenueChart series={metrics.series} />
              </Section>
            </div>
            <Section title="Best sellers" description="Units sold across web and Etsy">
              {metrics.bestSellers.length === 0 && <p className="text-sm text-muted">No sales in this period.</p>}
              {metrics.bestSellers.map((product, index) => (
                <Link key={product.id} href={`/admin/products/${product.id}`}
                  className="flex items-center gap-3 border-b border-border py-3 text-sm last:border-0 hover:text-redline">
                  <span className="text-muted">{index + 1}</span>
                  <span className="truncate">{product.name}</span>
                  <strong className="ml-auto">{product.units}</strong>
                </Link>
              ))}
            </Section>
          </div>

          <Section title="Live visitors" description="People on the storefront right now. Admin pages are not counted.">
            <LiveVisitors variant="card" />
          </Section>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2 [&>*]:min-w-0">
            <Section title="Orders by status" description="Every order created in this range.">
              {statusEntries.length === 0 ? (
                <p className="font-body text-sm text-muted">No orders in this range.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-border/50 border-y border-border/50">
                  {statusEntries.map(([status, count]) => (
                    <li key={status}>
                      <Link
                        href={ordersHref(range, { status })}
                        className="flex items-center justify-between gap-4 py-2.5 hover:bg-white/5"
                      >
                        <StatusBadge tone={ORDER_STATUS_TONES[status]}>{humanize(status)}</StatusBadge>
                        <span className="font-mono text-sm text-white">{count}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Web vs Etsy" description="Paid orders. Etsy covers only orders entered in Studio, converted from the shop's currency to USD.">
              <Table
                headers={[
                  { label: "Channel" },
                  { label: "Orders", align: "right" },
                  { label: "Revenue", align: "right" },
                  { label: "Fees", align: "right" },
                  { label: "Printify", align: "right" },
                  { label: "Profit", align: "right" },
                ]}
              >
                <ChannelRow label="Web" metrics={metrics.channels.web} />
                <ChannelRow label="Etsy" metrics={metrics.channels.etsy} />
              </Table>
            </Section>
          </div>

          <Section
            title="Profit by product"
            description="Fees, shipping and creator commission are shared between the products in each order. AI spend is not included."
          >
            {metrics.productProfit.length === 0 ? (
              <p className="font-body text-sm text-muted">No sales in this range.</p>
            ) : (
              <Table
                headers={[
                  { label: "Product" },
                  { label: "Units", align: "right" },
                  { label: "Revenue", align: "right" },
                  { label: "Profit", align: "right" },
                ]}
              >
                {metrics.productProfit.map((row) => (
                  <tr key={row.id} className="border-b border-border/50">
                    <td className={cellClass}>{row.name}</td>
                    <td className={`${cellClass} text-right font-mono`}>{row.units}</td>
                    <td className={`${cellClass} text-right font-mono`}>{formatCents(row.revenue)}</td>
                    <td className={`${cellClass} text-right font-mono`}>{formatCents(row.profit)}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Section>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2 [&>*]:min-w-0">
            <Section
              title="AI generation"
              description={`${metrics.generation.completed} completed · ${metrics.generation.failed} failed or cancelled · ${metrics.generation.open} unfinished · ${metrics.generation.adminJobs} by admins. Tracking started 9 Dec 2026.`}
            >
              {metrics.generation.byKind.length === 0 ? (
                <p className="font-body text-sm text-muted">No generations logged in this range.</p>
              ) : (
                <Table
                  headers={[
                    { label: "Type" },
                    { label: "Jobs", align: "right" },
                    { label: "Est. spend", align: "right" },
                  ]}
                >
                  {metrics.generation.byKind.map((row) => (
                    <tr key={row.kind} className="border-b border-border/50">
                      <td className={cellClass}>{GENERATION_KIND_LABELS[row.kind] ?? row.kind}</td>
                      <td className={`${cellClass} text-right font-mono`}>{row.jobs}</td>
                      <td className={`${cellClass} text-right font-mono`}>{formatCents(row.spend)}</td>
                    </tr>
                  ))}
                </Table>
              )}
              <p className="mt-3 font-body text-xs text-muted">
                Estimated from the usage OpenAI reports and fal.ai list prices:{" "}
                {Object.entries(FAL_PRICE_USD)
                  .map(([endpoint, price]) => `${endpoint} $${price.toFixed(3)}`)
                  .join(" · ")}
                . Failed and cancelled jobs count as free; unfinished jobs count as billed.
              </p>
            </Section>

            <Section title="Discount codes" description="Paid web orders in this range that used a code.">
              {metrics.discountCodes.length === 0 ? (
                <p className="font-body text-sm text-muted">No discounts used in this range.</p>
              ) : (
                <Table
                  headers={[
                    { label: "Code" },
                    { label: "Orders", align: "right" },
                    { label: "Discount", align: "right" },
                  ]}
                >
                  {metrics.discountCodes.map((row) => (
                    <tr key={row.code} className="border-b border-border/50">
                      <td className={`${cellClass} font-mono`}>{row.code}</td>
                      <td className={`${cellClass} text-right font-mono`}>{row.orders}</td>
                      <td className={`${cellClass} text-right font-mono`}>{formatCents(row.amount)}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </Section>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2 [&>*]:min-w-0">
            <Section title="Failed fulfillments" description="Orders Printify rejected. Retry them from the order page.">
              {metrics.failedFulfillments.length === 0 ? (
                <p className="font-body text-sm text-muted">Nothing has failed.</p>
              ) : (
                <Table
                  headers={[{ label: "Order" }, { label: "Customer" }, { label: "Created" }]}
                >
                  {metrics.failedFulfillments.map((order) => (
                    <tr key={order.id} className="border-b border-border/50">
                      <td className={cellClass}>
                        <Link
                          href={`/admin/orders/${order.id}`}
                          className="font-mono text-ignition hover:underline"
                        >
                          {orderRef(order)}
                        </Link>
                      </td>
                      <td className={`${cellClass} break-all text-muted`}>
                        {order.customerEmail ?? "—"}
                      </td>
                      <td className={`${cellClass} text-muted`}>{formatDateTime(order.createdAt)}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </Section>

            <Section
              title="Recent orders"
              actions={
                <Link
                  href="/admin/orders"
                  className="font-sub text-xs font-bold uppercase tracking-widest text-muted hover:text-white"
                >
                  All orders
                </Link>
              }
            >
              {metrics.recentOrders.length === 0 ? (
                <p className="font-body text-sm text-muted">No orders in this range.</p>
              ) : (
                <Table
                  headers={[
                    { label: "Order" },
                    { label: "Status" },
                    { label: "Total", align: "right" },
                  ]}
                >
                  {metrics.recentOrders.map((order) => (
                    <tr key={order.id} className="border-b border-border/50">
                      <td className={cellClass}>
                        <Link
                          href={`/admin/orders/${order.id}`}
                          className="font-mono text-white hover:text-ignition"
                        >
                          {orderRef(order)}
                        </Link>
                        <span className="ml-2 font-sub text-xs uppercase tracking-widest text-muted">
                          {order.channel}
                        </span>
                      </td>
                      <td className={cellClass}>
                        <StatusBadge tone={ORDER_STATUS_TONES[order.status]}>
                          {humanize(order.status)}
                        </StatusBadge>
                      </td>
                      <td className={`${cellClass} text-right font-mono`}>
                        {order.channel === "etsy" ? "—" : formatCents(order.total)}
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
            </Section>
          </div>
        </div>
      )}
    </AdminPage>
  );
}
