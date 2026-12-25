"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { REFERRAL_CODE_DAYS, REFERRAL_PERCENT_OFF } from "@/lib/referrals/terms";

export function ClaimForm({ code }: { code: string }) {
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (status === "sending") return;
    setStatus("sending");
    setError(null);
    try {
      const response = await fetch("/api/referrals/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, email, website }),
      });
      if (response.ok) {
        try {
          localStorage.setItem("me_first_order", "subscribed");
        } catch {}
        setStatus("sent");
        return;
      }
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      setError(result.error ?? "Something went wrong. Please try again.");
    } catch {
      setError("Something went wrong. Check your connection and try again.");
    }
    setStatus("idle");
  }

  if (status === "sent") {
    return (
      <div role="status" className="mt-8 border border-border bg-obsidian p-6">
        <h2 className="font-heading text-3xl text-white">Check your inbox</h2>
        <p className="mt-3 text-sm leading-relaxed text-white/80">
          If you haven&apos;t ordered before, your code is on its way to {email}. Open the email and use the button to
          start shopping. Can&apos;t see it? Check your spam folder.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="mt-8">
      <label
        htmlFor="referral-email"
        className="mb-2 block font-sub text-sm font-bold uppercase tracking-widest text-white"
      >
        Your email
      </label>
      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
        <input
          id="referral-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          maxLength={254}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "referral-error" : undefined}
          className="w-full min-w-0 border border-border bg-carbon px-4 py-4 text-base text-white outline-none placeholder:text-muted focus:border-ignition"
        />
        <Button type="submit" size="lg" disabled={status === "sending"}>
          {status === "sending" ? "Sending…" : "Email my code"}
        </Button>
      </div>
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
        <p id="referral-error" role="alert" className="mt-3 text-sm text-redline">
          {error}
        </p>
      )}
      <p className="mt-4 text-xs leading-relaxed text-muted">
        First orders only. One single-use code per person, valid {REFERRAL_CODE_DAYS} days, and it replaces any other{" "}
        first-order offer. We use your email to send the {REFERRAL_PERCENT_OFF}% code and check it&apos;s your first
        order, not for marketing. See our{" "}
        <Link href="/privacy" className="underline underline-offset-2 hover:text-white">
          privacy policy
        </Link>
        .
      </p>
    </form>
  );
}
