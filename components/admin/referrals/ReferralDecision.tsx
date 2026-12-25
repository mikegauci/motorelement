"use client";

import { useActionState, useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { decideReferralAction } from "@/app/(admin)/admin/referrals/actions";
import { FormMessage, SubmitButton } from "@/components/admin/ui/Form";
import { Modal } from "@/components/admin/ui/Modal";
import { buttonClass } from "@/components/admin/ui/classes";
import { useFormResult } from "@/components/admin/ui/useFormResult";
import type { FormState } from "@/lib/admin/action";
import { REFERRAL_CREDIT } from "@/lib/referrals/terms";

function DecisionForm({ id, approve, onDone }: { id: string; approve: boolean; onDone: () => void }) {
  const [state, formAction] = useActionState<FormState, FormData>(decideReferralAction, null);
  useFormResult(state, onDone);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="approve" value={String(approve)} />
      <FormMessage state={state} />
      <div className="flex justify-end">
        <SubmitButton variant={approve ? "primary" : "danger"}>{approve ? "Approve" : "Reject"}</SubmitButton>
      </div>
    </form>
  );
}

export function ReferralDecision({ id }: { id: string }) {
  const router = useRouter();
  const [decision, setDecision] = useState<"approve" | "reject" | null>(null);
  const close = useCallback(() => setDecision(null), []);
  const done = useCallback(() => {
    setDecision(null);
    router.refresh();
  }, [router]);

  return (
    <div className="flex gap-2">
      <button type="button" onClick={() => setDecision("approve")} className={buttonClass.secondary}>
        Approve
      </button>
      <button type="button" onClick={() => setDecision("reject")} className={buttonClass.danger}>
        Reject
      </button>
      <Modal
        open={decision !== null}
        onClose={close}
        title={decision === "reject" ? "Reject referral" : "Approve referral"}
        description={
          decision === "reject"
            ? "The referrer gets no credit. The friend keeps their discount. This can't be undone."
            : `The referrer gets ${REFERRAL_CREDIT} once the order is delivered, or now if it already was.`
        }
      >
        <DecisionForm key={decision} id={id} approve={decision === "approve"} onDone={done} />
      </Modal>
    </div>
  );
}
