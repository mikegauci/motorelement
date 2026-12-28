"use client";

import {
  cancelOwnerPayoutAction,
  decideSaleAction,
  markOwnerPayoutPaidAction,
  openOwnerPayoutAction,
} from "@/app/(admin)/admin/customers-corner/payouts/actions";
import { ActionModal } from "@/components/admin/creators/ActionModal";
import { formatCents } from "@/components/admin/orders/format";
import { TextareaField, TextField } from "@/components/admin/ui/Form";
import type { SaleState } from "@/lib/customersCorner/commissionState";

export function StartOwnerPayout({ ownerId, name, amount }: { ownerId: string; name: string; amount: number }) {
  return (
    <ActionModal
      label={`Pay ${formatCents(amount)}`}
      title={`Pay ${name}`}
      description="Fixes the amount and PayPal address. No money is sent from here: you send it in PayPal, then come back and mark it as paid. Refunds after this come off the next payout."
      trigger="primary"
      submit="Start payout"
      action={openOwnerPayoutAction}
      values={{ id: ownerId }}
    />
  );
}

export function FinishOwnerPayout({ payoutId, amount, paypalEmail }: { payoutId: string; amount: number; paypalEmail: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <ActionModal
        label="Mark as paid"
        title="Mark as paid"
        description={`Only do this once you've sent ${formatCents(amount)} to ${paypalEmail} in PayPal. The owner gets an email. This can't be undone.`}
        trigger="primary"
        submit="Mark as paid"
        action={markOwnerPayoutPaidAction}
        values={{ id: payoutId }}
        fields={(state) => (
          <TextField label="PayPal transaction ID (optional)" name="reference" state={state} maxLength={100} autoComplete="off" />
        )}
      />
      <ActionModal
        label="Cancel payout"
        title="Cancel this payout"
        description="Only do this if you haven't sent the money. The amount is owed again and you can start a new payout."
        variant="danger"
        submit="Cancel payout"
        action={cancelOwnerPayoutAction}
        values={{ id: payoutId }}
      />
    </div>
  );
}

export function SaleControl({ id, state, cancelled }: { id: string; state: SaleState; cancelled: boolean }) {
  const inReview = state === "review";
  return (
    <div className="flex flex-wrap gap-2">
      {(inReview || cancelled) && (
        <ActionModal
          label={inReview ? "Approve" : "Restore"}
          title={inReview ? "Approve this sale" : "Restore this commission"}
          description="The design's owner earns from this sale, less any refunds."
          trigger={inReview ? "primary" : "ghost"}
          submit={inReview ? "Approve" : "Restore"}
          action={decideSaleAction}
          values={{ id, status: "ok" }}
        />
      )}
      {!cancelled && (
        <ActionModal
          label={inReview ? "Reject" : "Cancel"}
          title={inReview ? "Reject this sale" : "Cancel this commission"}
          description="For the owner's own orders, fake orders and broken rules. If it was already paid, it comes off later earnings. The owner isn't emailed."
          trigger="ghost"
          variant="danger"
          submit="Cancel commission"
          action={decideSaleAction}
          values={{ id, status: "cancelled" }}
          fields={(state) => <TextareaField label="Reason (internal)" name="reason" state={state} maxLength={500} />}
        />
      )}
    </div>
  );
}
