import { OrderViews } from "@/components/admin/orders/OrderViews";
import Image from "next/image";
import { RecordList, RecordLink } from "@/components/admin/ui/RecordNavigation";
import Link from "next/link";
import { orderRef } from "@/lib/orders/orderRef";
import { requireAdmin } from "@/lib/auth/admin";
import { buildListHref, parseListParams, type SearchParams } from "@/lib/admin/list";
import {
  listOrders,
  ORDER_ATTENTION_FILTER,
  ORDER_ITEM_FILTERS,
  ORDER_SORTABLE,
} from "@/lib/supabase/queries/orders";
import type { Order, OrderChannel } from "@/types/order";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { DataTable, type Column } from "@/components/admin/ui/DataTable";
import { ListToolbar } from "@/components/admin/ui/ListToolbar";
import { Pagination } from "@/components/admin/ui/Pagination";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { awaitsPrintifyApproval, PRINTIFY_ORDERS_URL } from "@/lib/orders/approval";
import {
  ORDER_STATUSES,
  ORDER_STATUS_TONES,
  formatCents,
  formatDate,
  humanize,
} from "@/components/admin/orders/format";

const PATHNAME = "/admin/orders";

const CHANNELS: (OrderChannel | "direct")[] = ["web", "etsy", "manual", "direct"];

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function dateParam(value: string | string[] | undefined) {
  const single = Array.isArray(value) ? value[0] : value;
  return single && DATE_PATTERN.test(single) && !Number.isNaN(Date.parse(single))
    ? single
    : undefined;
}

const columns: Column<Order>[] = [
  {
    key: "id",
    header: "Order",
    className: "whitespace-nowrap",
    cell: (order) => (
      <RecordLink id={order.id} label={orderRef(order)} className="font-mono underline decoration-border underline-offset-4 hover:text-ignition"
      >
        {orderRef(order)}
        {order.channel !== "web" && (
          <span className="ml-2 font-sub text-xs font-bold uppercase tracking-widest text-ignition">
            {order.channel}
            {order.externalOrderId ? ` #${order.externalOrderId}` : ""}
          </span>
        )}
      </RecordLink>
    ),
  },
  {
    key: "customer",
    header: "Customer",
    cell: (order) => (
      <span className="flex flex-col">
        <span>{order.shippingAddress?.name ?? "—"}</span>
        <span className="font-mono text-xs text-muted">{order.customerEmail ?? "Guest"}</span>
      </span>
    ),
  },
  {
    key: "items",
    header: "Items",
    cell: (order) => {
      const items = order.items ?? [];
      const preview = items[0]?.customization?.thumbnailUrl;
      const designer = items.filter((item) => item.illustrationMode === "designer").length;
      return (
        <span className="flex flex-wrap items-center justify-end gap-2 md:justify-start">
          {preview && <Image src={preview} width={40} height={40} alt="" className="h-10 w-10 rounded-md bg-carbon object-contain" />}
          <span className="font-mono">{items.length}</span>
          {designer > 0 && <StatusBadge tone="attention">{designer} designer</StatusBadge>}
          {order.shippingMethod === "express" && <StatusBadge tone="attention">Express</StatusBadge>}
        </span>
      );
    },
  },
  {
    key: "total",
    header: "Total",
    sortKey: "total",
    align: "right",
    cell: (order) => (
      <span className="flex flex-col items-end font-mono">
        {formatCents(order.total - order.amountDiscount)}
        {order.discountCode && (
          <span className="text-xs text-muted">{order.discountCode}</span>
        )}
        {order.giftCardAmount > 0 && (
          <span className="text-xs text-muted">{formatCents(order.giftCardAmount)} gift card</span>
        )}
      </span>
    ),
  },
  {
    key: "status",
    header: "Status",
    sortKey: "status",
    cell: (order) => (
      <StatusBadge tone={ORDER_STATUS_TONES[order.status] ?? "neutral"}>
        {humanize(order.status)}
      </StatusBadge>
    ),
  },
  {
    key: "printify",
    header: "Printify",
    cell: (order) =>
      order.printifyOrderId ? (
        <span className="flex flex-col">
          {awaitsPrintifyApproval(order) ? (
            <a
              href={PRINTIFY_ORDERS_URL}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-bold text-ignition underline"
            >
              On hold · approve in Printify
            </a>
          ) : (
            <span className="text-xs">{humanize(order.printifyStatus ?? "submitted")}</span>
          )}
          {order.trackingNumber &&
            (order.trackingUrl ? (
              <a
                href={order.trackingUrl}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-xs text-muted underline hover:text-white"
              >
                {order.trackingNumber}
              </a>
            ) : (
              <span className="font-mono text-xs text-muted">{order.trackingNumber}</span>
            ))}
        </span>
      ) : (
        <span className="text-xs text-muted">—</span>
      ),
  },
  {
    key: "created_at",
    header: "Date",
    sortKey: "created_at",
    className: "whitespace-nowrap text-muted",
    cell: (order) => formatDate(order.createdAt),
  },
];

export default async function AdminOrdersPage({
  searchParams: pendingSearchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const searchParams = await pendingSearchParams;
  await requireAdmin();
  const params = parseListParams(searchParams, {
    sortable: ORDER_SORTABLE,
    defaultSort: { column: "created_at", ascending: false },
    filters: {
      status: [ORDER_ATTENTION_FILTER, ...ORDER_STATUSES],
      channel: CHANNELS,
      payment: ["paid"],
      items: ORDER_ITEM_FILTERS,
    },
  });
  const { data, error } = await listOrders(params, {
    from: dateParam(searchParams.from),
    to: dateParam(searchParams.to),
  });

  const query = buildListHref("", searchParams, {});
  const ids = data?.rows.map(row => row.id) ?? [];
  return (
    <AdminPage
      actions={<Link href="/admin/orders/history" className="text-white underline">Historical orders and manual reviews</Link>}
      title="Orders"
      description={data ? `${data.total} matching orders` : undefined}
    >
      <OrderViews />
      <ListToolbar
        searchPlaceholder="Email, name, Etsy # or order ID"
        dateRange
        filters={[
          {
            key: "status",
            label: "Statuses",
            options: [
              { value: ORDER_ATTENTION_FILTER, label: "Needs attention" },
              ...ORDER_STATUSES.map((status) => ({ value: status, label: humanize(status) })),
            ],
          },
          {
            key: "channel",
            label: "Channels",
            options: CHANNELS.map((channel) => ({ value: channel, label: channel === "direct" ? "Web + manual" : channel })),
          },
          {
            key: "payment",
            label: "Payments",
            options: [{ value: "paid", label: "Payment received" }],
          },
          {
            key: "items",
            label: "Item types",
            options: [
              { value: "designer", label: "Has designer items" },
              { value: "ai", label: "AI only" },
            ],
          },
        ]}
      />
      {error && <AdminError message={error} />}
      {data && (
        <RecordList key={query + ids.join()} list={{ path: PATHNAME, query, ids }}>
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
        </RecordList>
      )}
    </AdminPage>
  );
}
