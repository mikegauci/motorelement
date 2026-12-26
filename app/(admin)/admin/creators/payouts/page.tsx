import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { formatCents, formatDate } from "@/components/admin/orders/format";
import { AdminPage } from "@/components/admin/ui/AdminPage";
import { DataTable, type Column } from "@/components/admin/ui/DataTable";
import { Section } from "@/components/admin/ui/Detail";
import { Pagination } from "@/components/admin/ui/Pagination";
import { buttonClass } from "@/components/admin/ui/classes";
import { parseListParams, type SearchParams } from "@/lib/admin/list";
import { requireAdmin } from "@/lib/auth/admin";
import { listPayable, type PayableCreator } from "@/lib/creators/payouts";
import {
  CREATOR_LEAVING_MINIMUM_CENTS,
  CREATOR_MINIMUM_PAYOUT,
  CREATOR_PAYABLE_DAYS,
} from "@/lib/creators/terms";
import { orderRef } from "@/lib/orders/orderRef";
import {
  listLateDeliveries,
  listOpenPayouts,
  listPaidPayouts,
  type LateDelivery,
  type NamedPayout,
} from "@/lib/supabase/queries/creatorPayouts";

export const dynamic = "force-dynamic";

const PATHNAME = "/admin/creators/payouts";

function CreatorLink({ id, name, code }: { id: string; name: string; code?: string }) {
  return (
    <span className="flex flex-col">
      <Link href={`/admin/creators/${id}`} className="text-white underline hover:text-ignition">
        {name}
      </Link>
      {code && <span className="font-mono text-xs text-muted">{code}</span>}
    </span>
  );
}

const payableColumns: Column<PayableCreator>[] = [
  {
    key: "creator",
    header: "Creator",
    cell: ({ creator }) => <CreatorLink id={creator.id} name={creator.name} code={creator.code} />,
  },
  { key: "ready", header: "Ready to pay", cell: ({ balance }) => formatCents(balance.ready) },
  { key: "pending", header: "Still pending", className: "text-muted", cell: ({ balance }) => formatCents(balance.pending) },
  { key: "paypal", header: "PayPal", className: "text-muted", cell: ({ creator }) => creator.paypal_email },
  {
    key: "action",
    header: "",
    cell: ({ creator }) => (
      <Link href={`/admin/creators/${creator.id}`} className={buttonClass.secondary}>
        Check and pay
      </Link>
    ),
  },
];

const openColumns: Column<NamedPayout>[] = [
  {
    key: "creator",
    header: "Creator",
    cell: (row) => <CreatorLink id={row.creator_id} name={row.creators.name} code={row.creators.code} />,
  },
  { key: "amount", header: "Amount", cell: (row) => formatCents(row.amount) },
  { key: "paypal", header: "PayPal", className: "text-muted", cell: (row) => row.paypal_email },
  { key: "started", header: "Started", className: "text-muted", cell: (row) => formatDate(row.created_at) },
  {
    key: "action",
    header: "",
    cell: (row) => (
      <Link href={`/admin/creators/${row.creator_id}`} className={buttonClass.secondary}>
        Finish
      </Link>
    ),
  },
];

const lateColumns: Column<LateDelivery>[] = [
  {
    key: "order",
    header: "Order",
    cell: ({ orders: order }) => (
      <Link href={`/admin/orders/${order.id}`} className="text-white underline hover:text-ignition">
        {orderRef({ id: order.id, orderNumber: order.order_number })}
      </Link>
    ),
  },
  { key: "creator", header: "Creator", cell: (row) => <CreatorLink id={row.creator_id} name={row.creators.name} /> },
  { key: "shipped", header: "Shipped", className: "text-muted", cell: (row) => formatDate(row.orders.shipped_at) },
  { key: "amount", header: "Commission", cell: (row) => formatCents(row.amount) },
];

const paidColumns: Column<NamedPayout>[] = [
  { key: "paid", header: "Paid", cell: (row) => row.paid_at && formatDate(row.paid_at) },
  openColumns[0],
  openColumns[1],
  { key: "reference", header: "Transaction ID", className: "font-mono", cell: (row) => row.paypal_reference ?? "None" },
  { key: "by", header: "Marked by", className: "text-muted", cell: (row) => row.paid_by },
];

export default async function CreatorPayoutsPage({
  searchParams: pendingSearchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const searchParams = await pendingSearchParams;
  await requireAdmin();
  const params = parseListParams(searchParams, {
    sortable: ["paid_at"],
    defaultSort: { column: "paid_at", ascending: false },
  });
  const [payable, open, late, paid] = await Promise.all([
    listPayable(),
    listOpenPayouts(),
    listLateDeliveries(),
    listPaidPayouts(params),
  ]);
  const total = payable.reduce((sum, { balance }) => sum + balance.ready, 0);
  const table = { pathname: PATHNAME, searchParams };

  return (
    <AdminPage
      title="Creator payouts"
      description="Commission you owe creators. You send the money yourself in PayPal."
      actions={
        <Link href="/admin/creators" className={buttonClass.secondary}>
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Creators
        </Link>
      }
    >
      <div className="flex flex-col gap-10">
        <Section
          title={`Ready to pay${total > 0 ? `: ${formatCents(total)}` : ""}`}
          description={`Creators owed ${CREATOR_MINIMUM_PAYOUT} or more, and paused creators owed ${formatCents(CREATOR_LEAVING_MINIMUM_CENTS)} or more. We email you this list on the first Monday of the month.`}
        >
          <DataTable
            {...table}
            columns={payableColumns}
            rows={payable}
            rowKey={(row) => row.creator.id}
            emptyMessage="Nobody to pay right now."
          />
        </Section>
        {open.length > 0 && (
          <Section title="Started, not marked as paid">
            <DataTable {...table} columns={openColumns} rows={open} rowKey={(row) => row.id} />
          </Section>
        )}
        {late.length > 0 && (
          <Section
            title="Waiting for delivery"
            description={`Shipped over ${CREATOR_PAYABLE_DAYS} days ago, but the carrier never reported delivery. Check the tracking, then use Mark as delivered on the order.`}
          >
            <DataTable {...table} columns={lateColumns} rows={late} rowKey={(row) => row.id} />
          </Section>
        )}
        <Section title="Paid">
          <DataTable
            {...table}
            columns={paidColumns}
            rows={paid.rows}
            rowKey={(row) => row.id}
            emptyMessage="Nothing paid yet."
          />
          <Pagination page={params.page} pageSize={params.pageSize} total={paid.total} {...table} />
        </Section>
      </div>
    </AdminPage>
  );
}
