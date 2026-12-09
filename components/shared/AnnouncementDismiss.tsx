"use client";

import { X } from "lucide-react";

export function AnnouncementDismiss({
  barId,
  storageKey,
  version,
}: {
  barId: string;
  storageKey: string;
  version: string;
}) {
  const dismiss = () => {
    try {
      localStorage.setItem(storageKey, version);
    } catch {}
    const bar = document.getElementById(barId);
    if (bar) bar.hidden = true;
  };

  return (
    <button
      type="button"
      onClick={dismiss}
      aria-label="Dismiss announcement"
      className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center opacity-70 transition-opacity hover:opacity-100"
    >
      <X size={16} aria-hidden />
    </button>
  );
}
