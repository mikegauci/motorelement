"use client";

import { useActionState, useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, ScanSearch } from "lucide-react";
import { findGiftCardAction, issueGiftCardAction } from "@/app/(admin)/admin/gift-cards/actions";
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
import { CodeResult } from "./CodeResult";

const KIND_OPTIONS = [
  { value: "gift_card", label: "Gift card (never expires)" },
  { value: "store_credit", label: "Store credit" },
] as const;

function IssueForm({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const [requestId] = useState(() => crypto.randomUUID());
  const [kind, setKind] = useState("gift_card");
  const [issued, setIssued] = useState<{ id: string; code: string } | null>(null);
  const [state, formAction] = useActionState<FormState, FormData>(issueGiftCardAction, null);
  const onSuccess = useCallback(
    (data: unknown) => {
      setIssued(data as { id: string; code: string });
      router.refresh();
    },
    [router]
  );
  useFormResult(state, onSuccess);

  if (issued) {
    return (
      <div className="flex flex-col gap-4">
        <CodeResult code={issued.code} />
        <p className="font-body text-sm text-muted">
          No email was sent. You can show this code again from the card&apos;s page.
        </p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onDone} className={buttonClass.secondary}>
            Close
          </button>
          <Link href={`/admin/gift-cards/${issued.id}`} className={buttonClass.primary}>
            View card
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="requestId" value={requestId} />
      <SelectField
        label="Type"
        name="kind"
        state={state}
        options={KIND_OPTIONS}
        value={kind}
        onChange={(event) => setKind(event.target.value)}
      />
      <TextField
        label="Amount (USD)"
        name="amount"
        state={state}
        inputMode="decimal"
        placeholder="25.00"
        hint="Up to $250."
      />
      {kind === "store_credit" && (
        <TextField
          label="Expires on"
          name="expiresOn"
          type="date"
          state={state}
          hint="Optional. Ends 23:59 UTC."
        />
      )}
      <TextField
        label="Customer email"
        name="customerEmail"
        type="email"
        state={state}
        autoComplete="off"
        hint="Optional. Links the card to an existing customer. No email is sent."
      />
      <TextareaField label="Reason" name="reason" state={state} maxLength={500} />
      <FormMessage state={state} />
      <div className="flex justify-end">
        <SubmitButton>Issue card</SubmitButton>
      </div>
    </form>
  );
}

function FindForm() {
  const router = useRouter();
  const [state, formAction] = useActionState<FormState, FormData>(findGiftCardAction, null);
  const onSuccess = useCallback(
    (data: unknown) => router.push(`/admin/gift-cards/${(data as { id: string }).id}`),
    [router]
  );
  useFormResult(state, onSuccess);

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <TextField
        label="Code"
        name="code"
        state={state}
        autoComplete="off"
        spellCheck={false}
        maxLength={64}
        placeholder="XXXX-XXXX-XXXX-XXXX"
        data-initial-focus
      />
      <FormMessage state={state} />
      <div className="flex justify-end">
        <SubmitButton>Find card</SubmitButton>
      </div>
    </form>
  );
}

export function GiftCardListActions() {
  const [dialog, setDialog] = useState<"find" | "issue" | null>(null);
  const close = useCallback(() => setDialog(null), []);

  return (
    <>
      <button type="button" onClick={() => setDialog("find")} className={buttonClass.secondary}>
        <ScanSearch className="h-4 w-4" aria-hidden />
        Find by code
      </button>
      <button type="button" onClick={() => setDialog("issue")} className={buttonClass.primary}>
        <Plus className="h-4 w-4" aria-hidden />
        Issue card
      </button>
      <Modal
        open={dialog === "find"}
        onClose={close}
        title="Find by code"
        description="Enter the full code. It is not saved in the page address."
      >
        <FindForm />
      </Modal>
      <Modal open={dialog === "issue"} onClose={close} title="Issue card">
        <IssueForm onDone={close} />
      </Modal>
    </>
  );
}
