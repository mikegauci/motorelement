"use client";

import { useEffect, useRef, useState } from "react";
import { useFormState } from "react-dom";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { updateCustomerAction } from "@/app/(admin)/admin/customers/actions";
import type { FormState } from "@/lib/admin/action";
import type { Customer } from "@/types/customer";
import { Modal } from "@/components/admin/ui/Modal";
import { FormMessage, SubmitButton, TextField } from "@/components/admin/ui/Form";
import { buttonClass } from "@/components/admin/ui/classes";

export function CustomerEditButton({ customer }: { customer: Customer }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={buttonClass.ghost}
        aria-label={`Edit ${customer.email}`}
      >
        <Pencil className="h-3.5 w-3.5" aria-hidden />
        Edit
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Edit customer"
        description={<span className="font-mono">{customer.email}</span>}
      >
        {open && (
          <CustomerEditForm customer={customer} onDone={() => setOpen(false)} />
        )}
      </Modal>
    </>
  );
}

function CustomerEditForm({
  customer,
  onDone,
}: {
  customer: Customer;
  onDone: () => void;
}) {
  const [state, formAction] = useFormState<FormState, FormData>(
    updateCustomerAction,
    null
  );

  const handled = useRef<FormState>(null);

  useEffect(() => {
    if (!state?.ok || handled.current === state) return;
    handled.current = state;
    toast.success(state.message ?? "Saved");
    onDone();
  }, [state, onDone]);

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="id" value={customer.id} />
      <TextField
        label="Name"
        name="name"
        state={state}
        defaultValue={customer.name}
        autoComplete="off"
        autoFocus
      />
      <FormMessage state={state} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onDone} className={buttonClass.secondary}>
          Cancel
        </button>
        <SubmitButton>Save</SubmitButton>
      </div>
    </form>
  );
}
