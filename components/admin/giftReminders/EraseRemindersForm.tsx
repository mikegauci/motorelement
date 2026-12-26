"use client";

import { useActionState, useCallback, useRef } from "react";
import { eraseGiftRemindersAction } from "@/app/(admin)/admin/gift-reminders/actions";
import { FormMessage, SubmitButton, TextField } from "@/components/admin/ui/Form";
import { useFormResult } from "@/components/admin/ui/useFormResult";
import type { FormState } from "@/lib/admin/action";

export function EraseRemindersForm() {
  const [state, formAction] = useActionState<FormState, FormData>(eraseGiftRemindersAction, null);
  const form = useRef<HTMLFormElement>(null);
  const reset = useCallback(() => form.current?.reset(), []);
  useFormResult(state, reset);

  return (
    <form ref={form} action={formAction} className="flex max-w-md flex-col gap-4">
      <TextField label="Email" name="email" type="email" autoComplete="off" required state={state} />
      <FormMessage state={state} />
      <div>
        <SubmitButton variant="danger">Delete reminders</SubmitButton>
      </div>
    </form>
  );
}
