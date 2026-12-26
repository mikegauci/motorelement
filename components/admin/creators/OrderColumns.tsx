import Link from "next/link";
import { formatCents, formatDate, humanize } from "@/components/admin/orders/format";
import type { Column } from "@/components/admin/ui/DataTable";
import { StatusBadge, type BadgeTone } from "@/components/admin/ui/StatusBadge";
import { orderRef } from "@/lib/orders/orderRef";
import type { CreatorOrder } from "@/lib/supabase/queries/creatorPayouts";
import { CommissionControl } from "./CreatorRecordActions";

function commissionState(row: CreatorOrder, now: number): { label: string; tone: BadgeTone } {
  if (row.amount < row.paid_out) return { label: "Comes off next payout", tone: "warning" };
  if (row.cancelled_at) return { label: "Cancelled", tone: "danger" };
  if (row.amount === 0) return { label: "Refunded", tone: "neutral" };
  if (row.amount === row.paid_out) return { label: "In a payout", tone: "success" };
  if (row.payable_at && Date.parse(row.payable_at) <= now) return { label: "Ready", tone: "attention" };
  return { label: "Pending", tone: "info" };
}

function payableText(row: CreatorOrder) {
  if (row.payable_at) return formatDate(row.payable_at);
  return "Not delivered yet";
}

export const orderColumns: Column<CreatorOrder>[] = [
  {
    key: "order",
    header: "Order",
    cell: ({ orders: order }) =>
      order ? (
        <span className="flex flex-col">
          <Link href={`/admin/orders/${order.id}`} className="text-white underline hover:text-ignition">
            {orderRef({ id: order.id, orderNumber: order.order_number })}
          </Link>
          <span className="text-xs text-muted">
            {humanize(order.status)}
            {order.paid_at && `, paid ${formatDate(order.paid_at)}`}
          </span>
        </span>
      ) : (
        "Deleted"
      ),
  },
  {
    key: "products",
    header: "Paid for products",
    cell: ({ orders: order }) =>
      order && (
        <span className="flex flex-col">
          <span>{formatCents(order.total - order.amount_shipping - order.amount_discount)}</span>
          {order.amount_refunded > 0 && (
            <span className="text-xs text-redline">{formatCents(order.amount_refunded)} refunded</span>
          )}
          {!order.discount_code && <span className="text-xs text-muted">Bundle price</span>}
        </span>
      ),
  },
  {
    key: "amount",
    header: "Commission",
    sortKey: "amount",
    cell: (row) => (
      <span className="flex flex-col">
        <span>
          {formatCents(row.amount)} <span className="text-xs text-muted">{row.rate}%</span>
        </span>
        {row.amount !== row.earned && <span className="text-xs text-muted">Was {formatCents(row.earned)}</span>}
      </span>
    ),
  },
  { key: "payable", header: "Payable from", className: "whitespace-nowrap text-muted", cell: payableText },
  {
    key: "state",
    header: "Status",
    cell: (row) => {
      const { label, tone } = commissionState(row, Date.now());
      return (
        <span className="flex flex-col items-start gap-1">
          <StatusBadge tone={tone}>{label}</StatusBadge>
          {row.cancel_reason && (
            <span className="max-w-xs text-xs text-muted">
              {row.cancel_reason}, by {row.cancelled_by}
            </span>
          )}
        </span>
      );
    },
  },
  {
    key: "actions",
    header: "",
    cell: (row) => row.order_id && <CommissionControl orderId={row.order_id} cancelled={row.cancelled_at !== null} />,
  },
];
