"use client";

import { useActionState, useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { sendContactReplyAction } from "@/app/(admin)/admin/messages/actions";
import type { FormState } from "@/lib/admin/action";
import type { SavedReply } from "@/lib/supabase/queries/contactReplies";
import { FormMessage, SelectField, SubmitButton, TextareaField } from "@/components/admin/ui/Form";
import { useFormResult } from "@/components/admin/ui/useFormResult";

export function ReplyForm({
  id,
  name,
  orderNumber,
  saved,
}: {
  id: string;
  name: string;
  orderNumber: string | null;
  saved: SavedReply[];
}) {
  const router = useRouter();
  const firstName = name.trim().split(/\s+/)[0] || "there";
  const greeting = `Hi ${firstName},\n\n`;
  const [body, setBody] = useState(greeting);
  const [state, formAction] = useActionState<FormState, FormData>(sendContactReplyAction, null);
  const onSuccess = useCallback(() => {
    setBody(greeting);
    router.refresh();
  }, [greeting, router]);
  useFormResult(state, onSuccess);

  const insert = (replyId: string) => {
    const reply = saved.find((entry) => entry.id === replyId);
    if (!reply) return;
    setBody(
      reply.body
        .replace(/\{name\}/g, () => firstName)
        .replace(/(\border )?\{order\}/g, (_match, word = "") => (orderNumber ? `${word}${orderNumber}` : "your order"))
    );
  };

  return (
    <form action={formAction} className="flex flex-col gap-4 border border-border bg-obsidian p-5" noValidate>
      <input type="hidden" name="id" value={id} />
      {saved.length > 0 && (
        <SelectField
          label="Start from a saved reply"
          name="saved"
          state={null}
          defaultValue=""
          onChange={(event) => insert(event.target.value)}
          options={[
            { value: "", label: "Choose…" },
            ...saved.map((reply) => ({ value: reply.id, label: reply.title })),
          ]}
        />
      )}
      <TextareaField
        label="Reply"
        name="body"
        state={state}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        maxLength={5000}
        rows={9}
      />
      <FormMessage state={state} />
      <div>
        <SubmitButton>Send reply</SubmitButton>
      </div>
    </form>
  );
}
