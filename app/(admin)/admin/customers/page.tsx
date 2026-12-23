import Link from "next/link";
import { Download, Inbox } from "lucide-react";
import { requireAdmin } from "@/lib/auth/admin";
import { buildListHref, parseListParams, type SearchParams } from "@/lib/admin/list";
import {
  CUSTOMER_CHANNELS,
  CUSTOMER_CONSENT_FILTERS,
  CUSTOMER_SORTABLE,
  getCustomerTagCounts,
  listCustomers,
} from "@/lib/supabase/queries/customers";
import type { CustomerSummary } from "@/types/customer";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { DataTable, type Column } from "@/components/admin/ui/DataTable";
import { ListToolbar } from "@/components/admin/ui/ListToolbar";
import { Pagination } from "@/components/admin/ui/Pagination";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { buttonClass } from "@/components/admin/ui/classes";
import { formatCents, formatDate } from "@/components/admin/orders/format";

export const dynamic = "force-dynamic";

const PATHNAME = "/admin/customers";

const columns: Column<CustomerSummary>[] = [
  {
    key: "name",
    header: "Customer",
    sortKey: "name",
    cell: (customer) => (
      <Link href={`${PATHNAME}/${customer.id}`} className="group flex flex-col">
        <span className="text-white group-hover:text-ignition">
          {customer.anonymisedAt ? "Anonymised" : customer.name || "—"}
        </span>
        <span className="whitespace-nowrap font-mono text-xs text-muted">
          {customer.anonymisedAt ? customer.id.slice(0, 8) : customer.email}
        </span>
      </Link>
    ),
  },
  {
    key: "order_count",
    header: "Orders",
    sortKey: "order_count",
    align: "right",
    className: "font-mono",
    cell: (customer) => customer.orderCount,
  },
  {
    key: "ltv_cents",
    header: "LTV",
    sortKey: "ltv_cents",
    align: "right",
    className: "whitespace-nowrap font-mono",
    cell: (customer) => (
      <span className="flex flex-col items-end">
        {formatCents(customer.ltvCents)}
        {customer.refundedCents > 0 && (
          <span className="text-xs text-muted">−{formatCents(customer.refundedCents)} refunded</span>
        )}
      </span>
    ),
  },
  {
    key: "channels",
    header: "Channel",
    cell: (customer) =>
      customer.channels.length ? (
        <span className="flex flex-wrap gap-1">
          {customer.channels.map((channel) => (
            <StatusBadge key={channel} tone={channel === "web" ? "neutral" : "attention"}>
              {channel}
            </StatusBadge>
          ))}
        </span>
      ) : (
        <span className="text-muted">—</span>
      ),
  },
  {
    key: "tags",
    header: "Tags",
    cell: (customer) =>
      customer.tags.length ? (
        <span className="flex max-w-xs flex-wrap gap-1">
          {customer.tags.map((tag) => (
            <Link
              key={tag}
              href={`${PATHNAME}?tag=${encodeURIComponent(tag)}`}
              className="border border-border px-1.5 py-0.5 font-mono text-xs text-muted hover:border-white/30 hover:text-white"
            >
              {tag}
            </Link>
          ))}
        </span>
      ) : null,
  },
  {
    key: "consent",
    header: "Marketing",
    cell: (customer) =>
      customer.marketingConsent ? (
        <StatusBadge tone="success">Opted in</StatusBadge>
      ) : (
        <span className="font-body text-xs text-muted">No</span>
      ),
  },
  {
    key: "last_order_at",
    header: "Last order",
    sortKey: "last_order_at",
    className: "whitespace-nowrap text-muted",
    cell: (customer) => (customer.lastOrderAt ? formatDate(customer.lastOrderAt) : "—"),
  },
  {
    key: "created_at",
    header: "Joined",
    sortKey: "created_at",
    className: "whitespace-nowrap text-muted",
    cell: (customer) => formatDate(customer.createdAt),
  },
];

export default async function AdminCustomersPage({
  searchParams: pendingSearchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const searchParams = await pendingSearchParams;
  await requireAdmin();
  const tagCounts = await getCustomerTagCounts();
  const tags = (tagCounts.data ?? []).map((row) => row.tag);
  const params = parseListParams(searchParams, {
    sortable: CUSTOMER_SORTABLE,
    defaultSort: { column: "created_at", ascending: false },
    filters: { channel: CUSTOMER_CHANNELS, consent: CUSTOMER_CONSENT_FILTERS, tag: tags },
  });
  const { data, error } = await listCustomers(params);
  const exportHref = buildListHref("/api/admin/customers/export", searchParams, {
    page: null,
    size: null,
  });

  return (
    <AdminPage
      title="Customers"
      description={data ? `${data.total} matching customers` : undefined}
      actions={
        <>
          <Link href="/admin/messages" className={buttonClass.secondary}>
            <Inbox className="h-4 w-4" aria-hidden />
            Messages
          </Link>
          <a href={exportHref} className={buttonClass.secondary}>
            <Download className="h-4 w-4" aria-hidden />
            Export CSV
          </a>
        </>
      }
    >
      <ListToolbar
        searchPlaceholder="Name or email"
        filters={[
          {
            key: "channel",
            label: "Channels",
            options: CUSTOMER_CHANNELS.map((channel) => ({ value: channel, label: channel })),
          },
          {
            key: "consent",
            label: "Consent",
            options: [
              { value: "yes", label: "Opted in" },
              { value: "no", label: "Not opted in" },
            ],
          },
          {
            key: "tag",
            label: "Tags",
            options: (tagCounts.data ?? []).map((row) => ({
              value: row.tag,
              label: `${row.tag} (${row.customers})`,
            })),
          },
        ]}
      />
      {(error || tagCounts.error) && <AdminError message={(error ?? tagCounts.error) as string} />}
      {data && (
        <>
          <DataTable
            columns={columns}
            rows={data.rows}
            rowKey={(customer) => customer.id}
            pathname={PATHNAME}
            searchParams={searchParams}
            sort={params.sort}
            emptyMessage="No customers match."
          />
          <Pagination
            page={params.page}
            pageSize={params.pageSize}
            total={data.total}
            pathname={PATHNAME}
            searchParams={searchParams}
          />
        </>
      )}
    </AdminPage>
  );
}
