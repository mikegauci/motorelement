"use client";

import { useId, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Loader2 } from "lucide-react";
import { saveContentAction } from "@/app/(admin)/admin/content/actions";
import { CONTENT_ICON_NAMES, type ContentData, type ContentIconName, type ContentKey } from "@/lib/content/schemas";
import { buttonClass, inputClass, labelClass } from "@/components/admin/ui/classes";
import { useAdminAction } from "@/components/admin/ui/useAdminAction";

export function useContentEditor<K extends ContentKey>(key: K, initial: ContentData<K>) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const save = useAdminAction(saveContentAction, {
    onSuccess: () => {
      setDirty(false);
      router.refresh();
    },
  });

  const update = (patch: Partial<ContentData<K>>) => {
    setValue((current) => ({ ...current, ...patch }));
    setDirty(true);
  };

  return {
    value,
    update,
    dirty,
    pending: save.pending,
    save: () => save.run({ key, data: value }),
  };
}

export function TextInput({
  label,
  value,
  onChange,
  maxLength,
  hint,
  rows,
  placeholder,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  hint?: ReactNode;
  rows?: number;
  placeholder?: string;
  type?: "text" | "datetime-local";
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      {rows ? (
        <textarea
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          maxLength={maxLength}
          rows={rows}
          placeholder={placeholder}
          aria-describedby={hint ? `${id}-hint` : undefined}
          className={`${inputClass} h-auto py-2 leading-relaxed`}
        />
      ) : (
        <input
          id={id}
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          maxLength={maxLength}
          placeholder={placeholder}
          aria-describedby={hint ? `${id}-hint` : undefined}
          className={inputClass}
        />
      )}
      {hint && (
        <p id={`${id}-hint`} className="font-body text-xs text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

export function IconSelect({
  value,
  onChange,
}: {
  value: ContentIconName;
  onChange: (value: ContentIconName) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        Icon
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value as ContentIconName)}
        className={inputClass}
      >
        {CONTENT_ICON_NAMES.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 font-body text-sm text-white">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 accent-ignition"
      />
      {label}
    </label>
  );
}

export function MoveButtons({
  index,
  count,
  onMove,
  disabled,
  label,
}: {
  index: number;
  count: number;
  onMove: (from: number, to: number) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <div className="flex gap-1">
      <button
        type="button"
        onClick={() => onMove(index, index - 1)}
        disabled={disabled || index === 0}
        aria-label={`Move ${label} up`}
        className={buttonClass.ghost}
      >
        <ArrowUp className="h-3.5 w-3.5" aria-hidden />
      </button>
      <button
        type="button"
        onClick={() => onMove(index, index + 1)}
        disabled={disabled || index === count - 1}
        aria-label={`Move ${label} down`}
        className={buttonClass.ghost}
      >
        <ArrowDown className="h-3.5 w-3.5" aria-hidden />
      </button>
    </div>
  );
}

export function moveItem<T>(items: T[], from: number, to: number) {
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export function SaveBar({
  dirty,
  pending,
  onSave,
  label = "Save and publish",
}: {
  dirty: boolean;
  pending: boolean;
  onSave: () => void;
  label?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" onClick={onSave} disabled={pending || !dirty} className={buttonClass.primary}>
        {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        {label}
      </button>
      {dirty && !pending && <span className="font-body text-xs text-muted">Unsaved changes</span>}
    </div>
  );
}

export function EditorCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 border border-border bg-carbon/40 p-4">
      <p className={labelClass}>{title}</p>
      {children}
    </div>
  );
}
