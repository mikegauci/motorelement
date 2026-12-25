"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import {
  formatGiftValue,
  formatSendTime,
  GIFT_CARD_AMOUNTS,
  lastSendTime,
  MAX_GIFT_CARD_CENTS,
  MAX_MESSAGE_LENGTH,
  MAX_NAME_LENGTH,
  MIN_GIFT_CARD_CENTS,
} from "@/lib/giftCards/options";
import { GiftCardVisual } from "./GiftCardVisual";

type FieldName = "amount" | "recipientName" | "recipientEmail" | "senderName" | "message" | "delivery";
type FieldErrors = Partial<Record<FieldName, string[]>>;

const DEFAULT_SEND_TIME = "09:00";
const PLACEHOLDER_CODE = "XXXX-XXXX-XXXX-XXXX";
const labelClass = "font-sub text-sm font-bold uppercase tracking-widest text-white";
const legendClass = "font-heading text-2xl text-white";
const choiceClass =
  "flex min-h-12 cursor-pointer items-center justify-center border border-border bg-carbon px-3 text-center font-sub text-lg font-bold text-white transition-colors hover:border-white/40 has-[:checked]:border-ignition has-[:checked]:bg-ignition/15 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white";

function localDay(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function localTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function inputClass(invalid: boolean) {
  return `w-full border bg-carbon px-4 py-3 text-base text-white placeholder:text-muted/70 outline-none transition-colors focus:border-ignition md:text-sm ${invalid ? "border-redline" : "border-border"}`;
}

function Field({
  label,
  hint,
  error,
  invalid = Boolean(error),
  describedBy,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  invalid?: boolean;
  describedBy?: string;
  children: (props: { id: string; "aria-invalid"?: true; "aria-describedby"?: string; className: string }) => ReactNode;
}) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      {children({
        id,
        "aria-invalid": invalid ? true : undefined,
        "aria-describedby": note ? `${id}-note` : describedBy,
        className: inputClass(invalid),
      })}
      {note && (
        <p id={`${id}-note`} className={`text-sm ${error ? "text-redline" : "text-white/60"}`}>
          {note}
        </p>
      )}
    </div>
  );
}

