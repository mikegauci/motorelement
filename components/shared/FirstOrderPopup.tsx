"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { CONSENT_CHANGE_EVENT } from "./CookieConsent";
import { readConsent } from "@/lib/analytics/consent";

const STORAGE_KEY = "me_first_order";
const SESSION_SKIP_KEY = "me_first_order_skip";
const DELAY_MS = 15000;
const EXCLUDED_PREFIXES = ["/admin", "/account", "/cart", "/checkout", "/order-confirmation", "/login", "/r", "/creators"];

type PopupFlag = "dismissed" | "subscribed" | "customer";
type Status = "idle" | "sending" | "sent" | "error";

function readFlag(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY) || sessionStorage.getItem(SESSION_SKIP_KEY);
  } catch {
    return "unavailable";
  }
}

function writeFlag(flag: PopupFlag) {
  try {
    localStorage.setItem(STORAGE_KEY, flag);
  } catch {}
}

function isExcluded(pathname: string) {
  return EXCLUDED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function FirstOrderPopup({ percentOff, days }: { percentOff: number; days: number }) {
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  const armedRef = useRef(false);
  const pendingRef = useRef(false);
  const triggeredRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);

  const trigger = useCallback(() => {
    if (triggeredRef.current || readFlag()) return;
    const helpOpen = document.body.dataset.meOverlay === "product-help";
    if (helpOpen || isExcluded(pathnameRef.current) || !readConsent()) {
      pendingRef.current = true;
      return;
    }
    triggeredRef.current = true;
    pendingRef.current = false;
    fetch("/api/first-order", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : { eligible: false }))
      .then((result: { eligible?: boolean }) => {
        if (result.eligible && !readFlag()) {
          setOpen(true);
          return;
        }
        try {
          sessionStorage.setItem(SESSION_SKIP_KEY, "1");
        } catch {}
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    pathnameRef.current = pathname;
    if (pathname.startsWith("/order-confirmation")) writeFlag("customer");
    if (pendingRef.current) trigger();
  }, [pathname, trigger]);

  useEffect(() => {
    if (armedRef.current || readFlag()) return;
    armedRef.current = true;
    const timer = window.setTimeout(trigger, DELAY_MS);
    const finePointer = window.matchMedia("(pointer: fine)").matches;
    const onMouseOut = (event: MouseEvent) => {
      if (!event.relatedTarget && event.clientY <= 0) trigger();
    };
    const onConsent = () => {
      if (pendingRef.current) trigger();
    };
    if (finePointer) document.addEventListener("mouseout", onMouseOut);
    window.addEventListener(CONSENT_CHANGE_EVENT, onConsent);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("mouseout", onMouseOut);
      window.removeEventListener(CONSENT_CHANGE_EVENT, onConsent);
      armedRef.current = false;
    };
  }, [trigger]);

  const close = useCallback(() => {
    setOpen(false);
    if (status !== "sent") writeFlag("dismissed");
  }, [status]);

  useEffect(() => {
    if (!open) return;
    document.body.dataset.meOverlay = "first-order";
    inputRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      delete document.body.dataset.meOverlay;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setStatus("sending");
    setError(null);
    try {
      const response = await fetch("/api/first-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, website }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setStatus("error");
        setError(result.error ?? "Something went wrong. Please try again.");
        return;
      }
      writeFlag("subscribed");
      setStatus("sent");
    } catch {
      setStatus("error");
      setError("Something went wrong. Please try again.");
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-void/70 backdrop-blur-sm sm:items-center sm:p-4">
      <button type="button" aria-label="Close" className="absolute inset-0 cursor-default" onClick={close} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="first-order-title"
        className="relative w-full max-w-md border border-border bg-obsidian p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:p-8"
      >
        <button
          type="button"
          onClick={close}
          aria-label="Close"
          className="absolute right-3 top-3 p-2 text-muted transition-colors hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>

        {status === "sent" ? (
          <div>
            <p className="font-sub text-xs font-bold uppercase tracking-widest text-ignition">Check your inbox</p>
            <h2 id="first-order-title" className="mt-2 font-heading text-3xl font-black uppercase leading-none text-white">
              Your code is on its way
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              We&apos;ve emailed your {percentOff}% code. Enter it at checkout. If you&apos;ve ordered with us
              before, this offer won&apos;t apply. Can&apos;t see it? Check your spam folder.
            </p>
            <Button className="mt-6 w-full" onClick={close}>
              Start designing
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate>
            <p className="font-sub text-xs font-bold uppercase tracking-widest text-ignition">First order</p>
            <h2 id="first-order-title" className="mt-2 font-heading text-4xl font-black uppercase leading-none text-white">
              {percentOff}% off your order
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              Get {percentOff}% off your first custom tee, hoodie or mug. We&apos;ll email you a one-time code.
            </p>
            <label htmlFor="first-order-email" className="sr-only">
              Email address
            </label>
            <input
              ref={inputRef}
              id="first-order-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              aria-invalid={status === "error" || undefined}
              aria-describedby={error ? "first-order-error" : undefined}
              className="mt-5 w-full border border-border bg-carbon px-4 py-3 text-base text-white placeholder:text-muted focus:border-ignition focus:outline-none"
            />
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
              className="hidden"
              aria-hidden="true"
            />
            {error && (
              <p id="first-order-error" role="alert" className="mt-2 text-sm text-ignition">
                {error}
              </p>
            )}
            <Button type="submit" className="mt-4 w-full" disabled={status === "sending" || !email.trim()}>
              {status === "sending" ? "Sending…" : "Email my code"}
            </Button>
            <button type="button" onClick={close} className="mt-3 w-full py-2 text-xs text-muted hover:text-white">
              No thanks
            </button>
            <p className="mt-3 text-[11px] leading-relaxed text-muted">
              First orders only. One single-use code per email, valid {days} days. By signing up you agree to
              receive marketing emails from Motor Element; unsubscribe any time. See our{" "}
              <Link href="/privacy" className="underline underline-offset-2 hover:text-white">
                privacy policy
              </Link>
              .
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
