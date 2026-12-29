import { renderTime } from "@/lib/renderTime";
import { payoutContribution } from "@/lib/creators/commissionState";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ChangePaypal, EraseCreator } from "@/components/admin/creators/CreatorRecordActions";
import { CreatorStatus } from "@/components/admin/creators/CreatorStatus";
import { orderColumns } from "@/components/admin/creators/OrderColumns";
import { FinishPayout, StartPayout } from "@/components/admin/creators/PayoutControls";
import { formatCents, formatDate } from "@/components/admin/orders/format";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { DataTable, type Column } from "@/components/admin/ui/DataTable";
import { Panel, Row, Section } from "@/components/admin/ui/Detail";
import { Pagination } from "@/components/admin/ui/Pagination";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { buttonClass } from "@/components/admin/ui/classes";
import { isUuid, parseListParams, type SearchParams } from "@/lib/admin/list";
import { requireAdmin } from "@/lib/auth/admin";
import { creatorBalance } from "@/lib/creators/balances";
import { countryName } from "@/lib/creators/countries";
import { getCreator } from "@/lib/creators/creators";
import { minimumPayout, type PayoutRow } from "@/lib/creators/payouts";
import { isStripeTestMode } from "@/lib/stripe/client";
import type { CreatorSummary } from "@/lib/supabase/queries/creators";
import {
  COMMISSION_SORTABLE,
  type CreatorOrder,
  listCreatorOrders,
  listCreatorPayouts,
  listPayoutLines,
  listUnpaidCreatorOrders,
} from "@/lib/supabase/queries/creatorPayouts";

export const dynamic = "force-dynamic";

const payoutColumns: Column<PayoutRow>[] = [
  { key: "paid", header: "Paid", cell: (row) => row.paid_at && formatDate(row.paid_at) },
  { key: "amount", header: "Amount", cell: (row) => formatCents(row.amount) },
  { key: "paypal", header: "PayPal", className: "text-muted", cell: (row) => row.paypal_email ?? "Erased" },
  { key: "reference", header: "Transaction ID", className: "font-mono", cell: (row) => row.paypal_reference ?? "None" },
  { key: "by", header: "Marked by", className: "text-muted", cell: (row) => row.paid_by },
  {
    key: "email",
    header: "Email",
    className: "text-muted",
    cell: (row) => (row.email_sent_at ? "Sent" : `Not sent${row.email_error ? `: ${row.email_error}` : ""}`),
  },
];

