"use client";

import { useCallback, useRef } from "react";
import { useFormState } from "react-dom";
import { useRouter } from "next/navigation";
import { addOrderNoteAction } from "@/app/(admin)/admin/orders/actions";
import type { FormState } from "@/lib/admin/action";
import { FormMessage, SubmitButton, TextareaField } from "@/components/admin/ui/Form";
import { useFormResult } from "@/components/admin/ui/useFormResult";

export function OrderNoteForm({ orderId }: { orderId: string }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [state, formAction] = useFormState<FormState, FormData>(addOrderNoteAction, null);
  const onSuccess = useCallback(() => {
    form.current?.reset();
    router.refresh();
  }, [router]);
  useFormResult(state, onSuccess);

  return (
    <form ref={form} action={formAction} className="flex flex-col gap-3" noValidate>
      <input type="hidden" name="orderId" value={orderId} />
      <TextareaField
        label="Internal note"
        name="note"
        state={state}
        maxLength={2000}
        hint="Only admins see notes."
      />
      <FormMessage state={state} />
      <div>
        <SubmitButton variant="secondary">Add note</SubmitButton>
      </div>
    </form>
  );
}
