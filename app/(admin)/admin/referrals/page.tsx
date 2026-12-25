import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { parseListParams, type SearchParams } from "@/lib/admin/list";
import { getGiftCardSwitches } from "@/lib/giftCards/sales";
import { orderRef } from "@/lib/orders/orderRef";
import { getReferralSwitch } from "@/lib/referrals/settings";
import {
  listReferrals,
  REFERRAL_SORTABLE,
  REFERRAL_STATUSES,
  type ReferralSummary,
} from "@/lib/supabase/queries/referrals";
import { GiftCardSwitchPanel } from "@/components/admin/giftCards/GiftCardSwitchPanel";
import { formatCents, formatDate } from "@/components/admin/orders/format";
import { ReferralDecision } from "@/components/admin/referrals/ReferralDecision";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { DataTable, type Column } from "@/components/admin/ui/DataTable";
import { ListToolbar } from "@/components/admin/ui/ListToolbar";
import { Pagination } from "@/components/admin/ui/Pagination";
import { StatusBadge, type BadgeTone } from "@/components/admin/ui/StatusBadge";

export const dynamic = "force-dynamic";

const PATHNAME = "/admin/referrals";

const STATUSES: Record<ReferralSummary["status"], { label: string; tone: BadgeTone }> = {
  review: { label: "Needs review", tone: "attention" },
  invited: { label: "Code requested", tone: "neutral" },
  pending: { label: "Waiting for delivery", tone: "info" },
  released: { label: "Credit released", tone: "success" },
  cancelled: { label: "Cancelled", tone: "danger" },
  blocked: { label: "No credit", tone: "warning" },
};

const REASONS: Record<string, string> = {
  self_referral: "Used their own link",
  existing_customer: "Friend had ordered before",
  below_minimum: "Under $30 of products",
  same_address: "Same delivery address",
  yearly_limit: "Referrer reached 10 this year",
  refunded: "Order refunded or cancelled",
  rejected: "Rejected by staff",
  referrer_deleted: "Referrer's data was erased",
};

function rewardEmail(row: ReferralSummary) {
  if (row.reward_email_sent_at) return "Emailed";
  if (row.reward_email_error?.startsWith("skipped:")) return "Not emailed (opted out)";
  return row.reward_email_error ? "Email failed" : "Email waiting";
}

const columns: Column<ReferralSummary>[] = [
  { key: "referrer", header: "Referrer", cell: (row) => row.link.email ?? "Erased" },
  { key: "friend", header: "Friend", cell: (row) => row.friend_email ?? "Erased" },
  {
    key: "status",
    header: "Status",
    cell: (row) => (
      <span className="flex flex-col items-start gap-1">
        <span className="flex flex-wrap gap-1">
          <StatusBadge tone={STATUSES[row.status].tone}>{STATUSES[row.status].label}</StatusBadge>
          {row.test_mode && <StatusBadge>Test</StatusBadge>}
        </span>
        {row.reason && <span className="text-xs text-muted">{REASONS[row.reason] ?? row.reason}</span>}
        {row.decided_by && <span className="text-xs text-muted">Decided by {row.decided_by}</span>}
      </span>
    ),
  },
  {
    key: "order",
    header: "Order",
    cell: (row) =>
      row.order ? (
        <Link href={`/admin/orders/${row.order.id}`} className="whitespace-nowrap font-mono text-white hover:text-ignition">
          {orderRef({ id: row.order.id, orderNumber: row.order.order_number })}
        </Link>
      ) : (
        <span className="text-muted">—</span>
      ),
  },
  {
    key: "credit",
    header: "Credit",
    cell: (row) =>
      row.card ? (
        <span className="flex flex-col">
          <Link href={`/admin/gift-cards/${row.card.id}`} className="font-mono text-white hover:text-ignition">
            {formatCents(row.card.initial_amount)}
          </Link>
          <span className="text-xs text-muted">
            {row.status === "cancelled" ? `${formatCents(row.spent ?? 0)} spent, rest frozen` : rewardEmail(row)}
          </span>
        </span>
      ) : (
        <span className="text-muted">—</span>
      ),
  },
  {
    key: "created_at",
    header: "Requested",
    sortKey: "created_at",
    className: "whitespace-nowrap text-muted",
    cell: (row) => formatDate(row.created_at),
  },
  { key: "actions", header: "", cell: (row) => (row.status === "review" ? <ReferralDecision id={row.id} /> : null) },
];

export default async function AdminReferralsPage({
  searchParams: pendingSearchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const searchParams = await pendingSearchParams;
  await requireAdmin();
  const params = parseListParams(searchParams, {
    sortable: REFERRAL_SORTABLE,
    defaultSort: { column: "created_at", ascending: false },
    filters: { status: REFERRAL_STATUSES },
  });
  const [{ data, error }, switches] = await Promise.all([
    listReferrals(params),
    Promise.all([getReferralSwitch(), getGiftCardSwitches()]).then(
      ([referrals, giftCards]) => ({ referrals, spending: giftCards.spending }),
      (failure: Error) => ({ error: failure.message })
    ),
  ]);

  return (
    <AdminPage title="Referrals" description="Friends who used a referral link, and the credit it earned.">
      <div className="mb-6">
        {"error" in switches ? (
          <AdminError message={switches.error} />
        ) : (
          <GiftCardSwitchPanel
            name="referrals"
            setting={switches.referrals}
            spendingEnabled={switches.spending.enabled}
          />
        )}
      </div>
      <ListToolbar
        searchPlaceholder="Referrer or friend email"
        filters={[
          {
            key: "status",
            label: "Statuses",
            options: REFERRAL_STATUSES.map((status) => ({ value: status, label: STATUSES[status].label })),
          },
        ]}
      />
      {error && <AdminError message={error} />}
      {data && (
        <>
          <DataTable
            columns={columns}
            rows={data.rows}
            rowKey={(row) => row.id}
            pathname={PATHNAME}
            searchParams={searchParams}
            sort={params.sort}
            emptyMessage="No referrals match."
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
