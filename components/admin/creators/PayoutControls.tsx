"use client";

import { cancelPayoutAction, markPayoutPaidAction, openPayoutAction } from "@/app/(admin)/admin/creators/actions";
import { formatCents } from "@/components/admin/orders/format";
import { TextField } from "@/components/admin/ui/Form";
import { ActionModal } from "./ActionModal";

export function StartPayout({ creatorId, name, amount }: { creatorId: string; name: string; amount: number }) {
  return (
    <ActionModal
      label={`Pay ${formatCents(amount)}`}
      title={`Pay ${name}`}
      description="Fixes the amount and PayPal address. No money is sent from here: you send it in PayPal, then come back and mark it as paid. Refunds after this come off the next payout."
      trigger="primary"
      submit="Start payout"
      action={openPayoutAction}
      values={{ id: creatorId }}
    />
  );
}

export function FinishPayout({ payoutId, amount, paypalEmail }: { payoutId: string; amount: number; paypalEmail: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <ActionModal
        label="Mark as paid"
        title="Mark as paid"
        description={`Only do this once you've sent ${formatCents(amount)} to ${paypalEmail} in PayPal. The creator gets an email. This can't be undone.`}
        trigger="primary"
        submit="Mark as paid"
        action={markPayoutPaidAction}
        values={{ id: payoutId }}
        fields={(state) => (
          <TextField
            label="PayPal transaction ID (optional)"
            name="reference"
            state={state}
            maxLength={100}
            autoComplete="off"
          />
        )}
      />
      <ActionModal
        label="Cancel payout"
        title="Cancel this payout"
        description="Only do this if you haven't sent the money. The amount is owed again and you can start a new payout."
        variant="danger"
        submit="Cancel payout"
        action={cancelPayoutAction}
        values={{ id: payoutId }}
      />
    </div>
  );
}
