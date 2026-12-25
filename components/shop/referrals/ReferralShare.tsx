"use client";

import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/Button";
import { REFERRAL_CREDIT, REFERRAL_PERCENT_OFF, REFERRAL_TERMS } from "@/lib/referrals/terms";

const MESSAGE = `Get ${REFERRAL_PERCENT_OFF}% off your first order at Motor Element.`;

const subscribe = () => () => undefined;
const canUseShareSheet = () => typeof navigator.share === "function";

export function ReferralShare({ url }: { url: string }) {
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
    await navigator.share({ text: MESSAGE, url }).catch(() => undefined);
  }

  return (
    <div>
      <h2 className="font-heading text-2xl text-white">
        GIVE {REFERRAL_PERCENT_OFF}%, GET {REFERRAL_CREDIT}
      </h2>
      <p className="mt-3 font-body text-sm text-muted">
        Share your link. Friends get {REFERRAL_PERCENT_OFF}% off their first order, and you get {REFERRAL_CREDIT} store
        credit.
      </p>
      <label htmlFor="referral-link" className="sr-only">
        Your referral link
      </label>
      <input
        id="referral-link"
        readOnly
        value={url}
        onFocus={(event) => event.target.select()}
        className="mt-5 w-full min-w-0 border border-border bg-carbon px-4 py-3 font-mono text-base text-white outline-none focus:border-ignition sm:text-sm"
      />
      <div className="mt-3 flex flex-wrap gap-3">
        <Button onClick={copy}>Copy link</Button>
        {canShare && (
          <Button variant="outline" onClick={share}>
            Share
          </Button>
        )}
      </div>
      <p role="status" className="mt-3 min-h-5 text-sm text-white">
        {status}
      </p>
      <p className="mt-2 text-xs leading-relaxed text-muted">{REFERRAL_TERMS}</p>
    </div>
  );
}
