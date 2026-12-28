import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { FinishOwnerPayout, StartOwnerPayout } from "@/components/admin/customersCorner/OwnerPayoutControls";
import { saleColumns } from "@/components/admin/customersCorner/SaleColumns";
import { formatCents, formatDate } from "@/components/admin/orders/format";
import { AdminPage } from "@/components/admin/ui/AdminPage";
import { DataTable, type Column } from "@/components/admin/ui/DataTable";
import { Panel, Row, Section } from "@/components/admin/ui/Detail";
import { Pagination } from "@/components/admin/ui/Pagination";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { buttonClass } from "@/components/admin/ui/classes";
import { isUuid, parseListParams, type SearchParams } from "@/lib/admin/list";
import { requireAdmin } from "@/lib/auth/admin";
import { payoutContribution } from "@/lib/customersCorner/commissionState";
import { getOwner, ownerBalance, ownerCredit, paypalChangeOpen, type OwnerPayout } from "@/lib/customersCorner/owners";
import { ownerName } from "@/lib/customersCorner/ownerPayouts";
import { OWNER_MINIMUM_PAYOUT, OWNER_MINIMUM_PAYOUT_CENTS, OWNER_PAYOUTS_PATH } from "@/lib/customersCorner/terms";
import { isStripeTestMode } from "@/lib/stripe/client";
import {
  listDueSales,
  listOwnerPayouts,
  listOwnerSales,
  listPayoutSales,
  SALE_SORTABLE,
  type OwnerSale,
} from "@/lib/supabase/queries/cornerPayouts";

export const dynamic = "force-dynamic";

const payoutColumns: Column<OwnerPayout>[] = [
  { key: "paid", header: "Paid", cell: (row) => row.paid_at && formatDate(row.paid_at) },
  { key: "amount", header: "Amount", cell: (row) => formatCents(row.amount) },
  {
    key: "method",
    header: "Paid by",
    cell: (row) => (row.method === "paypal" ? "PayPal" : row.amount < 0 ? "Store credit taken back" : "Store credit"),
  },
  { key: "reference", header: "Transaction ID", className: "font-mono", cell: (row) => row.paypal_reference ?? "" },
  { key: "by", header: "Marked by", className: "text-muted", cell: (row) => row.paid_by ?? "Automatic" },
];