export function GiftCardForm() {
  const [amount, setAmount] = useState<number | "custom">(GIFT_CARD_AMOUNTS[1]);
  const [customAmount, setCustomAmount] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [senderName, setSenderName] = useState("");
  const [message, setMessage] = useState("");
  const [timing, setTiming] = useState<"now" | "date">("now");
  const [sendDay, setSendDay] = useState("");
  const [sendClock, setSendClock] = useState(DEFAULT_SEND_TIME);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const sendNoteId = useId();
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) setSubmitting(false);
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  useEffect(() => {
    if (Object.keys(fieldErrors).length === 0) return;
    formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [fieldErrors]);

  const cents = amount === "custom" ? Math.round(Number(customAmount) * 100) || 0 : amount;
  const sendDate = timing === "date" && sendDay && sendClock ? new Date(`${sendDay}T${sendClock}`) : null;
  const sendAt = sendDate && !Number.isNaN(sendDate.getTime()) ? sendDate.toISOString() : null;
  const errorFor = (field: FieldName) => fieldErrors[field]?.[0];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (timing === "date" && !sendAt) {
      setFieldErrors({ delivery: ["Pick a date and time."] });
      setError("Check the highlighted fields.");
      return;
    }
    setSubmitting(true);
    setError(null);
    setFieldErrors({});
    try {
      const response = await fetch("/api/gift-cards/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: cents,
          recipientName,
          recipientEmail,
          senderName,
          message,
          delivery: sendAt ? { at: sendAt, timeZone: localTimeZone() } : null,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
        fieldErrors?: FieldErrors;
      };
      if (response.ok && data.url) {
        window.location.assign(data.url);
        return;
      }
      setFieldErrors(data.fieldErrors ?? {});
      setError(data.error ?? "Checkout failed. Please try again.");
    } catch {
      setError("Checkout failed. Check your connection and try again.");
    }
    setSubmitting(false);
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:gap-16">
      <div className="lg:order-2">
        <div className="lg:sticky lg:top-28">
          <GiftCardVisual
            value={cents > 0 ? formatGiftValue(cents) : "$0"}
            recipientName={recipientName.trim() || "Their name"}
            senderName={senderName.trim() || "Your name"}
            message={message.trim()}
            code={PLACEHOLDER_CODE}
          />
          <p className="mt-5 text-sm text-white/60">
            {sendAt
              ? `Emailed on ${formatSendTime(sendAt, localTimeZone())}.`
              : "Emailed as soon as you pay."}{" "}
            Your receipt has a link to print it too.
          </p>
        </div>
      </div>

      <form ref={formRef} onSubmit={handleSubmit} noValidate className="flex min-w-0 flex-col gap-10">
        <fieldset className="min-w-0">
          <legend className={legendClass}>Amount</legend>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {GIFT_CARD_AMOUNTS.map((option) => (
              <label key={option} className={choiceClass}>
                <input
                  type="radio"
                  name="amount"
                  className="sr-only"
                  checked={amount === option}
                  onChange={() => setAmount(option)}
                />
                {formatGiftValue(option)}
              </label>
            ))}
            <label className={`${choiceClass} col-span-2 sm:col-span-1`}>
              <input
                type="radio"
                name="amount"
                className="sr-only"
                checked={amount === "custom"}
                onChange={() => setAmount("custom")}
              />
              Other
            </label>
          </div>
          {amount === "custom" && (
            <div className="mt-4 sm:max-w-xs">
              <Field
                label="Your amount (USD)"
                hint={`Whole dollars, ${formatGiftValue(MIN_GIFT_CARD_CENTS)} to ${formatGiftValue(MAX_GIFT_CARD_CENTS)}.`}
                error={errorFor("amount")}
              >
                {(props) => (
                  <input
                    {...props}
                    type="text"
                    inputMode="numeric"
                    maxLength={3}
                    value={customAmount}
                    onChange={(event) => setCustomAmount(event.target.value.replace(/\D/g, ""))}
                    placeholder="150"
                  />
                )}
              </Field>
            </div>
          )}
        </fieldset>

        <fieldset className="min-w-0">
          <legend className={legendClass}>Who it&apos;s for</legend>
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            <Field label="Their name" error={errorFor("recipientName")}>
              {(props) => (
                <input
                  {...props}
                  type="text"
                  autoComplete="off"
                  maxLength={MAX_NAME_LENGTH}
                  value={recipientName}
                  onChange={(event) => setRecipientName(event.target.value)}
                />
              )}
            </Field>
            <Field label="Their email" error={errorFor("recipientEmail")}>
              {(props) => (
                <input
                  {...props}
                  type="email"
                  autoComplete="off"
                  maxLength={254}
                  value={recipientEmail}
                  onChange={(event) => setRecipientEmail(event.target.value)}
                />
              )}
            </Field>
            <div className="sm:col-span-2">
              <Field label="Your name" error={errorFor("senderName")}>
                {(props) => (
                  <input
                    {...props}
                    type="text"
                    autoComplete="name"
                    maxLength={MAX_NAME_LENGTH}
                    value={senderName}
                    onChange={(event) => setSenderName(event.target.value)}
                  />
                )}
              </Field>
            </div>
            <div className="sm:col-span-2">
              <Field
                label="Message (optional)"
                hint={`${message.length}/${MAX_MESSAGE_LENGTH}`}
                error={errorFor("message")}
              >
                {(props) => (
                  <textarea
                    {...props}
                    rows={4}
                    maxLength={MAX_MESSAGE_LENGTH}
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                  />
                )}
              </Field>
            </div>
          </div>
        </fieldset>

        <fieldset className="min-w-0">
          <legend className={legendClass}>When to send it</legend>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <label className={choiceClass}>
              <input
                type="radio"
                name="timing"
                className="sr-only"
                checked={timing === "now"}
                onChange={() => setTiming("now")}
              />
              Right away
            </label>
            <label className={choiceClass}>
              <input
                type="radio"
                name="timing"
                className="sr-only"
                checked={timing === "date"}
                onChange={() => setTiming("date")}
              />
              Schedule it
            </label>
          </div>
          {timing === "date" && (
            <div className="mt-4">
              <div className="grid gap-3 min-[360px]:grid-cols-2">
                <Field label="Date" invalid={Boolean(errorFor("delivery"))} describedBy={sendNoteId}>
                  {(props) => (
                    <input
                      {...props}
                      className={`${props.className} min-h-12 [color-scheme:dark]`}
                      type="date"
                      min={localDay(new Date())}
                      max={localDay(lastSendTime())}
                      value={sendDay}
                      onChange={(event) => setSendDay(event.target.value)}
                    />
                  )}
                </Field>
                <Field label="Time" invalid={Boolean(errorFor("delivery"))} describedBy={sendNoteId}>
                  {(props) => (
                    <input
                      {...props}
                      className={`${props.className} min-h-12 [color-scheme:dark]`}
                      type="time"
                      step={900}
                      value={sendClock}
                      onChange={(event) => setSendClock(event.target.value)}
                    />
                  )}
                </Field>
              </div>
              <p id={sendNoteId} className={`mt-2 text-sm ${errorFor("delivery") ? "text-redline" : "text-white/60"}`}>
                {errorFor("delivery") ??
                  `In your time zone (${localTimeZone().replace(/_/g, " ")}). It can take up to 15 minutes to send.`}
              </p>
            </div>
          )}
        </fieldset>

        <div>
          {error && (
            <p role="alert" className="mb-4 text-sm text-redline">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" disabled={submitting} className="w-full">
            {submitting ? "Opening checkout..." : `Pay ${cents > 0 ? formatGiftValue(cents) : ""}`.trim()}
          </Button>
          <p className="mt-4 text-sm text-white/60">
            You&apos;ll pay securely with Stripe. Discount codes and gift cards can&apos;t be used to buy a gift card.
          </p>
        </div>
      </form>
    </div>
  );
}
