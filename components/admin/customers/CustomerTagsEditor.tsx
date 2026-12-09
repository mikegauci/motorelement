"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, X } from "lucide-react";
import { setCustomerTagsAction } from "@/app/(admin)/admin/customers/actions";
import { useAdminAction } from "@/components/admin/ui/useAdminAction";
import { buttonClass, inputClass } from "@/components/admin/ui/classes";

export function CustomerTagsEditor({
  customerId,
  tags,
  suggestions,
  disabled = false,
}: {
  customerId: string;
  tags: string[];
  suggestions: string[];
  disabled?: boolean;
}) {
  const router = useRouter();
  const listId = useId();
  const [draft, setDraft] = useState("");
  const save = useAdminAction(setCustomerTagsAction, { onSuccess: () => router.refresh() });

  const commit = (next: string[]) => {
    if (save.pending) return;
    save.run({ id: customerId, tags: next });
  };

  const add = () => {
    const tag = draft.trim().toLowerCase();
    if (!tag || tags.includes(tag)) {
      setDraft("");
      return;
    }
    setDraft("");
    commit([...tags, tag]);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      add();
    }
  };

  const unused = suggestions.filter((tag) => !tags.includes(tag));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {tags.length === 0 && <span className="font-body text-sm text-muted">No tags yet.</span>}
        {tags.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 border border-border px-2 py-1 font-mono text-xs text-white"
          >
            {tag}
            {!disabled && (
              <button
                type="button"
                onClick={() => commit(tags.filter((entry) => entry !== tag))}
                disabled={save.pending}
                aria-label={`Remove tag ${tag}`}
                className="text-muted hover:text-redline disabled:opacity-50"
              >
                <X className="h-3 w-3" aria-hidden />
              </button>
            )}
          </span>
        ))}
        {save.pending && <Loader2 className="h-4 w-4 animate-spin text-muted" aria-label="Saving" />}
      </div>
      {!disabled && (
        <div className="flex gap-2">
          <label className="flex-1">
            <span className="sr-only">Add tag</span>
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              list={listId}
              maxLength={32}
              placeholder="Add tag, e.g. vip"
              className={inputClass}
            />
          </label>
          <datalist id={listId}>
            {unused.map((tag) => (
              <option key={tag} value={tag} />
            ))}
          </datalist>
          <button
            type="button"
            onClick={add}
            disabled={save.pending || !draft.trim()}
            className={`${buttonClass.secondary} px-3`}
          >
            <Plus className="h-4 w-4" aria-hidden />
            Add
          </button>
        </div>
      )}
      {!disabled && unused.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-body text-xs text-muted">In use:</span>
          {unused.slice(0, 12).map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => commit([...tags, tag])}
              disabled={save.pending}
              className="border border-dashed border-border px-1.5 py-0.5 font-mono text-xs text-muted hover:border-white/30 hover:text-white disabled:opacity-50"
            >
              + {tag}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
