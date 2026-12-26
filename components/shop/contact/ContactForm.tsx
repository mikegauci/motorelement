"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { isSharedDesignToken, sharedDesignPath } from "@/lib/sharedDesigns/path";

type FieldErrors = Partial<Record<"name" | "email" | "message", string>>;

const inputClass =
  "w-full border bg-carbon px-4 py-3 text-base text-white placeholder:text-muted/70 outline-none transition-colors focus:border-ignition md:text-sm";

function fieldClass(error?: string) {
  return `${inputClass} ${error ? "border-redline" : "border-border"}`;
}

export function ContactForm({ supportEmail }: { supportEmail: string }) {
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const successRef = useRef<HTMLDivElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get("artwork");
    if (!isSharedDesignToken(token) || !messageRef.current || messageRef.current.value) return;
    messageRef.current.value = `Please remove this shared artwork: ${window.location.origin}${sharedDesignPath(token)}`;
  }, []);

  useEffect(() => {
    if (status !== "sent") return;
    const box = successRef.current;
    if (box && box.getBoundingClientRect().top < 80) {
      box.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [status]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    setStatus("sending");
    setError(null);
    setFieldErrors({});

    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFieldErrors(json.fieldErrors ?? {});
        setError(json.error ?? "Something went wrong. Please try again.");
        setStatus("idle");
        return;
      }
      form.reset();
      setStatus("sent");
    } catch {
      setError(`We couldn't reach the server. Please try again or email ${supportEmail}.`);
      setStatus("idle");
    }
  }

  if (status === "sent") {
    return (
      <div ref={successRef} role="status" className="border border-border bg-obsidian p-8 text-center">
        <CheckCircle2 className="mx-auto text-ignition" size={40} aria-hidden />
        <p className="mt-4 font-heading text-3xl text-white">MESSAGE SENT</p>
        <p className="mt-2 text-sm text-muted">
          Thanks for getting in touch. We&apos;ll reply to the email address you gave us.
        </p>
        <Button variant="secondary" size="sm" className="mt-6" onClick={() => setStatus("idle")}>
          Send another message
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Name" htmlFor="contact-name" error={fieldErrors.name}>
          <input
            id="contact-name"
            name="name"
            autoComplete="name"
            required
            maxLength={120}
            className={fieldClass(fieldErrors.name)}
            aria-invalid={Boolean(fieldErrors.name)}
          />
        </Field>
        <Field label="Email" htmlFor="contact-email" error={fieldErrors.email}>
          <input
            id="contact-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            className={fieldClass(fieldErrors.email)}
            aria-invalid={Boolean(fieldErrors.email)}
          />
        </Field>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Order number" htmlFor="contact-order" optional>
          <input
            id="contact-order"
            name="orderNumber"
            maxLength={64}
            className={fieldClass()}
          />
        </Field>
        <Field label="Subject" htmlFor="contact-subject" optional>
          <input
            id="contact-subject"
            name="subject"
            maxLength={160}
            className={fieldClass()}
          />
        </Field>
      </div>
      <Field label="Message" htmlFor="contact-message" error={fieldErrors.message}>
        <textarea
          ref={messageRef}
          id="contact-message"
          name="message"
          required
          rows={6}
          maxLength={5000}
          className={`${fieldClass(fieldErrors.message)} resize-y`}
          aria-invalid={Boolean(fieldErrors.message)}
        />
      </Field>
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="contact-website">Website</label>
        <input id="contact-website" name="website" tabIndex={-1} autoComplete="off" />
      </div>

      {error && (
        <p role="alert" className="border border-redline/40 bg-redline/10 px-4 py-3 text-sm text-redline">
          {error}
        </p>
      )}

      <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={status === "sending"}>
        {status === "sending" ? "Sending…" : "Send message"}
      </Button>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  error,
  optional,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  optional?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label
        htmlFor={htmlFor}
        className="mb-2 block font-sub text-xs font-bold uppercase tracking-widest text-muted"
      >
        {label}
        {optional && <span className="ml-2 font-body normal-case tracking-normal text-muted/70">optional</span>}
      </label>
      {children}
      {error && <p className="mt-2 text-xs text-redline">{error}</p>}
    </div>
  );
}