export default async function AdminCreatorPage({
  params: pendingParams,
  searchParams: pendingSearchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const [{ id }, searchParams] = await Promise.all([pendingParams, pendingSearchParams]);
  await requireAdmin();
  const creator = isUuid(id) ? await getCreator(id) : null;
  if (!creator) notFound();

  const pathname = `/admin/creators/${creator.id}`;
  const params = parseListParams(searchParams, {
    sortable: COMMISSION_SORTABLE,
    defaultSort: { column: "created_at", ascending: false },
  });
  const [balance, unpaid, orders, payouts] = await Promise.all([
    creatorBalance(creator),
    listUnpaidCreatorOrders(creator.id),
    listCreatorOrders(creator.id, params),
    listCreatorPayouts(creator.id),
  ]);
  const open = payouts.find((payout) => payout.status === "open") ?? null;
  const openLines = open ? await listPayoutLines(open.id) : [];
  const active = creator.status === "approved" || creator.status === "paused";
  const sameMode = creator.test_mode === isStripeTestMode();
  const minimum = minimumPayout(creator.status);
  const owed = balance.pending + Math.max(0, balance.ready);
  const savedAmounts = new Map(openLines.map(line => [line.creator_commissions.id, line.amount]));
  const payoutOrders = open ? openLines.map((line) => line.creator_commissions) : unpaid;

  return (
    <AdminPage
      title={creator.name}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-white">{creator.code}</span>
          <CreatorStatus status={creator.status as CreatorSummary["status"]} />
          {creator.test_mode && <StatusBadge>Test</StatusBadge>}
        </span>
      }
      actions={
        <Link href="/admin/creators" className={buttonClass.secondary}>
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Creators
        </Link>
      }
    >
      <div className="flex flex-col gap-10">
        <div className="grid gap-4 md:grid-cols-2">
          <Panel title="Details">
            <Row label="Email">{creator.email ?? "Erased"}</Row>
            <Row label="PayPal">{creator.paypal_email ?? "Erased"}</Row>
            {creator.new_paypal_email && (
              <Row label="Waiting for them to confirm">
                {creator.new_paypal_email}
                {creator.new_paypal_expires_at && Date.parse(creator.new_paypal_expires_at) < renderTime() && " (link expired)"}
              </Row>
            )}
            <Row label="Country">{countryName(creator.country)}</Row>
            {sameMode && creator.email && (
              <div className="mt-3 flex flex-wrap gap-2">
                {active && <ChangePaypal creatorId={creator.id} />}
                {creator.status !== "approved" && (
                  <EraseCreator
                    creatorId={creator.id}
                    email={creator.email}
                    warning={
                      owed > 0 ? `They're still owed ${formatCents(owed)}. It can't be paid after you erase them.` : null
                    }
                  />
                )}
              </div>
            )}
          </Panel>
          <Panel title="Commission">
            <Row label="Pending">{formatCents(balance.pending)}</Row>
            <Row label="Ready to pay">{formatCents(balance.ready)}</Row>
            {balance.sending > 0 && <Row label="In an open payout">{formatCents(balance.sending)}</Row>}
            <Row label="Paid so far">{formatCents(balance.paid)}</Row>
            {balance.ready < 0 && (
              <span className="text-xs text-muted">Refunded after it was paid. It comes off the next payout.</span>
            )}
          </Panel>
        </div>

        {active && sameMode && (
          <Section
            title={open ? "Open payout" : "Next payout"}
            description={
              open
                ? `Send ${formatCents(open.amount)} in USD to ${open.paypal_email} in PayPal, then mark it as paid.`
                : balance.ready >= minimum
                  ? "Check these orders before you pay."
                  : `Payouts start at ${formatCents(minimum)}.`
            }
            actions={
              open ? (
                <FinishPayout payoutId={open.id} amount={open.amount} paypalEmail={open.paypal_email ?? ""} />
              ) : (
                balance.ready >= minimum && (
                  <StartPayout creatorId={creator.id} name={creator.name} amount={balance.ready} />
                )
              )
            }
          >
            {open && open.paypal_email !== creator.paypal_email && (
              <p role="alert" className="mb-4 font-body text-sm text-redline">
                They changed their PayPal email after this payout started. If you haven&apos;t sent it, cancel it and
                start again.
              </p>
            )}
            <DataTable
              columns={orderColumns.map<Column<CreatorOrder>>((column) => column.key === "amount"
                ? { key: "contribution", header: "In this payout", cell: (row) =>
                    formatCents(payoutContribution(row, savedAmounts.get(row.id))) }
                : { ...column, sortKey: undefined })}
              rows={payoutOrders}
              rowKey={(row) => row.id}
              pathname={pathname}
              searchParams={searchParams}
              emptyMessage="No orders are ready to pay."
            />
          </Section>
        )}

        <Section title="All orders" description="Every paid order that earned commission. Their own orders earn nothing and aren't listed.">
          {orders.error && <AdminError message={orders.error} />}
          {orders.data && (
            <>
              <DataTable
                columns={orderColumns}
                rows={orders.data.rows}
                rowKey={(row) => row.id}
                pathname={pathname}
                searchParams={searchParams}
                sort={params.sort}
                emptyMessage="No orders yet."
              />
              <Pagination
                page={params.page}
                pageSize={params.pageSize}
                total={orders.data.total}
                pathname={pathname}
                searchParams={searchParams}
              />
            </>
          )}
        </Section>

        <Section title="Payouts">
          <DataTable
            columns={payoutColumns}
            rows={payouts.filter((payout) => payout.status === "paid")}
            rowKey={(row) => row.id}
            pathname={pathname}
            searchParams={searchParams}
            emptyMessage="Nothing paid yet."
          />
        </Section>
      </div>
    </AdminPage>
  );
}
