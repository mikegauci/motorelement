"use client";

import { useCallback, useState } from "react";
import { useFormState } from "react-dom";
import { useRouter } from "next/navigation";
import { FileJson, UserX } from "lucide-react";
import { anonymiseCustomerAction } from "@/app/(admin)/admin/customers/actions";
import type { FormState } from "@/lib/admin/action";
import { Modal } from "@/components/admin/ui/Modal";
import { FormMessage, SubmitButton, TextField } from "@/components/admin/ui/Form";
import { useFormResult } from "@/components/admin/ui/useFormResult";
import { buttonClass } from "@/components/admin/ui/classes";

export function CustomerPrivacyActions({
  customerId,
  email,
  anonymised,
}: {
  customerId: string;
  email: string;
  anonymised: boolean;
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  return (
    <div className="flex flex-wrap gap-2">
      <a
        href={`/api/admin/customers/${customerId}/export`}
        className={buttonClass.secondary}
        download
      >
        <FileJson className="h-4 w-4" aria-hidden />
        Export data
      </a>
      {!anonymised && (
        <button type="button" onClick={() => setOpen(true)} className={buttonClass.danger}>
          <UserX className="h-4 w-4" aria-hidden />
          Anonymise
        </button>
      )}
      <Modal
        open={open}
        onClose={close}
        title="Anonymise customer"
        description="Erases the name, email, addresses, order notes, customer photo links, email recipients, contact messages and admin notes. Orders and totals stay for accounting. This can't be undone, and Stripe and Printify keep their own copies."
      >
        {open && <AnonymiseForm customerId={customerId} email={email} onDone={close} />}
      </Modal>
    </div>
  );
}

function AnonymiseForm({
  customerId,
  email,
  onDone,
}: {
  customerId: string;
  email: string;
  onDone: () => void;
}) {
  const router = useRouter();
  const [state, formAction] = useFormState<FormState, FormData>(anonymiseCustomerAction, null);
  const onSuccess = useCallback(() => {
    onDone();
    router.refresh();
  }, [onDone, router]);
  useFormResult(state, onSuccess);

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="id" value={customerId} />
      <TextField
        label="Type the customer's email to confirm"
        name="confirmEmail"
        state={state}
        placeholder={email}
        autoComplete="off"
        autoFocus
      />
      <FormMessage state={state} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onDone} className={buttonClass.secondary}>
          Cancel
        </button>
        <SubmitButton variant="danger">Anonymise</SubmitButton>
      </div>
    </form>
  );
}
