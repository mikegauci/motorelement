"use client";

import { useCallback, useState } from "react";
import { useFormState } from "react-dom";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { createDiscountAction } from "@/app/(admin)/admin/discounts/actions";
import type { FormState } from "@/lib/admin/action";
import { Modal } from "@/components/admin/ui/Modal";
import {
  FormMessage,
  SelectField,
  SubmitButton,
  TextField,
} from "@/components/admin/ui/Form";
import { useFormResult } from "@/components/admin/ui/useFormResult";
import { buttonClass, labelClass } from "@/components/admin/ui/classes";

const KIND_OPTIONS = [
  { value: "percent", label: "Percent off" },
  { value: "amount", label: "Fixed amount off (USD)" },
] as const;

function NewDiscountForm({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const [kind, setKind] = useState<"percent" | "amount">("percent");
  const [state, formAction] = useFormState<FormState, FormData>(createDiscountAction, null);
  const onSuccess = useCallback(() => {
    router.refresh();
    onDone();
  }, [router, onDone]);
  useFormResult(state, onSuccess);

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <TextField
        label="Code"
        name="code"
        state={state}
        required
        autoComplete="off"
        placeholder="SUMMER20"
        className="h-10 w-full border border-border bg-carbon px-3 font-mono text-sm uppercase text-white outline-none focus:border-ignition aria-[invalid=true]:border-redline"
        hint="What customers type at checkout. Saved in capitals."
      />
      <TextField
        label="Internal name"
        name="name"
        state={state}
        maxLength={40}
        placeholder="Optional, shown on Stripe receipts"
      />
      <SelectField
        label="Type"
        name="kind"
        state={state}
        options={KIND_OPTIONS}
        value={kind}
        onChange={(event) => setKind(event.target.value as "percent" | "amount")}
      />
      {kind === "percent" ? (
        <TextField
          key="percent"
          label="Percent off"
          name="percentOff"
          state={state}
          inputMode="numeric"
          placeholder="10"
        />
      ) : (
        <TextField
          key="amount"
          label="Amount off (USD)"
          name="amountOff"
          state={state}
          inputMode="decimal"
          placeholder="5.00"
        />
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField
          label="Expires on"
          name="expiresOn"
          type="date"
          state={state}
          hint="Optional. Ends 23:59 UTC."
        />
        <TextField
          label="Max uses"
          name="maxRedemptions"
          state={state}
          inputMode="numeric"
          placeholder="Unlimited"
        />
      </div>
      <TextField
        label="Minimum order (USD)"
        name="minimumAmount"
        state={state}
        inputMode="decimal"
        placeholder="None"
        hint="Checked against the order subtotal."
      />
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          name="firstTimeTransaction"
          className="mt-0.5 h-4 w-4 accent-ignition"
        />
        <span className="flex flex-col gap-1">
          <span className={labelClass}>First order only</span>
          <span className="font-body text-xs text-muted">
            Only for customers with no earlier successful payment in Stripe.
          </span>
        </span>
      </label>
      <FormMessage state={state} />
      <div className="flex justify-end">
        <SubmitButton>Create code</SubmitButton>
      </div>
    </form>
  );
}

export function NewDiscountButton() {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={buttonClass.primary}>
        <Plus className="h-4 w-4" aria-hidden />
        New code
      </button>
      <Modal
        open={open}
        onClose={close}
        title="New discount code"
        description="Creates a Stripe coupon and its promotion code. Customers enter it on the Stripe checkout page."
      >
        <NewDiscountForm onDone={close} />
      </Modal>
    </>
  );
}
