"use client";

import { useActionState, useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { removeSharedDesignAction } from "@/app/(admin)/admin/shared-designs/actions";
import { FormMessage, SubmitButton } from "@/components/admin/ui/Form";
import { Modal } from "@/components/admin/ui/Modal";
import { buttonClass } from "@/components/admin/ui/classes";
import { useFormResult } from "@/components/admin/ui/useFormResult";
import type { FormState } from "@/lib/admin/action";

function RemoveForm({ id, onDone }: { id: string; onDone: () => void }) {
  const [state, formAction] = useActionState<FormState, FormData>(removeSharedDesignAction, null);
  useFormResult(state, onDone);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={id} />
      <FormMessage state={state} />
      <div className="flex justify-end">
        <SubmitButton variant="danger">Remove</SubmitButton>
      </div>
    </form>
  );
}

export function RemoveSharedDesign({ id }: { id: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const done = useCallback(() => {
    setOpen(false);
    router.refresh();
  }, [router]);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={buttonClass.danger}>
        Remove
      </button>
      <Modal
        open={open}
        onClose={close}
        title="Remove shared artwork"
        description="The page stops working and the picture is deleted. This can't be undone. Pictures people already saved, or that still show in a chat, can't be taken back."
      >
        <RemoveForm id={id} onDone={done} />
      </Modal>
    </>
  );
}
