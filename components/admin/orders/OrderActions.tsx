"use client";

import { useCallback, useState } from "react";
import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Loader2, PackageCheck, RotateCcw, Undo2 } from "lucide-react";
import {
  cancelOrderAction,
  markOrderDeliveredAction,
  refundOrderAction,
  retryFulfillmentAction,
} from "@/app/(admin)/admin/orders/actions";
import type { FormState } from "@/lib/admin/action";
import { ConfirmDialog } from "@/components/admin/ui/ConfirmDialog";
import { Modal } from "@/components/admin/ui/Modal";
import {
  FormMessage,
  SubmitButton,
  TextareaField,
  TextField,
} from "@/components/admin/ui/Form";
import { useAdminAction } from "@/components/admin/ui/useAdminAction";
import { useFormResult } from "@/components/admin/ui/useFormResult";
import { buttonClass, labelClass } from "@/components/admin/ui/classes";

function dollars(cents: number) {
  return (cents / 100).toFixed(2);
}

export function OrderActions({
  orderId,
  canRetry,
  canRefund,
  canCancel,
  refundableCents,
  printifyCancellable,
  hasPrintifyOrder,
  refundsCustomerOnCancel,
  usesGiftCard,
  canMarkDelivered,
  shippedOn,
}: {
  orderId: string;
  canRetry: boolean;
  canRefund: boolean;
  canCancel: boolean;
  refundableCents: number | null;
  printifyCancellable: boolean;
  hasPrintifyOrder: boolean;
  refundsCustomerOnCancel: boolean;
  usesGiftCard: boolean;
  canMarkDelivered: boolean;
  shippedOn: string | null;
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"retry" | "refund" | "cancel" | "delivered" | null>(null);
  const close = useCallback(() => setDialog(null), []);
  const done = useCallback(() => {
    setDialog(null);
    router.refresh();
  }, [router]);

  const retry = useAdminAction(retryFulfillmentAction, { onSuccess: done });

  if (!canRetry && !canRefund && !canCancel && !canMarkDelivered) return null;

  return (
    <>
      {canRetry && (
        <button
          type="button"
          onClick={() => setDialog("retry")}
          className={buttonClass.secondary}
          disabled={retry.pending}
        >
          {retry.pending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <RotateCcw className="h-4 w-4" aria-hidden />
          )}
          Retry Printify
        </button>
      )}
      {canMarkDelivered && (
        <button type="button" onClick={() => setDialog("delivered")} className={buttonClass.secondary}>
          <PackageCheck className="h-4 w-4" aria-hidden />
          Mark as delivered
        </button>
      )}
      {canRefund && (
        <button
          type="button"
          onClick={() => setDialog("refund")}
          className={buttonClass.secondary}
          disabled={refundableCents === 0}
        >
          <Undo2 className="h-4 w-4" aria-hidden />
          Refund
        </button>
      )}
      {canCancel && (
        <button type="button" onClick={() => setDialog("cancel")} className={buttonClass.danger}>
          <Ban className="h-4 w-4" aria-hidden />
          Cancel order
        </button>
      )}

      <ConfirmDialog
        open={dialog === "retry"}
        title="Retry Printify"
        description="Submits the order to Printify again. With PRINTIFY_DRY_RUN on, the payload is only logged."
        confirmLabel="Retry"
        pending={retry.pending}
        onConfirm={() => retry.run({ orderId })}
        onCancel={close}
      />

      <Modal
        open={dialog === "delivered"}
        onClose={close}
        title="Mark as delivered"
        description="For parcels that arrived but the carrier never reported. This releases any referral credit, starts the 30 days before creator and design owner commission can be paid, and allows the usual review and referral emails. The customer doesn't get a delivery email."
      >
        {dialog === "delivered" && <DeliveredForm orderId={orderId} shippedOn={shippedOn} onDone={done} onCancel={close} />}
      </Modal>
      <Modal
        open={dialog === "refund"}
        onClose={close}
        title="Refund"
        description={
          refundableCents === null
            ? "Couldn't read the Stripe payment. Stripe still checks the amount."
            : `Up to $${dollars(refundableCents)} can be refunded.${usesGiftCard ? " It goes to the bank card first, then back to the gift card." : ""} A full refund marks the order refunded and emails the customer.`
        }
      >
        {dialog === "refund" && (
          <RefundForm
            orderId={orderId}
            refundableCents={refundableCents}
            hasPrintifyOrder={hasPrintifyOrder}
            printifyCancellable={printifyCancellable}
            onDone={done}
            onCancel={close}
          />
        )}
      </Modal>

      <Modal
        open={dialog === "cancel"}
        onClose={close}
        title="Cancel order"
        description={
          <>
            {hasPrintifyOrder && "Cancels the Printify order. "}
            {refundsCustomerOnCancel
              ? `Refunds whatever is left on the ${usesGiftCard ? "bank card and gift card" : "Stripe payment"} and emails the customer. `
              : "No Stripe payment to refund. "}
            This can&apos;t be undone.
          </>
        }
      >
        {dialog === "cancel" && (
          <CancelForm orderId={orderId} onDone={done} onCancel={close} />
        )}
      </Modal>
    </>
  );
}

