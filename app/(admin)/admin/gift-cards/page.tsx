import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { parseListParams, type SearchParams } from "@/lib/admin/list";
import { availableBalance } from "@/lib/giftCards/balance";
import { getGiftCardSwitches } from "@/lib/giftCards/sales";
import {
  GIFT_CARD_KINDS,
  GIFT_CARD_SORTABLE,
  GIFT_CARD_STATES,
  listGiftCards,
  type GiftCardSummary,
} from "@/lib/supabase/queries/giftCards";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { DataTable, type Column } from "@/components/admin/ui/DataTable";
import { ListToolbar } from "@/components/admin/ui/ListToolbar";
import { Pagination } from "@/components/admin/ui/Pagination";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { formatCents, formatDate } from "@/components/admin/orders/format";
import { giftCardState, KIND_LABELS, SOURCE_LABELS } from "@/components/admin/giftCards/format";
import { GiftCardListActions } from "@/components/admin/giftCards/GiftCardListActions";
import { GiftCardSwitchPanel } from "@/components/admin/giftCards/GiftCardSwitchPanel";

export const dynamic = "force-dynamic";

const PATHNAME = "/admin/gift-cards";

const columns: Column<GiftCardSummary>[] = [
  {
    key: "code",
    header: "Code",
    cell: (card) => (
      <Link href={`${PATHNAME}/${card.id}`} className="whitespace-nowrap font-mono text-white hover:text-ignition">
        •••• {card.code_last4}
      </Link>
    ),
  },
  {
    key: "kind",
    header: "Type",
    cell: (card) => (
      <span className="flex flex-col">
        {KIND_LABELS[card.kind]}
        <span className="text-xs text-muted">{SOURCE_LABELS[card.source]}</span>
      </span>
    ),
  },
  {
    key: "customer",
    header: "Customer",
    cell: (card) =>
      card.customer || card.purchase ? (
        <span className="flex flex-col">
          {card.customer && (
            <Link href={`/admin/customers/${card.customer.id}`} className="group flex flex-col">
              <span className="group-hover:text-ignition">{card.customer.name || "—"}</span>
              <span className="font-mono text-xs text-muted">{card.customer.email}</span>
            </Link>
          )}
          {card.purchase && <span className="text-xs text-muted">For {card.purchase.recipient_name}</span>}
        </span>
      ) : (
        <span className="text-muted">—</span>
      ),
  },
  {
    key: "balance",
    header: "Available",
    sortKey: "balance",
    align: "right",
    className: "whitespace-nowrap font-mono",
    cell: (card) => (
      <span className="flex flex-col items-end">
        {formatCents(availableBalance(card))}
        <span className="text-xs text-muted">
          {card.held > 0 ? `${formatCents(card.held)} held` : `of ${formatCents(card.initial_amount)}`}
        </span>
      </span>
    ),
  },
  {
    key: "expires_at",
    header: "Expires",
    sortKey: "expires_at",
    className: "whitespace-nowrap text-muted",
    cell: (card) => (card.expires_at ? formatDate(card.expires_at) : "Never"),
  },
  {
    key: "created_at",
    header: "Issued",
    sortKey: "created_at",
    className: "whitespace-nowrap text-muted",
    cell: (card) => formatDate(card.created_at),
  },
  {
    key: "status",
    header: "Status",
    cell: (card) => {
      const state = giftCardState(card);
      return <StatusBadge tone={state.tone}>{state.label}</StatusBadge>;
    },
  },
];

export default async function AdminGiftCardsPage({
  searchParams: pendingSearchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const searchParams = await pendingSearchParams;
  await requireAdmin();
  const params = parseListParams(searchParams, {
    sortable: GIFT_CARD_SORTABLE,
    defaultSort: { column: "created_at", ascending: false },
    filters: { state: GIFT_CARD_STATES, kind: GIFT_CARD_KINDS },
  });
  const [{ data, error }, switches] = await Promise.all([
    listGiftCards(params),
    getGiftCardSwitches().catch((failure: Error) => ({ error: failure.message })),
  ]);

  return (
    <AdminPage
      title="Gift cards"
      description="Gift card and store credit balances."
      actions={<GiftCardListActions />}
    >
      <div className="mb-6 flex flex-col gap-3">
        {"error" in switches ? (
          <AdminError message={switches.error} />
        ) : (
          <>
            <GiftCardSwitchPanel name="spending" setting={switches.spending} />
            <GiftCardSwitchPanel name="sales" setting={switches.sales} spendingEnabled={switches.spending.enabled} />
          </>
        )}
      </div>
      <ListToolbar
        searchPlaceholder="Last 4, GC number, name or email"
        blockedQuery={{
          pattern: "^[a-z0-9]{4}[- ][a-z0-9]{4}[- ]|^(?=.*[0-9])[a-z0-9]{12,}$",
          message: "Use Find by code for a full code.",
        }}
        filters={[
          {
            key: "state",
            label: "Statuses",
            options: GIFT_CARD_STATES.map((state) => ({ value: state, label: state })),
          },
          {
            key: "kind",
            label: "Types",
            options: GIFT_CARD_KINDS.map((kind) => ({ value: kind, label: KIND_LABELS[kind] })),
          },
        ]}
      />
      {error && <AdminError message={error} />}
      {data && (
        <>
          <DataTable
            columns={columns}
            rows={data.rows}
            rowKey={(card) => card.id}
            pathname={PATHNAME}
            searchParams={searchParams}
            sort={params.sort}
            emptyMessage="No cards match. Use Find by code to look up a full code."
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
