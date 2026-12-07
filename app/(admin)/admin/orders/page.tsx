import { requireAdmin } from "@/lib/auth/admin";
import { parseListParams, type SearchParams } from "@/lib/admin/list";
import { listOrders, ORDER_SORTABLE } from "@/lib/supabase/queries/orders";
import type { Order, OrderChannel, OrderStatus } from "@/types/order";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { DataTable, type Column } from "@/components/admin/ui/DataTable";
import { ListToolbar } from "@/components/admin/ui/ListToolbar";
import { Pagination } from "@/components/admin/ui/Pagination";
import { StatusBadge, type BadgeTone } from "@/components/admin/ui/StatusBadge";

const PATHNAME = "/admin/orders";

const STATUS_TONES: Record<OrderStatus, BadgeTone> = {
  pending: "warning",
  paid: "success",
  awaiting_artwork: "attention",
  in_production: "info",
  shipped: "progress",
  delivered: "success",
  cancelled: "danger",
  expired: "neutral",
  refunded: "neutral",
  fulfillment_failed: "danger",
};

const STATUSES = Object.keys(STATUS_TONES) as OrderStatus[];
const CHANNELS: OrderChannel[] = ["web", "etsy", "manual"];

function formatPrice(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

function humanize(value: string) {
  return value.replace(/_/g, " ");
}

const columns: Column<Order>[] = [
  {
    key: "id",
    header: "Order",
    className: "whitespace-nowrap",
    cell: (order) => (
      <span className="font-mono">
        {order.id.slice(0, 8)}
        {order.channel !== "web" && (
          <span className="ml-2 font-sub text-xs font-bold uppercase tracking-widest text-ignition">
            {order.channel}
            {order.externalOrderId ? ` #${order.externalOrderId}` : ""}
          </span>
        )}
      </span>
    ),
  },
  {
    key: "customer",
    header: "Customer",
    cell: (order) => (
      <span className="font-mono text-muted">{order.customerEmail ?? "Guest"}</span>
    ),
  },
  {
    key: "items",
    header: "Items",
    align: "right",
    cell: (order) => <span className="font-mono">{order.items?.length ?? 0}</span>,
  },
  {
    key: "total",
    header: "Total",
    sortKey: "total",
    align: "right",
    cell: (order) => <span className="font-mono">{formatPrice(order.total)}</span>,
  },
  {
    key: "status",
    header: "Status",
    sortKey: "status",
    cell: (order) => (
      <StatusBadge tone={STATUS_TONES[order.status] ?? "neutral"}>
        {humanize(order.status)}
      </StatusBadge>
    ),
  },
  {
    key: "created_at",
    header: "Date",
    sortKey: "created_at",
    className: "whitespace-nowrap text-muted",
    cell: (order) => new Date(order.createdAt).toLocaleDateString(),
  },
];

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  await requireAdmin();
  const params = parseListParams(searchParams, {
    sortable: ORDER_SORTABLE,
    defaultSort: { column: "created_at", ascending: false },
    filters: { status: STATUSES, channel: CHANNELS },
  });
  const { data, error } = await listOrders(params);

  return (
    <AdminPage
      title="Orders"
      description={data ? `${data.total} matching orders` : undefined}
    >
      <ListToolbar
        searchPlaceholder="Email, Etsy # or order id"
        filters={[
          {
            key: "status",
            label: "Statuses",
            options: STATUSES.map((status) => ({ value: status, label: humanize(status) })),
          },
          {
            key: "channel",
            label: "Channels",
            options: CHANNELS.map((channel) => ({ value: channel, label: channel })),
          },
        ]}
      />
      {error && <AdminError message={error} />}
      {data && (
        <>
          <DataTable
            columns={columns}
            rows={data.rows}
            rowKey={(order) => order.id}
            pathname={PATHNAME}
            searchParams={searchParams}
            sort={params.sort}
            emptyMessage="No orders match."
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
