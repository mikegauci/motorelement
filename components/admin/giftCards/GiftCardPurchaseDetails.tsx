import { DataTable, type Column } from "@/components/admin/ui/DataTable";
import { Panel, Row, Section } from "@/components/admin/ui/Detail";
import { StatusBadge, type BadgeTone } from "@/components/admin/ui/StatusBadge";
import { formatCents, formatDateTime } from "@/components/admin/orders/format";
import { formatDay, purchaseReference, SEND_TIME } from "@/lib/giftCards/options";
import { stripeDashboardUrl } from "@/lib/stripe/refunds";
import type { GiftCardPurchase } from "@/lib/supabase/queries/giftCards";
import { GiftCardEmailActions } from "./GiftCardEmailActions";

type Email = GiftCardPurchase["emails"][number];

const EMAIL_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  scheduled: { label: "Scheduled", tone: "info" },
  sending: { label: "Sending", tone: "progress" },
  sent: { label: "Sent", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

const DISPUTE_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  open: { label: "Open, card frozen", tone: "danger" },
  won: { label: "Won", tone: "success" },
  lost: { label: "Lost, card frozen", tone: "danger" },
};

const columns: Column<Email>[] = [
  {
    key: "kind",
    header: "Email",
    cell: (email) => (email.kind === "delivery" ? "Gift card" : "Receipt"),
  },
  {
    key: "recipient",
    header: "To",
    cell: (email) => <span className="break-all">{email.recipient}</span>,
  },
  {
    key: "status",
    header: "Status",
    cell: (email) => (
      <StatusBadge tone={EMAIL_STATUS[email.status].tone}>
        {email.status === "scheduled" && email.attempts > 0 ? "Retrying" : EMAIL_STATUS[email.status].label}
      </StatusBadge>
    ),
  },
  {
    key: "when",
    header: "When",
    className: "whitespace-nowrap text-muted",
    cell: (email) =>
      formatDateTime(email.sent_at ?? (email.status === "scheduled" ? email.send_after : email.updated_at)),
  },
  {
    key: "details",
    header: "Details",
    cell: (email) => (
      <span className="flex max-w-md flex-col break-words">
        {email.error}
        {email.actor && <span className="text-muted">By {email.actor}</span>}
      </span>
    ),
  },
];

export function GiftCardPurchaseDetails({
  cardId,
  cardActive,
  purchase,
}: {
  cardId: string;
  cardActive: boolean;
  purchase: GiftCardPurchase;
}) {
  const waiting = purchase.emails.some(
    (email) => email.kind === "delivery" && (email.status === "scheduled" || email.status === "sending")
  );

  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Purchase">
          <Row label="Reference">
            <span className="font-mono">{purchaseReference(purchase.purchase_number)}</span>
          </Row>
          <Row label="Buyer">{purchase.buyer_email ?? "—"}</Row>
          <Row label="Paid">
            <span className="font-mono">{formatCents(purchase.amount)}</span>
            {purchase.paid_at && ` on ${formatDateTime(purchase.paid_at)}`}
          </Row>
          {purchase.amount_refunded > 0 && (
            <>
              <Row label="Refunded">
                <span className="font-mono">{formatCents(purchase.amount_refunded)}</span>
              </Row>
              <Row label="Taken off the card">
                <span className="font-mono">{formatCents(purchase.refund_removed)}</span>
              </Row>
            </>
          )}
          {purchase.dispute_status && (
            <Row label="Dispute">
              <StatusBadge tone={DISPUTE_STATUS[purchase.dispute_status]?.tone ?? "neutral"}>
                {DISPUTE_STATUS[purchase.dispute_status]?.label ?? purchase.dispute_status}
              </StatusBadge>
            </Row>
          )}
          {purchase.test_mode && (
            <Row label="Payment">
              <StatusBadge tone="warning">Test mode</StatusBadge>
            </Row>
          )}
          {purchase.stripe_payment_id && (
            <Row label="Stripe">
              <a
                href={stripeDashboardUrl(purchase.stripe_payment_id)}
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-ignition"
              >
                View or refund payment
              </a>
            </Row>
          )}
        </Panel>
        <Panel title="Gift">
          <Row label="To">{purchase.recipient_name}</Row>
          <Row label="Recipient email">{purchase.recipient_email}</Row>
          <Row label="From">{purchase.sender_name}</Row>
          <Row label="Send date">
            {purchase.deliver_on ? `${formatDay(purchase.deliver_on)}, ${SEND_TIME}` : "Right away"}
          </Row>
          {purchase.message && (
            <p className="mt-2 whitespace-pre-line break-words border-t border-border pt-3 text-white/80">
              {purchase.message}
            </p>
          )}
        </Panel>
      </div>
      <Section
        title="Emails"
        description="Failed emails are retried for about 16 hours, then you get an alert."
        actions={
          purchase.status === "paid" && (
            <GiftCardEmailActions
              cardId={cardId}
              recipientEmail={purchase.recipient_email}
              buyerEmail={purchase.buyer_email}
              waiting={waiting}
              cardActive={cardActive}
            />
          )
        }
      >
        <DataTable
          columns={columns}
          rows={purchase.emails}
          rowKey={(email) => email.id}
          pathname={`/admin/gift-cards/${cardId}`}
          searchParams={{}}
          emptyMessage="No emails yet."
        />
      </Section>
    </>
  );
}
