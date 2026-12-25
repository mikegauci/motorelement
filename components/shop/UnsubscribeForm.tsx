"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";

type Status = "idle" | "working" | "done" | "error";

export default function UnsubscribeForm({
  maskedEmail,
  query,
}: {
  maskedEmail: string;
  query: string;
}) {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);

  async function unsubscribe() {
    setStatus("working");
    setError(null);
    try {
      const res = await fetch(`/api/unsubscribe?${query}`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "We couldn't unsubscribe you. Please try again.");
      setStatus("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't unsubscribe you. Please try again.");
      setStatus("error");
    }
  }

  if (status === "done") {
    return (
      <div role="status">
        <p className="mt-8 text-white">You&apos;re unsubscribed.</p>
        <p className="mt-4 text-muted">
          {maskedEmail} won&apos;t get marketing emails from us any more, including saved-design and
          checkout reminders. You&apos;ll still get emails about orders you place. Gift reminders you set up have
          their own stop link in each email.
        </p>
        <Link href="/" className="mt-8 inline-block">
          <Button variant="outline">Back to the shop</Button>
        </Link>
      </div>
    );
  }

  return (
    <div>
      <p className="mt-8 text-muted">
        Stop all marketing emails to <span className="text-white">{maskedEmail}</span>: saved-design
        reminders, checkout reminders, offers and news. Order and shipping emails will still arrive.
      </p>
      <Button
        className="mt-8"
        onClick={unsubscribe}
        disabled={status === "working"}
      >
        {status === "working" ? "Unsubscribing…" : "Unsubscribe"}
      </Button>
      {error && (
        <p role="alert" className="mt-4 text-sm text-ignition">
          {error}
        </p>
      )}
    </div>
  );
}
