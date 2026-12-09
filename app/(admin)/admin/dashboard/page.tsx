import Link from "next/link";
import type { ReactNode } from "react";
import { requireAdmin } from "@/lib/auth/admin";
import type { SearchParams } from "@/lib/admin/list";
import {
  getDashboardMetrics,
  parseMetricsRange,
  type DashboardMetrics,
} from "@/lib/supabase/queries/metrics";
import { FAL_PRICE_USD, GENERATION_KIND_LABELS } from "@/lib/generation/jobs";
import type { OrderStatus } from "@/types/order";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { Section } from "@/components/admin/ui/Detail";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { labelClass } from "@/components/admin/ui/classes";
import {
  ORDER_STATUSES,
  ORDER_STATUS_TONES,
  formatCents,
  formatDateTime,
  humanize,
} from "@/components/admin/orders/format";
import { RangePicker } from "@/components/admin/dashboard/RangePicker";
import { RevenueChart } from "@/components/admin/dashboard/RevenueChart";

export const dynamic = "force-dynamic";

function Stat({
  label,
  value,
  note,
  href,
  tone = "default",
}: {
  label: string;
  value: string;
  note?: ReactNode;
  href?: string;
  tone?: "default" | "danger";
}) {
  const body = (
    <div className="h-full border border-border bg-obsidian p-4 sm:p-5">
      <p className={labelClass}>{label}</p>
      <p
        className={`mt-2 font-heading text-3xl sm:text-4xl ${
          tone === "danger" ? "text-redline" : "text-white"
        }`}
      >
        {value}
      </p>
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
  revenueNote,
}: {
  label: string;
  metrics: DashboardMetrics["channels"]["web"];
  revenueNote?: string;
}) {
  return (
    <tr className="border-b border-border/50">
      <td className={cellClass}>{label}</td>
      <td className={`${cellClass} text-right font-mono`}>{metrics.orders}</td>
      <td className={`${cellClass} text-right font-mono`}>
        {revenueNote ? <span className="text-muted">{revenueNote}</span> : formatCents(metrics.revenue)}
      </td>
      <td className={`${cellClass} text-right font-mono`}>{formatCents(metrics.printifyCost)}</td>
    </tr>
  );
}

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  await requireAdmin();
  const range = parseMetricsRange(searchParams);
  const { data: metrics, error } = await getDashboardMetrics(range);
  const statusEntries = ORDER_STATUSES.map(
    (status) => [status, metrics?.statusCounts[status] ?? 0] as [OrderStatus, number]
  ).filter(([, count]) => count > 0);

  return (
    <AdminPage title="Dashboard" description={`${range.label} · amounts in USD`}>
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
        <div className="mt-8 flex flex-col gap-10">
          {metrics.truncated && (
            <AdminError message="This range has more rows than the dashboard reads at once. Pick a shorter range for exact totals." />
          )}

          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <Stat
              label="Gross revenue"
              value={formatCents(metrics.grossRevenue)}
              note={
                metrics.discounts > 0
                  ? `After ${formatCents(metrics.discounts)} of discounts`
                  : "Web orders, after discounts"
              }
            />
            <Stat
              label="Net revenue"
              value={formatCents(metrics.netRevenue)}
              note={`${formatCents(metrics.refunded)} refunded · before Stripe fees`}
            />
            <Stat
              label="Paid orders"
              value={String(metrics.paidOrders)}
              note={`AOV ${formatCents(metrics.averageOrderValue)}`}
              href={ordersHref(range, { channel: "web" })}
            />
            <Stat
              label="Est. margin"
              value={formatCents(metrics.estimatedMargin)}
              note="Net − Printify cost − AI spend"
              tone={metrics.estimatedMargin < 0 ? "danger" : "default"}
            />
            <Stat
              label="Printify cost"
              value={formatCents(metrics.printifyCost)}
              note={
                metrics.itemsMissingCost > 0
                  ? `${metrics.itemsMissingCost} item(s) without a cost · excl. shipping`
                  : "Product cost, excl. shipping"
              }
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
            <Stat
              label="Failed fulfillments"
              value={String(metrics.failedFulfillments.length)}
              note="Open now, any date"
              href="/admin/orders?status=fulfillment_failed"
              tone={metrics.failedFulfillments.length > 0 ? "danger" : "default"}
            />
          </div>

          <Section title="Revenue">
            <RevenueChart series={metrics.series} />
          </Section>

          <div className="grid grid-cols-1 gap-10 lg:grid-cols-2 [&>*]:min-w-0">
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

            <Section title="Web vs Etsy" description="Paid orders. Etsy collects its own payments, so only its Printify cost is tracked.">
              <Table
                headers={[
                  { label: "Channel" },
                  { label: "Orders", align: "right" },
                  { label: "Revenue", align: "right" },
                  { label: "Printify cost", align: "right" },
                ]}
              >
                <ChannelRow label="Web" metrics={metrics.channels.web} />
                <ChannelRow label="Etsy" metrics={metrics.channels.etsy} revenueNote="On Etsy" />
              </Table>
            </Section>
          </div>

          <div className="grid grid-cols-1 gap-10 lg:grid-cols-2 [&>*]:min-w-0">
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
                Estimated from fal.ai list prices:{" "}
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

          <div className="grid grid-cols-1 gap-10 lg:grid-cols-2 [&>*]:min-w-0">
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
                          #{order.id.slice(0, 8)}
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
                          #{order.id.slice(0, 8)}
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
