"use client";

import { useActionState, useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import {
  correctGiftCardRecipientAction,
  resendGiftCardEmailAction,
} from "@/app/(admin)/admin/gift-cards/actions";
import { FormMessage, SubmitButton, TextField } from "@/components/admin/ui/Form";
import { Modal } from "@/components/admin/ui/Modal";
import { buttonClass } from "@/components/admin/ui/classes";
import { useFormResult } from "@/components/admin/ui/useFormResult";
import type { FormState } from "@/lib/admin/action";

type Dialog = "delivery" | "receipt" | "email";

function ResendForm({ cardId, kind, onDone }: { cardId: string; kind: "delivery" | "receipt"; onDone: () => void }) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [state, formAction] = useActionState<FormState, FormData>(resendGiftCardEmailAction, null);
  useFormResult(state, onDone);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="id" value={cardId} />
      <input type="hidden" name="kind" value={kind} />
      <FormMessage state={state} />
      <div className="flex justify-end">
        <SubmitButton>Send now</SubmitButton>
      </div>
    </form>
  );
}

function EmailForm({ cardId, current, onDone }: { cardId: string; current: string; onDone: () => void }) {
  const [state, formAction] = useActionState<FormState, FormData>(correctGiftCardRecipientAction, null);
  useFormResult(state, onDone);

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="id" value={cardId} />
      <TextField
        label="Recipient email"
        name="email"
        type="email"
        state={state}
        defaultValue={current}
        autoComplete="off"
        data-initial-focus
      />
      <FormMessage state={state} />
      <div className="flex justify-end">
        <SubmitButton>Save email</SubmitButton>
      </div>
    </form>
  );
}

export function GiftCardEmailActions({
  cardId,
  recipientEmail,
  buyerEmail,
  waiting,
  cardActive,
}: {
  cardId: string;
  recipientEmail: string;
  buyerEmail: string | null;
  waiting: boolean;
  cardActive: boolean;
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = useCallback(() => {
    setDialog(null);
    router.refresh();
  }, [router]);

  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => setDialog("email")} className={buttonClass.ghost}>
        Change email
      </button>
      {cardActive && !waiting && (
        <button type="button" onClick={() => setDialog("delivery")} className={buttonClass.ghost}>
          Resend gift card
        </button>
      )}
      {cardActive && buyerEmail && (
        <button type="button" onClick={() => setDialog("receipt")} className={buttonClass.ghost}>
          Resend receipt
        </button>
      )}
      <Modal
        open={dialog === "email"}
        onClose={close}
        title="Change recipient email"
        description={
          waiting
            ? "The waiting delivery will go to the new address at the same time."
            : "This saves the address without sending. If the card already reached someone else, they can still use the code. Disable it and issue a new one instead."
        }
      >
        <EmailForm cardId={cardId} current={recipientEmail} onDone={close} />
      </Modal>
      <Modal
        open={dialog === "delivery"}
        onClose={close}
        title="Resend gift card"
        description={`Sends the same code to ${recipientEmail}.`}
      >
        <ResendForm cardId={cardId} kind="delivery" onDone={close} />
      </Modal>
      <Modal
        open={dialog === "receipt"}
        onClose={close}
        title="Resend receipt"
        description={`Sends the receipt and print link to ${buyerEmail}.`}
      >
        <ResendForm cardId={cardId} kind="receipt" onDone={close} />
      </Modal>
    </div>
  );
}
