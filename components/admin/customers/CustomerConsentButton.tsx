"use client";

import { useCallback, useState } from "react";
import { useFormState } from "react-dom";
import { useRouter } from "next/navigation";
import { MailCheck, MailX } from "lucide-react";
import { setCustomerConsentAction } from "@/app/(admin)/admin/customers/actions";
import type { FormState } from "@/lib/admin/action";
import { Modal } from "@/components/admin/ui/Modal";
import { FormMessage, SubmitButton, TextareaField } from "@/components/admin/ui/Form";
import { useFormResult } from "@/components/admin/ui/useFormResult";
import { buttonClass } from "@/components/admin/ui/classes";

export function CustomerConsentButton({
  customerId,
  consent,
}: {
  customerId: string;
  consent: boolean;
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={buttonClass.ghost}>
        {consent ? (
          <MailX className="h-3.5 w-3.5" aria-hidden />
        ) : (
          <MailCheck className="h-3.5 w-3.5" aria-hidden />
        )}
        {consent ? "Withdraw consent" : "Record consent"}
      </button>
      <Modal
        open={open}
        onClose={close}
        title={consent ? "Withdraw consent" : "Record consent"}
        description={
          consent
            ? "Stops marketing emails to this customer. Use it when they ask to unsubscribe."
            : "Only record consent the customer gave you directly, for example by email. Note where and when."
        }
      >
        {open && <ConsentForm customerId={customerId} consent={consent} onDone={close} />}
      </Modal>
    </>
  );
}

function ConsentForm({
  customerId,
  consent,
  onDone,
}: {
  customerId: string;
  consent: boolean;
  onDone: () => void;
}) {
  const router = useRouter();
  const [state, formAction] = useFormState<FormState, FormData>(setCustomerConsentAction, null);
  const onSuccess = useCallback(() => {
    onDone();
    router.refresh();
  }, [onDone, router]);
  useFormResult(state, onSuccess);

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="id" value={customerId} />
      <input type="hidden" name="consent" value={consent ? "no" : "yes"} />
      <TextareaField
        label="Reason"
        name="reason"
        state={state}
        maxLength={500}
        autoFocus
        placeholder={
          consent ? "Asked to unsubscribe by email on…" : "Replied yes to our email on…"
        }
      />
      <FormMessage state={state} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onDone} className={buttonClass.secondary}>
          Cancel
        </button>
        <SubmitButton variant={consent ? "danger" : "primary"}>
          {consent ? "Withdraw" : "Record"}
        </SubmitButton>
      </div>
    </form>
  );
}
