"use client";

import { useActionState, useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { decideCreatorAction } from "@/app/(admin)/admin/creators/actions";
import { FormMessage, SubmitButton } from "@/components/admin/ui/Form";
import { Modal } from "@/components/admin/ui/Modal";
import { buttonClass } from "@/components/admin/ui/classes";
import { useFormResult } from "@/components/admin/ui/useFormResult";
import type { FormState } from "@/lib/admin/action";
import { CREATOR_PERCENT_OFF } from "@/lib/creators/terms";

const DECISIONS = {
  approve: {
    label: "Approve",
    variant: "primary",
    text: (code: string) => `${code} starts working straight away for ${CREATOR_PERCENT_OFF}% off, and they get an email with their code and link.`,
  },
  reject: {
    label: "Reject",
    variant: "danger",
    text: () => "They get a short, polite email. They can apply again later. This can't be undone.",
  },
  pause: {
    label: "Pause",
    variant: "danger",
    text: (code: string) => `${code} and their link stop working. They aren't emailed.`,
  },
  resume: { label: "Resume", variant: "primary", text: (code: string) => `${code} and their link work again.` },
  resend: { label: "Resend email", variant: "secondary", text: () => "Sends the last email about their application again." },
} as const;

type Decision = keyof typeof DECISIONS;

const BY_STATUS: Record<string, Decision[]> = {
  applied: ["approve", "reject"],
  approved: ["pause"],
  paused: ["resume"],
  rejected: [],
  erased: [],
};

function DecisionForm({ id, decision, onDone }: { id: string; decision: Decision; onDone: () => void }) {
  const [state, formAction] = useActionState<FormState, FormData>(decideCreatorAction, null);
  useFormResult(state, onDone);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="decision" value={decision} />
      <FormMessage state={state} />
      <div className="flex justify-end">
        <SubmitButton variant={DECISIONS[decision].variant}>{DECISIONS[decision].label}</SubmitButton>
      </div>
    </form>
  );
}

export function CreatorActions({
  id,
  code,
  status,
  emailFailed,
}: {
  id: string;
  code: string;
  status: string;
  emailFailed: boolean;
}) {
  const router = useRouter();
  const [decision, setDecision] = useState<Decision | null>(null);
  const close = useCallback(() => setDecision(null), []);
  const done = useCallback(() => {
    setDecision(null);
    router.refresh();
  }, [router]);
  const choices = [...(BY_STATUS[status] ?? []), ...(emailFailed && status !== "paused" && status !== "erased" ? (["resend"] as const) : [])];

  return (
    <div className="flex flex-wrap gap-2">
      {choices.map((choice) => (
        <button
          key={choice}
          type="button"
          onClick={() => setDecision(choice)}
          className={buttonClass[DECISIONS[choice].variant === "danger" ? "danger" : "secondary"]}
        >
          {DECISIONS[choice].label}
        </button>
      ))}
      <Modal
        open={decision !== null}
        onClose={close}
        title={decision ? DECISIONS[decision].label : ""}
        description={decision ? DECISIONS[decision].text(code) : ""}
      >
        {decision && <DecisionForm key={decision} id={id} decision={decision} onDone={done} />}
      </Modal>
    </div>
  );
}
