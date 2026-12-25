import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/lib/auth/admin";
import { isUuid } from "@/lib/admin/list";
import { availableBalance } from "@/lib/giftCards/balance";
import {
  getGiftCard,
  getGiftCardEntries,
  getPurchaseForCard,
  type GiftCardEntry,
} from "@/lib/supabase/queries/giftCards";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { DataTable, type Column } from "@/components/admin/ui/DataTable";
import { Panel, Row, Section } from "@/components/admin/ui/Detail";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { buttonClass } from "@/components/admin/ui/classes";
import { formatCents, formatDate, formatDateTime } from "@/components/admin/orders/format";
import { GiftCardActions } from "@/components/admin/giftCards/GiftCardActions";
import { GiftCardPurchaseDetails } from "@/components/admin/giftCards/GiftCardPurchaseDetails";
import {
  ENTRY_LABELS,
  entryAmount,
  giftCardState,
  KIND_LABELS,
  SOURCE_LABELS,
} from "@/components/admin/giftCards/format";

export const dynamic = "force-dynamic";

const PATHNAME = "/admin/gift-cards";

const columns: Column<GiftCardEntry>[] = [
  {
    key: "created_at",
    header: "When",
    className: "whitespace-nowrap text-muted",
    cell: (entry) => formatDateTime(entry.created_at),
  },
  {
    key: "type",
    header: "Change",
    cell: (entry) => <StatusBadge tone={ENTRY_LABELS[entry.type].tone}>{ENTRY_LABELS[entry.type].label}</StatusBadge>,
  },
  {
    key: "amount",
    header: "Amount",
    align: "right",
    className: "whitespace-nowrap font-mono",
    cell: entryAmount,
  },
  {
    key: "after",
    header: "Available after",
    align: "right",
    className: "whitespace-nowrap font-mono",
    cell: (entry) => (
      <span className="flex flex-col items-end">
        {formatCents(entry.balance_after - entry.held_after)}
        {entry.held_after > 0 && (
          <span className="text-xs text-muted">{formatCents(entry.held_after)} held</span>
        )}
      </span>
    ),
  },
  {
    key: "actor",
    header: "By",
    cell: (entry) => <span className="break-all">{entry.actor ?? "System"}</span>,
  },
  {
    key: "reason",
    header: "Details",
    cell: (entry) => (
      <span className="flex max-w-md flex-col break-words">
        {entry.reason}
        {entry.hold?.order_id && (
          <Link href={`/admin/orders/${entry.hold.order_id}`} className="text-muted hover:text-ignition">
            View order
          </Link>
        )}
      </span>
    ),
  },
];

export default async function AdminGiftCardPage({ params: pendingParams }: { params: Promise<{ id: string }> }) {
  const { id } = await pendingParams;
  await requireAdmin();
  if (!isUuid(id)) notFound();
  const [{ data: card, error }, entries, purchase] = await Promise.all([
    getGiftCard(id),
    getGiftCardEntries(id),
    getPurchaseForCard(id),
  ]);
  if (error) {
    return (
      <AdminPage title="Gift card">
        <AdminError message={error} />
      </AdminPage>
    );
  }
  if (!card) notFound();
  const state = giftCardState(card);
  const available = availableBalance(card);

  return (
    <AdminPage
      title={KIND_LABELS[card.kind]}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-mono">•••• {card.code_last4}</span>
          <StatusBadge tone={state.tone}>{state.label}</StatusBadge>
        </span>
      }
      actions={
        <>
          <Link href={PATHNAME} className={buttonClass.secondary}>
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Gift cards
          </Link>
          <GiftCardActions cardId={card.id} available={available} disabled={card.status === "disabled"} />
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <div className="grid gap-4 md:grid-cols-2">
          <Panel title="Balance">
            <Row label="Available">
              <span className="font-mono">{formatCents(available)}</span>
            </Row>
            <Row label="Held by open checkouts">
              <span className="font-mono">{formatCents(card.held)}</span>
            </Row>
            <Row label="Issued for">
              <span className="font-mono">{formatCents(card.initial_amount)}</span>
            </Row>
          </Panel>
          <Panel title="Details">
            <Row label="Source">{SOURCE_LABELS[card.source]}</Row>
            <Row label="Issued">{formatDate(card.created_at)}</Row>
            <Row label="Expires">{card.expires_at ? formatDate(card.expires_at) : "Never"}</Row>
            <Row label="Customer">
              {card.customer ? (
                <Link href={`/admin/customers/${card.customer.id}`} className="hover:text-ignition">
                  {card.customer.name || card.customer.email}
                </Link>
              ) : (
                "—"
              )}
            </Row>
            {card.order_id && (
              <Row label="Order">
                <Link href={`/admin/orders/${card.order_id}`} className="hover:text-ignition">
                  View order
                </Link>
              </Row>
            )}
          </Panel>
        </div>
        {purchase.error && <AdminError message={purchase.error} />}
        {purchase.data && (
          <GiftCardPurchaseDetails cardId={card.id} cardActive={card.status === "active"} purchase={purchase.data} />
        )}
        <Section title="History" description="Every change to this balance, newest first. Entries can't be edited.">
          {entries.error && <AdminError message={entries.error} />}
          {entries.data && (
            <DataTable
              columns={columns}
              rows={entries.data}
              rowKey={(entry) => String(entry.id)}
              pathname={`${PATHNAME}/${card.id}`}
              searchParams={{}}
            />
          )}
        </Section>
      </div>
    </AdminPage>
  );
}
