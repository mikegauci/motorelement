import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { OwnerLink, ownerColumn, saleColumns } from "@/components/admin/customersCorner/SaleColumns";
import { formatCents, formatDate } from "@/components/admin/orders/format";
import { AdminPage } from "@/components/admin/ui/AdminPage";
import { DataTable, type Column } from "@/components/admin/ui/DataTable";
import { Section } from "@/components/admin/ui/Detail";
import { Pagination } from "@/components/admin/ui/Pagination";
import { buttonClass } from "@/components/admin/ui/classes";
import { parseListParams, type SearchParams } from "@/lib/admin/list";
import { requireAdmin } from "@/lib/auth/admin";
import { isPayable, ownerName, ownersWithBalances, type OwnerWithBalance } from "@/lib/customersCorner/ownerPayouts";
import { CORNER_ADMIN_PATH } from "@/lib/customersCorner/path";
import { OWNER_MINIMUM_PAYOUT, OWNER_PAYABLE_DAYS, OWNER_PAYOUTS_PATH } from "@/lib/customersCorner/terms";
import {
  listLateSales,
  listOpenOwnerPayouts,
  listPaidOwnerPayouts,
  listSalesInReview,
  type NamedOwnerPayout,
  type NamedSale,
} from "@/lib/supabase/queries/cornerPayouts";

export const dynamic = "force-dynamic";

const METHODS: Record<string, string> = { paypal: "PayPal", credit: "Store credit" };

const payoutName = (row: NamedOwnerPayout) => {
  const person = row.customers_corner_owners.customers;
  return person?.name || person?.email || "Anonymised customer";
};

const ownerColumns: Column<OwnerWithBalance>[] = [
  { key: "owner", header: "Owner", cell: ({ owner }) => <OwnerLink id={owner.id} name={ownerName(owner)} /> },
  { key: "ready", header: "Ready", cell: ({ balance }) => formatCents(balance.ready) },
  { key: "pending", header: "Pending", className: "text-muted", cell: ({ balance }) => formatCents(balance.pending) },
  { key: "paid", header: "Paid", className: "text-muted", cell: ({ balance }) => formatCents(balance.paid) },
  { key: "credited", header: "Store credit", className: "text-muted", cell: ({ balance }) => formatCents(balance.credited) },
  {
    key: "method",
    header: "Paid by",
    className: "text-muted",
    cell: ({ owner }) => (owner.erased_at ? "Anonymised" : METHODS[owner.payout_method ?? ""] ?? "Not chosen yet"),
  },
];

const payableColumns: Column<OwnerWithBalance>[] = [
  ownerColumns[0],
  ownerColumns[1],
  ownerColumns[2],
  { key: "paypal", header: "PayPal", className: "text-muted", cell: ({ owner }) => owner.paypal_email },
  {
    key: "action",
    header: "",
    cell: ({ owner }) => (
      <Link href={`${OWNER_PAYOUTS_PATH}/${owner.id}`} className={buttonClass.secondary}>
        Check and pay
      </Link>
    ),
  },
];

const openColumns: Column<NamedOwnerPayout>[] = [
  { key: "owner", header: "Owner", cell: (row) => <OwnerLink id={row.owner_id} name={payoutName(row)} /> },
  { key: "amount", header: "Amount", cell: (row) => formatCents(row.amount) },
  { key: "paypal", header: "PayPal", className: "text-muted", cell: (row) => row.paypal_email },
  { key: "started", header: "Started", className: "text-muted", cell: (row) => formatDate(row.created_at) },
  {
    key: "action",
    header: "",
    cell: (row) => (
      <Link href={`${OWNER_PAYOUTS_PATH}/${row.owner_id}`} className={buttonClass.secondary}>
        Finish
      </Link>
    ),
  },
];

const paidColumns: Column<NamedOwnerPayout>[] = [
  { key: "paid", header: "Paid", cell: (row) => row.paid_at && formatDate(row.paid_at) },
  openColumns[0],
  openColumns[1],
  {
    key: "method",
    header: "Paid by",
    cell: (row) => (row.method === "credit" && row.amount < 0 ? "Store credit taken back" : METHODS[row.method]),
  },
  { key: "reference", header: "Transaction ID", className: "font-mono", cell: (row) => row.paypal_reference ?? "" },
  { key: "by", header: "Marked by", className: "text-muted", cell: (row) => row.paid_by ?? "Automatic" },
];

const namedSaleColumns = [ownerColumn, ...(saleColumns as Column<NamedSale>[])].map((column) => ({ ...column, sortKey: undefined }));

export default async function CornerPayoutsPage({ searchParams: pending }: { searchParams: Promise<SearchParams> }) {
  const searchParams = await pending;
  await requireAdmin();
  const params = parseListParams(searchParams, {
    sortable: ["paid_at"],
    defaultSort: { column: "paid_at", ascending: false },
  });
  const [owners, review, open, late, paid] = await Promise.all([
    ownersWithBalances(),
    listSalesInReview(),
    listOpenOwnerPayouts(),
    listLateSales(),
    listPaidOwnerPayouts(params),
  ]);
  const payable = owners.filter(isPayable);
  const total = payable.reduce((sum, { balance }) => sum + balance.ready, 0);
  const table = { pathname: OWNER_PAYOUTS_PATH, searchParams };

  return (
    <AdminPage
      title="Design owner payouts"
      description="Commission from Customer's Corner sales. You send PayPal money yourself. Store credit is added automatically."
      actions={
        <Link href={CORNER_ADMIN_PATH} className={buttonClass.secondary}>
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Listed designs
        </Link>
      }
    >
      <div className="flex flex-col gap-10">
        {review.length > 0 && (
          <Section
            title="Sales to review"
            description="These orders go to an address the design's owner has used, so they may be the owner's own order. Nothing is paid until you decide."
          >
            <DataTable {...table} columns={namedSaleColumns} rows={review} rowKey={(row) => row.id} />
          </Section>
        )}
        <Section
          title={`Ready to pay${total > 0 ? `: ${formatCents(total)}` : ""}`}
          description={`Owners who chose PayPal and have at least ${OWNER_MINIMUM_PAYOUT} ready.`}
        >
          <DataTable
            {...table}
            columns={payableColumns}
            rows={payable}
            rowKey={({ owner }) => owner.id}
            emptyMessage="Nobody is ready to be paid."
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
            description={`Shipped over ${OWNER_PAYABLE_DAYS} days ago, but the carrier never reported delivery. Check the tracking, then use Mark as delivered on the order.`}
          >
            <DataTable {...table} columns={namedSaleColumns} rows={late} rowKey={(row) => row.id} />
          </Section>
        )}
        <Section title="All owners with sales">
          <DataTable
            {...table}
            columns={ownerColumns}
            rows={owners}
            rowKey={({ owner }) => owner.id}
            emptyMessage="No listed design has been sold yet."
          />
        </Section>
        <Section title="Paid">
          <DataTable {...table} columns={paidColumns} rows={paid.rows} rowKey={(row) => row.id} emptyMessage="Nothing paid yet." />
          <Pagination page={params.page} pageSize={params.pageSize} total={paid.total} {...table} />
        </Section>
      </div>
    </AdminPage>
  );
}
