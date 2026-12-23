"use client";

import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import type { FormState } from "@/lib/admin/action";
import { buttonClass, inputClass, labelClass, type ButtonVariant } from "./classes";

export function TextField({
  label,
  name,
  state,
  hint,
  ...props
}: {
  label: string;
  name: string;
  state: FormState;
  hint?: ReactNode;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "name">) {
  const id = useId();
  const errors = state && !state.ok ? state.fieldErrors?.[name] : undefined;
  const describedBy = errors ? `${id}-error` : hint ? `${id}-hint` : undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        id={id}
        name={name}
        aria-invalid={errors ? true : undefined}
        aria-describedby={describedBy}
        className={inputClass}
        {...props}
      />
      {errors ? (
        <p id={`${id}-error`} className="font-body text-xs text-redline">
          {errors[0]}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="font-body text-xs text-muted">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

function useFieldIds(name: string, state: FormState, hint?: ReactNode) {
  const id = useId();
  const errors = state && !state.ok ? state.fieldErrors?.[name] : undefined;
  const describedBy = errors ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return { id, errors, describedBy };
}

function FieldFooter({
  id,
  errors,
  hint,
}: {
  id: string;
  errors?: string[];
  hint?: ReactNode;
}) {
  if (errors) {
    return (
      <p id={`${id}-error`} className="font-body text-xs text-redline">
        {errors[0]}
      </p>
    );
  }
  if (!hint) return null;
  return (
    <p id={`${id}-hint`} className="font-body text-xs text-muted">
      {hint}
    </p>
  );
}

export function SelectField({
  label,
  name,
  state,
  hint,
  options,
  ...props
}: {
  label: string;
  name: string;
  state: FormState;
  hint?: ReactNode;
  options: readonly { value: string; label: string }[];
} & Omit<SelectHTMLAttributes<HTMLSelectElement>, "name">) {
  const { id, errors, describedBy } = useFieldIds(name, state, hint);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <select
        id={id}
        name={name}
        aria-invalid={errors ? true : undefined}
        aria-describedby={describedBy}
        className={inputClass}
        {...props}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <FieldFooter id={id} errors={errors} hint={hint} />
    </div>
  );
}

export function TextareaField({
  label,
  name,
  state,
  hint,
  ...props
}: {
  label: string;
  name: string;
  state: FormState;
  hint?: ReactNode;
} & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "name">) {
  const { id, errors, describedBy } = useFieldIds(name, state, hint);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <textarea
        id={id}
        name={name}
        aria-invalid={errors ? true : undefined}
        aria-describedby={describedBy}
        className={`${inputClass} h-auto min-h-24 py-2`}
        {...props}
      />
      <FieldFooter id={id} errors={errors} hint={hint} />
    </div>
  );
}

export function FormMessage({ state }: { state: FormState }) {
  const pathname = usePathname();
  if (!state || state.ok) return null;
  return (
    <p role="alert" className="font-body text-sm text-redline">
      {state.error}
      {state.reverify && (
        <Link
          href={`/auth/staff?next=${encodeURIComponent(pathname)}`}
          className="ml-2 font-bold text-white underline"
        >
          Enter code
        </Link>
      )}
    </p>
  );
}

export function SubmitButton({
  children,
  variant = "primary",
}: {
  children: ReactNode;
  variant?: ButtonVariant;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={buttonClass[variant]}>
      {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
