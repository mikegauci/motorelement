"use client";

import { useActionState, useCallback, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Eye, Snowflake, SlidersHorizontal, Undo2 } from "lucide-react";
import {
  adjustGiftCardAction,
  revealGiftCardCodeAction,
  setGiftCardDisabledAction,
} from "@/app/(admin)/admin/gift-cards/actions";
import type { FormState } from "@/lib/admin/action";
import { Modal } from "@/components/admin/ui/Modal";
import {
  FormMessage,
  SelectField,
  SubmitButton,
  TextareaField,
  TextField,
} from "@/components/admin/ui/Form";
import { useFormResult } from "@/components/admin/ui/useFormResult";
import { buttonClass } from "@/components/admin/ui/classes";
import { formatCents } from "@/components/admin/orders/format";
import { CodeResult } from "./CodeResult";

const DIRECTIONS = [
  { value: "add", label: "Add value" },
  { value: "remove", label: "Remove value" },
] as const;

type CardForm = { cardId: string; onDone: () => void };

function ChangeForm({
  action,
  cardId,
  onDone,
  submitLabel,
  danger = false,
  children,
}: CardForm & {
  action: (previous: FormState, formData: FormData) => Promise<FormState>;
  submitLabel: string;
  danger?: boolean;
  children: (state: FormState) => ReactNode;
}) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [state, formAction] = useActionState<FormState, FormData>(action, null);
  useFormResult(state, onDone);

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="id" value={cardId} />
      {children(state)}
      <TextareaField label="Reason" name="reason" state={state} maxLength={500} />
      <FormMessage state={state} />
      <div className="flex justify-end">
        <SubmitButton variant={danger ? "danger" : "primary"}>{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}

function RevealForm({ cardId }: { cardId: string }) {
  const [state, formAction] = useActionState<FormState, FormData>(revealGiftCardCodeAction, null);
  if (state?.ok) return <CodeResult code={(state.data as { code: string }).code} />;
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={cardId} />
      <FormMessage state={state} />
      <div className="flex justify-end">
        <SubmitButton>Show code</SubmitButton>
      </div>
    </form>
  );
}

export function GiftCardActions({
  cardId,
  available,
  disabled,
}: {
  cardId: string;
  available: number;
  disabled: boolean;
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"reveal" | "adjust" | "status" | null>(null);
  const close = useCallback(() => setDialog(null), []);
  const done = useCallback(() => {
    setDialog(null);
    router.refresh();
  }, [router]);
  const StatusIcon = disabled ? Undo2 : Snowflake;

  return (
    <>
      <button type="button" onClick={() => setDialog("reveal")} className={buttonClass.secondary}>
        <Eye className="h-4 w-4" aria-hidden />
        Show code
      </button>
      <button type="button" onClick={() => setDialog("adjust")} className={buttonClass.secondary}>
        <SlidersHorizontal className="h-4 w-4" aria-hidden />
        Adjust
      </button>
      <button
        type="button"
        onClick={() => setDialog("status")}
        className={disabled ? buttonClass.secondary : buttonClass.danger}
      >
        <StatusIcon className="h-4 w-4" aria-hidden />
        {disabled ? "Enable" : "Disable"}
      </button>

      <Modal
        open={dialog === "reveal"}
        onClose={close}
        title="Show code"
        description="Anyone with the full code can spend this balance. Each view is recorded in the security log."
      >
        <RevealForm cardId={cardId} />
      </Modal>
      <Modal
        open={dialog === "adjust"}
        onClose={close}
        title="Adjust balance"
        description={`${formatCents(available)} is available now.`}
      >
        <ChangeForm action={adjustGiftCardAction} cardId={cardId} onDone={done} submitLabel="Save change">
          {(state) => (
            <>
              <SelectField label="Change" name="direction" state={state} options={DIRECTIONS} />
              <TextField
                label="Amount (USD)"
                name="amount"
                state={state}
                inputMode="decimal"
                placeholder="10.00"
                hint="Up to $250 at a time."
              />
            </>
          )}
        </ChangeForm>
      </Modal>
      <Modal
        open={dialog === "status"}
        onClose={close}
        title={disabled ? "Enable card" : "Disable card"}
        description={
          disabled
            ? "The remaining balance can be spent again."
            : "The balance is kept but can't be spent. A checkout already in progress can still finish. You can enable the card later."
        }
      >
        <ChangeForm
          action={setGiftCardDisabledAction}
          cardId={cardId}
          onDone={done}
          submitLabel={disabled ? "Enable card" : "Disable card"}
          danger={!disabled}
        >
          {() => <input type="hidden" name="disabled" value={String(!disabled)} />}
        </ChangeForm>
      </Modal>
    </>
  );
}
