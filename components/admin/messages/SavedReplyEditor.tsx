"use client";

import { useActionState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { deleteSavedReplyAction, saveSavedReplyAction } from "@/app/(admin)/admin/messages/actions";
import type { FormState } from "@/lib/admin/action";
import type { SavedReply } from "@/lib/supabase/queries/contactReplies";
import { FormMessage, SubmitButton, TextField, TextareaField } from "@/components/admin/ui/Form";
import { useAdminAction } from "@/components/admin/ui/useAdminAction";
import { useFormResult } from "@/components/admin/ui/useFormResult";
import { buttonClass } from "@/components/admin/ui/classes";

export function SavedReplyEditor({ reply }: { reply?: SavedReply }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const clearing = useRef(false);
  const [state, formAction] = useActionState<FormState, FormData>(saveSavedReplyAction, null);
  const onSuccess = useCallback(() => {
    if (!reply) {
      clearing.current = true;
      form.current?.reset();
      clearing.current = false;
    }
    router.refresh();
  }, [reply, router]);
  useFormResult(state, onSuccess);
  const remove = useAdminAction(deleteSavedReplyAction, { onSuccess: () => router.refresh() });

  return (
    <form
      ref={form}
      action={formAction}
      onReset={(event) => {
        if (!clearing.current) event.preventDefault();
      }}
      className="flex flex-col gap-4"
      noValidate
    >
      {reply && <input type="hidden" name="id" value={reply.id} />}
      <TextField label="Name" name="title" state={state} defaultValue={reply?.title} maxLength={80} />
      <TextareaField
        label="Text"
        name="body"
        state={state}
        defaultValue={reply?.body}
        maxLength={5000}
        rows={7}
        hint="{name} becomes the customer's first name and {order} their order number."
      />
      <FormMessage state={state} />
      <div className="flex flex-wrap gap-2">
        <SubmitButton variant={reply ? "secondary" : "primary"}>{reply ? "Save" : "Add reply"}</SubmitButton>
        {reply && (
          <button
            type="button"
            disabled={remove.pending}
            onClick={() => remove.run({ id: reply.id })}
            className={buttonClass.danger}
          >
            <Trash2 className="h-4 w-4" aria-hidden />
            Delete
          </button>
        )}
      </div>
    </form>
  );
}
