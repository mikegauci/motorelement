"use client";

import { cancelCommissionAction, eraseCreatorAction, requestPaypalAction } from "@/app/(admin)/admin/creators/actions";
import { TextareaField, TextField } from "@/components/admin/ui/Form";
import { ActionModal } from "./ActionModal";

export function CommissionControl({ orderId, cancelled }: { orderId: string; cancelled: boolean }) {
  return cancelled ? (
    <ActionModal
      label="Restore"
      title="Restore this commission"
      description="The creator earns from this order again, less any refunds."
      trigger="ghost"
      submit="Restore"
      action={cancelCommissionAction}
      values={{ orderId }}
    />
  ) : (
    <ActionModal
      label="Cancel"
      title="Cancel this commission"
      description="For fake orders, chargebacks and broken rules. If it was already paid, it comes off the next payout. The creator isn't emailed."
      trigger="ghost"
      variant="danger"
      submit="Cancel commission"
      action={cancelCommissionAction}
      values={{ orderId }}
      fields={(state) => <TextareaField label="Reason (internal)" name="reason" state={state} maxLength={500} />}
    />
  );
}

export function ChangePaypal({ creatorId }: { creatorId: string }) {
  return (
    <ActionModal
      label="Change PayPal"
      title="Change PayPal email"
      description="We email the creator a link at their sign-up address. The change only takes effect once they confirm."
      submit="Send link"
      action={requestPaypalAction}
      values={{ id: creatorId }}
      fields={(state) => (
        <TextField label="New PayPal email" name="paypalEmail" type="email" state={state} autoComplete="off" />
      )}
    />
  );
}

export function EraseCreator({ creatorId, email, warning }: { creatorId: string; email: string; warning: string | null }) {
  return (
    <ActionModal
      label="Erase data"
      title="Erase this creator"
      description={
        <>
          Removes their name, email, handles and PayPal address. Payout amounts, dates and PayPal references stay for
          your accounts, and their code stays taken. An application that was never approved is deleted. This can&apos;t
          be undone.
          {warning && <strong className="mt-3 block text-redline">{warning}</strong>}
        </>
      }
      trigger="danger"
      variant="danger"
      submit="Erase"
      action={eraseCreatorAction}
      values={{ id: creatorId }}
      fields={(state) => (
        <TextField label="Type their email to confirm" name="confirmEmail" state={state} placeholder={email} autoComplete="off" />
      )}
    />
  );
}
