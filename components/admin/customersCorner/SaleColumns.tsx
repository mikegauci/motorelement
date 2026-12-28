import Link from "next/link";
import { formatCents, formatDate, humanize } from "@/components/admin/orders/format";
import type { Column } from "@/components/admin/ui/DataTable";
import { StatusBadge, type BadgeTone } from "@/components/admin/ui/StatusBadge";
import { carName } from "@/lib/customersCorner/brands";
import { saleState, type SaleState } from "@/lib/customersCorner/commissionState";
import { CORNER_ADMIN_PATH } from "@/lib/customersCorner/path";
import { OWNER_PAYOUTS_PATH } from "@/lib/customersCorner/terms";
import { orderRef } from "@/lib/orders/orderRef";
import type { NamedSale, OwnerSale } from "@/lib/supabase/queries/cornerPayouts";
import { SaleControl } from "./OwnerPayoutControls";

const STATES: Record<SaleState, { label: string; tone: BadgeTone }> = {
  review: { label: "Needs review", tone: "attention" },
  on_hold: { label: "On hold: payment disputed", tone: "warning" },
  comes_off: { label: "Comes off later earnings", tone: "warning" },
  cancelled: { label: "Cancelled", tone: "danger" },
  refunded: { label: "Refunded", tone: "neutral" },
  in_payout: { label: "Paid or in a payout", tone: "success" },
  ready: { label: "Ready", tone: "attention" },
  pending: { label: "Pending", tone: "info" },
};

export function OwnerLink({ id, name }: { id: string; name: string }) {
  return (
    <Link href={`${OWNER_PAYOUTS_PATH}/${id}`} className="text-white underline hover:text-ignition">
      {name}
    </Link>
  );
}

export const ownerColumn: Column<NamedSale> = {
  key: "owner",
  header: "Owner",
  cell: (row) => {
    const person = row.customers_corner_owners.customers;
    return <OwnerLink id={row.owner_id} name={person?.name || person?.email || "Anonymised customer"} />;
  },
};

export const saleColumns: Column<OwnerSale>[] = [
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
    key: "design",
    header: "Design",
    cell: ({ customers_corner_listings: listing, quantity }) => (
      <span className="flex flex-col">
        {listing ? (
          <Link href={`${CORNER_ADMIN_PATH}/${listing.id}`} className="text-white underline hover:text-ignition">
            {carName(listing)}
          </Link>
        ) : (
          "Deleted design"
        )}
        <span className="text-xs text-muted">{quantity} sold</span>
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
  {
    key: "payable",
    header: "Payable from",
    className: "whitespace-nowrap text-muted",
    cell: (row) => (row.payable_at ? formatDate(row.payable_at) : "Not delivered yet"),
  },
  {
    key: "state",
    header: "Status",
    cell: (row) => {
      const { label, tone } = STATES[saleState(row)];
      return (
        <span className="flex flex-col items-start gap-1">
          <StatusBadge tone={tone}>{label}</StatusBadge>
          {row.cancel_reason && (
            <span className="max-w-xs text-xs text-muted">
              {row.cancel_reason}
              {row.decided_by && `, by ${row.decided_by}`}
            </span>
          )}
        </span>
      );
    },
  },
  {
    key: "actions",
    header: "",
    cell: (row) => row.order_id && <SaleControl id={row.id} state={saleState(row)} cancelled={row.status === "cancelled"} />,
  },
];