export default async function CornerOwnerPage({
  params: pendingParams,
  searchParams: pendingSearchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const [{ id }, searchParams] = await Promise.all([pendingParams, pendingSearchParams]);
  await requireAdmin();
  const owner = isUuid(id) ? await getOwner(id) : null;
  if (!owner) notFound();
  const params = parseListParams(searchParams, {
    sortable: SALE_SORTABLE,
    defaultSort: { column: "created_at", ascending: false },
  });
  const [balance, credit, sales, payouts, due] = await Promise.all([
    ownerBalance(owner),
    ownerCredit(owner),
    listOwnerSales(owner.id, params),
    listOwnerPayouts(owner.id),
    listDueSales(owner.id),
  ]);
  const open = payouts.find(({ status }) => status === "open") ?? null;
  const lines = open ? await listPayoutSales(open.id) : [];
  const saved = new Map(lines.map((line) => [line.customers_corner_commissions.id, line.amount]));
  const name = ownerName(owner);
  const table = { pathname: `${OWNER_PAYOUTS_PATH}/${owner.id}`, searchParams };
  const sameMode = owner.test_mode === isStripeTestMode();
  const canPay = owner.payout_method === "paypal" && balance.ready >= OWNER_MINIMUM_PAYOUT_CENTS;

  return (
    <AdminPage
      title={name}
      description={owner.test_mode ? <StatusBadge>Test</StatusBadge> : "Design owner"}
      actions={
        <Link href={OWNER_PAYOUTS_PATH} className={buttonClass.secondary}>
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Payouts
        </Link>
      }
    >
      <div className="flex flex-col gap-10">
        <div className="grid gap-4 md:grid-cols-2">
          <Panel title="Details">
            <Row label="Customer">
              <Link href={`/admin/customers/${owner.customer_id}`} className="underline underline-offset-4">
                Open
              </Link>
            </Row>
            <Row label="Paid by">
              {owner.erased_at
                ? "Anonymised"
                : owner.payout_method === "credit"
                  ? "Store credit"
                  : owner.payout_method === "paypal"
                    ? `PayPal, ${owner.paypal_email}`
                    : "Not chosen yet"}
            </Row>
            {owner.new_paypal_email && (
              <Row label="Waiting for them to confirm">
                {owner.new_paypal_email}
                {!paypalChangeOpen(owner) && " (link expired)"}
              </Row>
            )}
            {credit && (
              <Row label="Store credit left">
                <Link href={`/admin/gift-cards/${credit.id}`} className="underline underline-offset-4">
                  {formatCents(credit.available)}, code ending {credit.last4}
                </Link>
              </Row>
            )}
          </Panel>
          <Panel title="Commission">
            <Row label="Pending">{formatCents(balance.pending)}</Row>
            <Row label="Ready">{formatCents(balance.ready)}</Row>
            {balance.sending > 0 && <Row label="In an open payout">{formatCents(balance.sending)}</Row>}
            <Row label="Paid by PayPal">{formatCents(balance.paid)}</Row>
            <Row label="Given as store credit">{formatCents(balance.credited)}</Row>
            {balance.ready < 0 && (
              <span className="text-xs text-muted">Refunded after it was paid. It comes off later earnings.</span>
            )}
          </Panel>
        </div>

        {sameMode && !owner.erased_at && (
          <Section
            title={open ? "Open payout" : "Next payout"}
            description={
              open
                ? `Send ${formatCents(open.amount)} in USD to ${open.paypal_email} in PayPal, then mark it as paid.`
                : owner.payout_method === "credit"
                  ? "Store credit is added automatically when a sale is ready."
                  : owner.payout_method === null
                    ? "They haven't chosen PayPal or store credit yet, so the money waits."
                    : canPay
                      ? "Check these sales before you pay."
                      : `PayPal payouts start at ${OWNER_MINIMUM_PAYOUT}.`
            }
            actions={
              open ? (
                <FinishOwnerPayout payoutId={open.id} amount={open.amount} paypalEmail={open.paypal_email ?? ""} />
              ) : (
                canPay && <StartOwnerPayout ownerId={owner.id} name={name} amount={balance.ready} />
              )
            }
          >
            {open && open.paypal_email !== owner.paypal_email && (
              <p role="alert" className="mb-4 font-body text-sm text-redline">
                They changed their PayPal email after this payout started. If you haven&apos;t sent it, cancel it and start again.
              </p>
            )}
            <DataTable
              {...table}
              columns={saleColumns.map<Column<OwnerSale>>((column) =>
                column.key === "amount"
                  ? {
                      key: "contribution",
                      header: "In this payout",
                      cell: (row) => formatCents(saved.get(row.id) ?? payoutContribution(row)),
                    }
                  : { ...column, sortKey: undefined }
              )}
              rows={open ? lines.map((line) => line.customers_corner_commissions) : due}
              rowKey={(row) => row.id}
              emptyMessage="No sales are ready to pay."
            />
          </Section>
        )}

        <Section title="All sales" description="The owner's own orders earn nothing and aren't listed.">
          <DataTable
            {...table}
            columns={saleColumns}
            rows={sales.rows}
            rowKey={(row) => row.id}
            sort={params.sort}
            emptyMessage="No sales yet."
          />
          <Pagination page={params.page} pageSize={params.pageSize} total={sales.total} {...table} />
        </Section>

        <Section title="Payouts">
          <DataTable
            {...table}
            columns={payoutColumns}
            rows={payouts.filter(({ status }) => status === "paid")}
            rowKey={(row) => row.id}
            emptyMessage="Nothing paid yet."
          />
        </Section>
      </div>
    </AdminPage>
  );
}