function DeliveredForm({
  orderId,
  shippedOn,
  onDone,
  onCancel,
}: {
  orderId: string;
  shippedOn: string | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(markOrderDeliveredAction, null);
  useFormResult(state, onDone);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="orderId" value={orderId} />
      <TextField
        label="Delivered on"
        name="deliveredOn"
        type="date"
        state={state}
        min={shippedOn ?? undefined}
        max={today}
        defaultValue={today}
      />
      <FormMessage state={state} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCancel} className={buttonClass.secondary}>
          Back
        </button>
        <SubmitButton>Mark as delivered</SubmitButton>
      </div>
    </form>
  );
}

function RefundForm({
  orderId,
  refundableCents,
  hasPrintifyOrder,
  printifyCancellable,
  onDone,
  onCancel,
}: {
  orderId: string;
  refundableCents: number | null;
  hasPrintifyOrder: boolean;
  printifyCancellable: boolean;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(refundOrderAction, null);
  useFormResult(state, onDone);

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="orderId" value={orderId} />
      <TextField
        label="Amount (USD)"
        name="amount"
        state={state}
        inputMode="decimal"
        defaultValue={refundableCents ? dollars(refundableCents) : ""}
        autoComplete="off"
        autoFocus
      />
      <TextareaField
        label="Reason (internal, sent to Stripe as metadata)"
        name="reason"
        state={state}
        maxLength={500}
      />
      {hasPrintifyOrder && (
        <label className="flex items-start gap-3 font-body text-sm text-white">
          <input
            type="checkbox"
            name="cancelPrintify"
            defaultChecked={printifyCancellable}
            disabled={!printifyCancellable}
            className="mt-0.5 h-4 w-4 accent-ignition"
          />
          <span>
            Also cancel the Printify order
            {!printifyCancellable && (
              <span className={`mt-1 block ${labelClass}`}>
                Already in production; cancel isn&apos;t possible
              </span>
            )}
          </span>
        </label>
      )}
      <FormMessage state={state} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCancel} className={buttonClass.secondary}>
          Back
        </button>
        <SubmitButton variant="danger">Refund</SubmitButton>
      </div>
    </form>
  );
}

function CancelForm({
  orderId,
  onDone,
  onCancel,
}: {
  orderId: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(cancelOrderAction, null);
  useFormResult(state, onDone);

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="orderId" value={orderId} />
      <TextareaField label="Reason (internal)" name="reason" state={state} maxLength={500} />
      <FormMessage state={state} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCancel} className={buttonClass.secondary}>
          Back
        </button>
        <SubmitButton variant="danger">Cancel order</SubmitButton>
      </div>
    </form>
  );
}
