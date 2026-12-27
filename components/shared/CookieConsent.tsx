"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { acceptUnlessChosen, readConsent, subscribeConsent, writeConsent, type ConsentChoice } from "@/lib/analytics/consent";

const OPEN_EVENT = "me:open-cookie-settings";

const MESSAGES = {
  none: "Google Analytics cookies are already on, and we record how pages are used, with all text and form fields hidden. Accept, or close this, to keep both on and add our other analytics. Reject turns them off and deletes the Google cookies.",
  accepted:
    "Google Analytics cookies are on, and we record how pages are used, with all text and form fields hidden. Reject turns both off and deletes the Google cookies. Closing this changes nothing.",
  rejected:
    "Google Analytics cookies and page recordings are off, because you chose Reject. Accept turns them on, with our other analytics. Closing this changes nothing.",
};

export function CookieConsent() {
  const needsChoice = useSyncExternalStore(subscribeConsent, () => !readConsent(), () => false);
  const [override, setShown] = useState<keyof typeof MESSAGES | null>();
  const shown = override === undefined ? (needsChoice ? "none" : null) : override;

  useEffect(() => {
    const reopen = () => setShown(readConsent() ?? "none");
    window.addEventListener(OPEN_EVENT, reopen);
    const unsubscribe = subscribeConsent(() => setShown(null));
    return () => {
      unsubscribe();
      window.removeEventListener(OPEN_EVENT, reopen);
    };
  }, []);

  if (!shown) return null;

  function choose(choice: ConsentChoice) {
    writeConsent(choice);
    setShown(null);
  }

  function close() {
    acceptUnlessChosen();
    setShown(null);
  }

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Cookie preferences"
      className="fixed inset-x-0 bottom-0 z-[60] border-t border-border bg-obsidian/95 backdrop-blur-sm sm:inset-x-auto sm:bottom-4 sm:right-4 sm:max-w-md sm:border"
    >
      <button
        type="button"
        onClick={close}
        aria-label={shown === "none" ? "Close and accept cookies" : "Close and keep my choice"}
        className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center text-muted transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
      >
        <X size={18} aria-hidden />
      </button>
      <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5">
        <p className="pr-10 font-sub text-sm font-bold uppercase tracking-widest text-white">
          Cookies
        </p>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {MESSAGES[shown]} See our{" "}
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
