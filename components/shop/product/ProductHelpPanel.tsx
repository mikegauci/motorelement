"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronDown, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { trackEvent } from "@/lib/analytics/ga";
import { PRODUCTION_DAYS, SHIPPING_DAYS } from "@/lib/shop/productContent";
import {
  HELP_REPLY_TIME,
  onProductHelpOpen,
  type HelpTopic,
} from "@/lib/shop/productHelp";
import { SUPPORT_EMAIL } from "@/lib/shop/siteInfo";

type FieldErrors = Partial<Record<"email" | "message", string>>;

const FOCUSABLE = "a[href], button:not([disabled]), summary, input:not([tabindex='-1']), textarea";
const OVERLAY_NAME = "product-help";
const linkClass = "text-white underline decoration-ignition underline-offset-4 hover:text-ignition";

function fieldClass(error?: string) {
  return `mt-2 w-full border bg-carbon px-4 py-3 text-base text-white outline-none transition-colors focus:border-ignition md:text-sm ${
    error ? "border-redline" : "border-border"
  }`;
}

export default function ProductHelpPanel({
  productSlug,
  sizingNote,
}: {
  productSlug: string;
  sizingNote: string;
}) {
  const [open, setOpen] = useState(false);
  const [topic, setTopic] = useState<HelpTopic | null>(null);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const sentRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setOpen(false), []);

  useEffect(
    () =>
      onProductHelpOpen((nextTopic) => {
        setTopic(nextTopic);
        setStatus((current) => (current === "sent" ? "idle" : current));
        setOpen(true);
        trackEvent("help_open", { product: productSlug, topic: nextTopic ?? "general" });
      }),
    [productSlug]
  );

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.body.dataset.meOverlay = OVERLAY_NAME;
    closeRef.current?.focus({ preventScroll: true });

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        close();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []
      ).filter((element) => element.getClientRects().length > 0);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      const outside = !dialogRef.current?.contains(active);
      if (event.shiftKey && (active === first || outside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || outside)) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = previousOverflow;
      if (document.body.dataset.meOverlay === OVERLAY_NAME) delete document.body.dataset.meOverlay;
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [open, close]);

  useEffect(() => {
    if (status === "sent") sentRef.current?.focus();
  }, [status]);

  function showSizeGuide() {
    close();
    const guide = document.getElementById("size-guide");
    if (!guide) return;
    guide.setAttribute("open", "");
    window.requestAnimationFrame(() => guide.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "sending") return;
    setStatus("sending");
    setError(null);
    setFieldErrors({});
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, message, website, productSlug, topic }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
        fieldErrors?: FieldErrors;
      };
      if (!response.ok) {
        setFieldErrors(result.fieldErrors ?? {});
        setError(result.error ?? "Something went wrong. Please try again.");
        setStatus("idle");
        return;
      }
      setMessage("");
      setStatus("sent");
      trackEvent("help_question_sent", { product: productSlug, topic: topic ?? "general" });
    } catch {
      setError(`We couldn't reach the server. Please try again or email ${SUPPORT_EMAIL}.`);
      setStatus("idle");
    }
  }

  if (!open) return null;

  const answers: { topic: HelpTopic; question: string; answer: React.ReactNode }[] = [
    {
      topic: "photo",
      question: "Will my photo work?",
      answer:
        "Use a side or three-quarter shot in daylight, with the whole car in frame. If the photo misses a detail, describe it in the notes for your illustration.",
    },
    {
      topic: "artwork",
      question: "What if the artwork isn't right?",
      answer:
        "You see AI artwork before you order. Use \"Refine or fix the artwork\" to describe a change, or choose a designer illustration. Nothing is printed until you order.",
    },
    {
      topic: "sizing",
      question: "Which size should I choose?",
      answer: (
        <>
          {sizingNote}{" "}
          <button type="button" onClick={showSizeGuide} className={linkClass}>
            See sizing details
          </button>
        </>
      ),
    },
    {
      topic: "delivery",
      question: "When will it arrive, and what if it's wrong?",
      answer: `Printing takes ${PRODUCTION_DAYS}, then delivery usually takes ${SHIPPING_DAYS}. Designer illustrations take longer. If your order arrives damaged, misprinted or different from your design, we'll reprint or refund it.`,
    },
  ];

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-void/70 backdrop-blur-sm sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="Close help"
        tabIndex={-1}
        className="absolute inset-0 cursor-default"
        onClick={close}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-help-title"
        className="relative flex max-h-[90dvh] w-full max-w-lg flex-col border border-border bg-obsidian"
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-5">
          <h2 id="product-help-title" className="font-heading text-3xl uppercase leading-none text-white">
            Need help?
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={close}
            aria-label="Close help"
            className="-m-2 p-2 text-muted transition-colors hover:text-white"
          >
            <X size={20} />
          </button>
        </div>

        <div className="overflow-y-auto overscroll-contain px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          {answers.map((item) => (
            <details
              key={`${item.topic}-${topic ?? "general"}`}
              open={item.topic === topic}
              className="group border-b border-border"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-sm font-semibold text-white [&::-webkit-details-marker]:hidden">
                {item.question}
                <ChevronDown
                  size={18}
                  aria-hidden
                  className="shrink-0 text-muted transition-transform group-open:rotate-180"
                />
              </summary>
              <p className="pb-4 text-sm leading-relaxed text-muted">{item.answer}</p>
            </details>
          ))}
          <p className="mt-4 text-sm text-muted">
            More answers in the{" "}
            <Link href="/faq" target="_blank" className={linkClass}>
              FAQ
            </Link>
            . Already ordered?{" "}
            <Link href="/track-order" target="_blank" className={linkClass}>
              Track your order
            </Link>
          </p>

          {status === "sent" ? (
            <div
              ref={sentRef}
              tabIndex={-1}
              role="status"
              className="mt-6 border border-border bg-carbon p-6 text-center outline-none"
            >
              <CheckCircle2 className="mx-auto text-ignition" size={32} aria-hidden />
              <p className="mt-3 font-heading text-2xl uppercase text-white">Question sent</p>
              <p className="mt-2 text-sm text-muted">
                {HELP_REPLY_TIME} Look out for an email at {email}.
              </p>
              <Button size="sm" className="mt-5" onClick={close}>
                Back to my design
              </Button>
            </div>
          ) : (
            <form onSubmit={submit} noValidate className="relative mt-6 space-y-4">
              <div>
                <h3 className="font-sub text-sm font-bold uppercase tracking-widest text-white">
                  Ask us a question
                </h3>
                <p className="mt-1 text-sm text-muted">{HELP_REPLY_TIME} Your design stays on this page.</p>
              </div>
              <div>
                <label htmlFor="product-help-email" className="text-sm text-white">
                  Email
                </label>
                <input
                  id="product-help-email"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? "product-help-email-error" : undefined}
                  className={fieldClass(fieldErrors.email)}
                />
                {fieldErrors.email && (
                  <p id="product-help-email-error" className="mt-1 text-xs text-redline">
                    {fieldErrors.email}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="product-help-message" className="text-sm text-white">
                  Question
                </label>
                <textarea
                  id="product-help-message"
                  required
                  rows={4}
                  maxLength={4000}
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  aria-invalid={Boolean(fieldErrors.message)}
                  aria-describedby={fieldErrors.message ? "product-help-message-error" : undefined}
                  className={`${fieldClass(fieldErrors.message)} resize-y`}
                />
                {fieldErrors.message && (
                  <p id="product-help-message-error" className="mt-1 text-xs text-redline">
                    {fieldErrors.message}
                  </p>
                )}
              </div>
              <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
                <label htmlFor="product-help-website">Website</label>
                <input
                  id="product-help-website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(event) => setWebsite(event.target.value)}
                />
              </div>
              {error && (
                <p role="alert" className="border border-redline/40 bg-redline/10 px-4 py-3 text-sm text-redline">
                  {error}
                </p>
              )}
              <Button type="submit" className="w-full" disabled={status === "sending"}>
                {status === "sending" ? "Sending…" : "Send question"}
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
