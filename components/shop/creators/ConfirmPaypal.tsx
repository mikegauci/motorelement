"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";

const FAILED = "That didn't work. Please try again.";

export function ConfirmPaypal({ endpoint, token, paypalEmail }: { endpoint: string; token: string; paypalEmail: string }) {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setState("busy");
    setError(null);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (response.ok) return setState("done");
      const body: { error?: string } = await response.json().catch(() => ({}));
      setError(body.error ?? FAILED);
    } catch {
      setError(FAILED);
    }
    setState("idle");
  }

  if (state === "done") {
    return (
      <p role="status" className="mt-6 text-white/80">
        Done. We&apos;ll send your next payout to <span className="break-all text-white">{paypalEmail}</span>.
      </p>
    );
  }

  return (
    <>
      <p className="mt-6 text-white/80">
        We&apos;ll send your earnings to <span className="break-all text-white">{paypalEmail}</span> from now on. If you
        didn&apos;t ask for this, close this page.
      </p>
      <Button size="lg" className="mt-8" onClick={confirm} disabled={state === "busy"}>
        {state === "busy" ? "Confirming" : "Confirm"}
      </Button>
      {error && (
        <p role="alert" className="mt-4 text-sm text-redline">
          {error}
        </p>
      )}
    </>
  );
}
