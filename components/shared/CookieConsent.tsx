"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";

type ConsentChoice = "accepted" | "rejected";

const CONSENT_COOKIE = "me_consent";
const CONSENT_MAX_AGE_SEC = 60 * 60 * 24 * 180;
const OPEN_EVENT = "me:open-cookie-settings";
export const CONSENT_CHANGE_EVENT = "me:consent-change";

export function readConsent(): ConsentChoice | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split("; ")
    .find((part) => part.startsWith(`${CONSENT_COOKIE}=`));
  const value = match?.split("=")[1];
  return value === "accepted" || value === "rejected" ? value : null;
}

function writeConsent(choice: ConsentChoice) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${CONSENT_COOKIE}=${choice}; Max-Age=${CONSENT_MAX_AGE_SEC}; Path=/; SameSite=Lax${secure}`;
  window.dispatchEvent(new CustomEvent(CONSENT_CHANGE_EVENT, { detail: choice }));
}

export function CookieConsent() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!readConsent()) setOpen(true);
    const reopen = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, reopen);
    return () => window.removeEventListener(OPEN_EVENT, reopen);
  }, []);

  if (!open) return null;

  function choose(choice: ConsentChoice) {
    writeConsent(choice);
    setOpen(false);
  }

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Cookie preferences"
      className="fixed inset-x-0 bottom-0 z-[60] border-t border-border bg-obsidian/95 backdrop-blur-sm sm:inset-x-auto sm:bottom-4 sm:left-4 sm:max-w-md sm:border"
    >
      <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5">
        <p className="font-sub text-sm font-bold uppercase tracking-widest text-white">
          Cookies
        </p>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          We use essential cookies to run the shop, like your cart and
          sign-in. With your OK we may also use analytics to improve the
          site. See our{" "}
          <Link
            href="/privacy#cookies"
            className="text-white underline decoration-ignition underline-offset-4 hover:text-ignition"
          >
            privacy policy
          </Link>
          .
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Button variant="secondary" size="sm" onClick={() => choose("rejected")}>
            Reject
          </Button>
          <Button variant="primary" size="sm" onClick={() => choose("accepted")}>
            Accept
          </Button>
        </div>
      </div>
    </div>
  );
}

export function CookieSettingsButton({ className = "" }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
      className={
        className ||
        "font-sub text-sm font-bold uppercase tracking-widest text-white underline decoration-ignition underline-offset-4 hover:text-ignition"
      }
    >
      Cookie settings
    </button>
  );
}
