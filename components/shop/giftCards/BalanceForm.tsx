"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { formatDay } from "@/lib/giftCards/options";

type Result = { balance: number; expiresAt: string | null };

export function BalanceForm() {
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const response = await fetch("/api/gift-cards/balance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = (await response.json().catch(() => ({}))) as Partial<Result> & { error?: string };
      if (response.ok && typeof data.balance === "number") {
        setResult({ balance: data.balance, expiresAt: data.expiresAt ?? null });
      } else {
        setError(data.error ?? "We couldn't check that card. Please try again.");
      }
    } catch {
      setError("We couldn't check that card. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <form onSubmit={handleSubmit} className="mt-8 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <div className="min-w-0">
          <label
            htmlFor="gift-card-code"
            className="mb-2 block font-sub text-sm font-bold uppercase tracking-widest text-white"
          >
            Gift card code
          </label>
          <input
            id="gift-card-code"
            type="text"
            required
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={40}
            placeholder="XXXX-XXXX-XXXX-XXXX"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            aria-describedby="gift-card-result"
            className="ph-no-capture w-full border border-border bg-carbon px-4 py-4 font-mono text-base uppercase text-white outline-none transition-colors placeholder:text-muted/70 focus:border-ignition"
          />
        </div>
        <Button type="submit" size="lg" disabled={loading}>
          {loading ? "Checking..." : "Check balance"}
        </Button>
      </form>
      <div id="gift-card-result" aria-live="polite" className="mt-8">
        {error && <p className="text-sm text-redline">{error}</p>}
        {result && (
          <div className="border border-border bg-obsidian p-6">
            <p className="font-sub text-sm font-bold uppercase tracking-widest text-white/60">Available balance</p>
            <p className="mt-2 font-heading text-6xl text-white">${(result.balance / 100).toFixed(2)}</p>
            <p className="mt-3 text-sm text-white/60">
              {result.expiresAt ? `Use it by ${formatDay(result.expiresAt.slice(0, 10))}.` : "It never expires."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
