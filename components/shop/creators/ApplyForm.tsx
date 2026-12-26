"use client";

import { useId, useState, type FormEvent, type InputHTMLAttributes } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { CREATOR_PERCENT_OFF } from "@/lib/creators/terms";

type FieldErrors = Record<string, string[] | undefined>;

const labelClass = "font-sub text-sm font-bold uppercase tracking-widest text-white";
const inputClass = (invalid: boolean) =>
  `w-full min-w-0 border bg-carbon px-4 py-3 text-base text-white outline-none transition-colors placeholder:text-muted/70 focus:border-ignition ${invalid ? "border-redline" : "border-border"}`;

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-sm text-redline">
      {message}
    </p>
  );
}

function Field({
  label,
  name,
  hint,
  errors,
  className = "",
  ...input
}: { label: string; name: string; hint?: string; errors: FieldErrors } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const error = errors[name]?.[0];
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        {...input}
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-note` : undefined}
        className={`${inputClass(Boolean(error))} ${className}`}
      />
      {error ? (
        <FieldError id={`${id}-note`} message={error} />
      ) : (
        hint && (
          <p id={`${id}-note`} className="text-xs leading-relaxed text-muted">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export function ApplyForm({ countries }: { countries: { code: string; name: string }[] }) {
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "sending") return;
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setStatus("sending");
    setError(null);
    setErrors({});
    try {
      const response = await fetch("/api/creators/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, agree: values.agree === "on" }),
      });
      if (response.ok) {
        setStatus("sent");
        return;
      }
      const result = (await response.json().catch(() => ({}))) as { error?: string; fieldErrors?: FieldErrors };
      const fieldErrors = result.fieldErrors ?? {};
      setErrors(fieldErrors);
      setError(result.error ?? "Something went wrong. Please try again.");
      const first = Array.from(form.elements).find((element) => fieldErrors[(element as HTMLInputElement).name]);
      (first as HTMLElement | undefined)?.focus();
    } catch {
      setError("Something went wrong. Check your connection and try again.");
    }
    setStatus("idle");
  }

  if (status === "sent") {
    return (
      <div role="status" className="border border-border bg-obsidian p-6">
        <h3 className="font-heading text-3xl text-white">Application sent</h3>
        <p className="mt-3 text-sm leading-relaxed text-white/80">
          We&apos;ll look at your account and email you our answer. Your code is reserved until then.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-6">
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Name" name="name" errors={errors} autoComplete="name" maxLength={100} required />
        <Field label="Email" name="email" type="email" errors={errors} autoComplete="email" maxLength={254} required />
        <Field label="Instagram" name="instagram" errors={errors} placeholder="@yourname" maxLength={200} autoCapitalize="none" spellCheck={false} hint="Add Instagram, TikTok or both." />
        <Field label="TikTok" name="tiktok" errors={errors} placeholder="@yourname" maxLength={200} autoCapitalize="none" spellCheck={false} />
        <div className="flex min-w-0 flex-col gap-2">
          <label htmlFor="creator-country" className={labelClass}>
            Country
          </label>
          <select
            id="creator-country"
            name="country"
            defaultValue=""
            autoComplete="country"
            required
            aria-invalid={errors.country ? true : undefined}
            aria-describedby={errors.country ? "creator-country-note" : undefined}
            className={inputClass(Boolean(errors.country))}
          >
            <option value="" disabled>
              Choose
            </option>
            {countries.map(({ code, name }) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
          <FieldError id="creator-country-note" message={errors.country?.[0]} />
        </div>
        <Field label="PayPal email" name="paypalEmail" type="email" errors={errors} maxLength={254} required hint="Where we send your commission." />
      </div>
      <Field
        label="The code you want"
        name="code"
        errors={errors}
        className="font-mono uppercase sm:max-w-xs"
        placeholder={`YOURNAME${CREATOR_PERCENT_OFF}`}
        maxLength={15}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        required
        hint="4 to 15 letters and numbers. Pick something easy to say in a video."
      />
      <div>
        <label className="flex items-start gap-3 text-sm leading-relaxed text-white/80">
          <input type="checkbox" name="agree" required className="mt-1 h-5 w-5 shrink-0 accent-ignition" />
          <span>
            I&apos;m 18 or over and agree to the{" "}
            <a href="#terms" className="underline underline-offset-2 hover:text-white">
              creator terms
            </a>
            .
          </span>
        </label>
        <FieldError id="creator-agree-note" message={errors.agree?.[0]} />
      </div>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
      {error && (
        <p role="alert" className="text-sm text-redline">
          {error}
        </p>
      )}
      <div>
        <Button type="submit" size="lg" disabled={status === "sending"}>
          {status === "sending" ? "Sending…" : "Apply"}
        </Button>
        <p className="mt-4 text-xs leading-relaxed text-muted">
          We use these details to review your application, run your code and pay you, not for marketing. See our{" "}
          <Link href="/privacy" className="underline underline-offset-2 hover:text-white">
            privacy policy
          </Link>
          .
        </p>
      </div>
    </form>
  );
}
