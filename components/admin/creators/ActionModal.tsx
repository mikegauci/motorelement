"use client";

import { useActionState, useCallback, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { FormMessage, SubmitButton } from "@/components/admin/ui/Form";
import { Modal } from "@/components/admin/ui/Modal";
import { buttonClass, type ButtonVariant } from "@/components/admin/ui/classes";
import { useFormResult } from "@/components/admin/ui/useFormResult";
import type { FormState } from "@/lib/admin/action";

type CreatorFormAction = (state: FormState, data: FormData) => Promise<FormState>;

function ActionForm({
  action,
  values,
  submit,
  variant,
  fields,
  onDone,
}: {
  action: CreatorFormAction;
  values: Record<string, string>;
  submit: string;
  variant: ButtonVariant;
  fields?: (state: FormState) => ReactNode;
  onDone: () => void;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(action, null);
  useFormResult(state, onDone);
  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      {Object.entries(values).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {fields?.(state)}
      <FormMessage state={state} />
      <div className="flex justify-end">
        <SubmitButton variant={variant}>{submit}</SubmitButton>
      </div>
    </form>
  );
}

export function ActionModal({
  label,
  title,
  description,
  trigger = "secondary",
  variant = "primary",
  submit,
  action,
  values,
  fields,
}: {
  label: string;
  title: string;
  description: ReactNode;
  trigger?: ButtonVariant;
  variant?: ButtonVariant;
  submit: string;
  action: CreatorFormAction;
  values: Record<string, string>;
  fields?: (state: FormState) => ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const done = useCallback(() => {
    setOpen(false);
    router.refresh();
  }, [router]);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={buttonClass[trigger]}>
        {label}
      </button>
      <Modal open={open} onClose={close} title={title} description={description}>
        <ActionForm action={action} values={values} submit={submit} variant={variant} fields={fields} onDone={done} />
      </Modal>
    </>
  );
}
