"use client";

import { useActionState, useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { editOrderItemAction, editShippingAddressAction } from "@/app/(admin)/admin/orders/actions";
import type { FormState } from "@/lib/admin/action";
import type { OrderShippingAddress } from "@/types/order";
import { FormMessage, SelectField, SubmitButton, TextField } from "@/components/admin/ui/Form";
import { Modal } from "@/components/admin/ui/Modal";
import { useFormResult } from "@/components/admin/ui/useFormResult";
import { buttonClass } from "@/components/admin/ui/classes";

export type ItemOption = { value: string; label: string };

function useEdit(action: typeof editOrderItemAction | typeof editShippingAddressAction, onDone: () => void) {
  const router = useRouter();
  const [state, formAction] = useActionState<FormState, FormData>(action, null);
  const onSuccess = useCallback(() => {
    onDone();
    router.refresh();
  }, [onDone, router]);
  useFormResult(state, onSuccess);
  return { state, formAction };
}

function Buttons({ onCancel }: { onCancel: () => void }) {
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button type="button" onClick={onCancel} className={buttonClass.secondary}>
        Back
      </button>
      <SubmitButton>Save</SubmitButton>
    </div>
  );
}

function AddressForm({
  orderId,
  address,
  countries,
  onDone,
}: {
  orderId: string;
  address: OrderShippingAddress | null;
  countries: readonly { code: string; name: string }[];
  onDone: () => void;
}) {
  const { state, formAction } = useEdit(editShippingAddressAction, onDone);
  return (
    <form
      action={formAction}
      onReset={(event) => event.preventDefault()}
      className="flex flex-col gap-4"
      noValidate
    >
      <input type="hidden" name="orderId" value={orderId} />
      <TextField label="Name" name="name" state={state} defaultValue={address?.name} />
      <TextField label="Phone" name="phone" state={state} defaultValue={address?.phone ?? ""} inputMode="tel" />
      <TextField label="Address" name="line1" state={state} defaultValue={address?.line1} />
      <TextField label="Address line 2" name="line2" state={state} defaultValue={address?.line2 ?? ""} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="City" name="city" state={state} defaultValue={address?.city} />
        <TextField label="State or region" name="state" state={state} defaultValue={address?.state ?? ""} />
        <TextField label="Postal code" name="postalCode" state={state} defaultValue={address?.postalCode} />
        <SelectField
          label="Country"
          name="country"
          state={state}
          defaultValue={address?.country ?? ""}
          options={[
            { value: "", label: "Choose…" },
            ...countries.map((country) => ({ value: country.code, label: country.name })),
          ]}
        />
      </div>
      <FormMessage state={state} />
      <Buttons onCancel={onDone} />
    </form>
  );
}

export function EditAddressButton(props: {
  orderId: string;
  address: OrderShippingAddress | null;
  countries: readonly { code: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${buttonClass.ghost} mt-2 self-start`}>
        <Pencil className="h-3.5 w-3.5" aria-hidden />
        Change address
      </button>
      <Modal open={open} onClose={close} title="Change address" description="The customer is not emailed about this change.">
        {open && <AddressForm {...props} onDone={close} />}
      </Modal>
    </>
  );
}

function ItemForm({
  orderId,
  itemId,
  current,
  options,
  onDone,
}: {
  orderId: string;
  itemId: string;
  current: number | null;
  options: ItemOption[];
  onDone: () => void;
}) {
  const { state, formAction } = useEdit(editOrderItemAction, onDone);
  return (
    <form
      action={formAction}
      onReset={(event) => event.preventDefault()}
      className="flex flex-col gap-4"
      noValidate
    >
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="itemId" value={itemId} />
      <SelectField
        label="Size and colour"
        name="variantId"
        state={state}
        defaultValue={current ? String(current) : ""}
        options={options}
      />
      <FormMessage state={state} />
      <Buttons onCancel={onDone} />
    </form>
  );
}

export function EditItemButton(props: {
  orderId: string;
  itemId: string;
  current: number | null;
  options: ItemOption[];
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${buttonClass.ghost} self-start`}>
        <Pencil className="h-3.5 w-3.5" aria-hidden />
        Change size or colour
      </button>
      <Modal
        open={open}
        onClose={close}
        title="Change size or colour"
        description="Options that cost more are not listed. The price the customer paid stays the same, and the preview picture keeps the old colour."
      >
        {open && <ItemForm {...props} onDone={close} />}
      </Modal>
    </>
  );
}
