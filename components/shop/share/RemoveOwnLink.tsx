"use client";

import { useState } from "react";
import { removeOwnLink, type OwnLink } from "@/lib/sharedDesigns/ownLinks";

const textButton = "underline underline-offset-4 hover:text-white disabled:opacity-50";

export function RemoveOwnLink({ link, onRemoved }: { link: Pick<OwnLink, "token" | "key">; onRemoved: () => void }) {
  const [step, setStep] = useState<"idle" | "asking" | "removing">("idle");
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setStep("removing");
    setError(null);
    try {
      await removeOwnLink(link);
      onRemoved();
    } catch (failure) {
      setError((failure as Error).message);
      setStep("asking");
    }
  }

  if (step === "idle") {
    return (
      <button type="button" onClick={() => setStep("asking")} className={textButton}>
        Remove link
      </button>
    );
  }
  return (
    <span role="group" aria-label="Remove link">
      <span className="text-white">Remove this link and its picture?</span>{" "}
      <button type="button" onClick={remove} disabled={step === "removing"} className={`${textButton} text-white`}>
        {step === "removing" ? "Removing…" : "Yes, remove"}
      </button>{" "}
      <button
        type="button"
        onClick={() => setStep("idle")}
        disabled={step === "removing"}
        className={`${textButton} ml-2`}
      >
        Keep it
      </button>
      {error && (
        <span role="alert" className="mt-2 block text-ignition">
          {error}
        </span>
      )}
    </span>
  );
}
