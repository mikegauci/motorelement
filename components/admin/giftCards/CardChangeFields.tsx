import { useState } from "react";
import type { FormState } from "@/lib/admin/action";
import { FormMessage, SubmitButton, TextareaField } from "@/components/admin/ui/Form";

export function CardChangeFields({ state, label, danger = false }: {
  state: FormState;
  label: string;
  danger?: boolean;
}) {
  const [requestId] = useState(() => crypto.randomUUID());
  return (
    <>
      <input type="hidden" name="requestId" value={requestId} />
      <TextareaField label="Reason" name="reason" state={state} maxLength={500} />
      <FormMessage state={state} />
      <div className="flex justify-end">
        <SubmitButton variant={danger ? "danger" : "primary"}>{label}</SubmitButton>
      </div>
    </>
  );
}
