"use client";

import { useHydrated } from "@/hooks/useHydrated";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { useSavedCode } from "@/hooks/useSavedCode";

const DISMISS_KEY = "me_saved_code_dismissed";
const EXCLUDED_PREFIXES = ["/admin", "/order-confirmation"];

function isExcluded(pathname: string) {
  return EXCLUDED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function SavedCodeBanner() {
  const pathname = usePathname();
  const saved = useSavedCode();
  const hydrated = useHydrated();
  const [dismissed, setDismissed] = useState<string | null>(() => {
    try { return typeof window === "undefined" ? null : sessionStorage.getItem(DISMISS_KEY); }
    catch { return null; }
  });

  if (!hydrated || !saved || dismissed === saved.code || isExcluded(pathname)) {
    return null;
  }

  const dismiss = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, saved.code);
    } catch {}
    setDismissed(saved.code);
  };

  return (
    <div className="relative border-b border-border bg-obsidian text-white" role="status">
      <p className="mx-auto max-w-7xl px-10 py-2 text-center font-sub text-xs font-bold uppercase tracking-widest sm:text-sm">
        <span className="font-mono text-ignition">{saved.code}</span> saved: {saved.percentOff}% off
        applies at checkout
      </p>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss saved code"
        className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center opacity-70 transition-opacity hover:opacity-100"
      >
        <X size={16} aria-hidden />
      </button>
    </div>
  );
}
