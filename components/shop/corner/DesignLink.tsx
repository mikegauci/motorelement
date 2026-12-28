"use client";

import { useState, useSyncExternalStore } from "react";
import { OWNER_LINK_PERCENT } from "@/lib/customersCorner/terms";

const subscribe = () => () => undefined;
const canUseShareSheet = () => typeof navigator.share === "function";
const buttonClass =
  "min-h-11 border border-border px-4 font-sub text-xs font-bold uppercase tracking-widest text-white hover:border-ignition";

export function DesignLink({ url, name }: { url: string; name: string }) {
  const [status, setStatus] = useState<string | null>(null);
  const canShare = useSyncExternalStore(subscribe, canUseShareSheet, () => false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("Link copied");
    } catch {
      setStatus("Couldn't copy. Select the link and copy it instead.");
    }
  }

  async function share() {
    const text = `Get my ${name} design from Motor Element with ${OWNER_LINK_PERCENT}% off.`;
    await navigator.share({ text, url }).catch(() => undefined);
  }

  return (
    <div className="mt-3">
      <p className="font-body text-sm text-muted">Your link. It gives people {OWNER_LINK_PERCENT}% off your designs.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          readOnly
          aria-label={`Link for ${name}`}
          value={url}
          onFocus={(event) => event.target.select()}
          className="min-h-11 w-full min-w-0 flex-1 basis-52 border border-border bg-carbon px-3 font-mono text-base text-white outline-none focus:border-ignition sm:text-sm"
        />
        <button type="button" onClick={copy} aria-label={`Copy the link for ${name}`} className={buttonClass}>
          Copy
        </button>
        {canShare && (
          <button type="button" onClick={share} aria-label={`Share the link for ${name}`} className={buttonClass}>
            Share
          </button>
        )}
      </div>
      <p role="status" className="mt-1 font-body text-sm text-white empty:hidden">
        {status}
      </p>
    </div>
  );
}
