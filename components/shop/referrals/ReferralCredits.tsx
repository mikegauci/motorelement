"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { formatDay } from "@/lib/giftCards/options";
import type { ReferralCredit } from "@/lib/referrals/links";

export function ReferralCredits({ credits, canSpend }: { credits: ReferralCredit[]; canSpend: boolean }) {
  const router = useRouter();
  const [adding, setAdding] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function addToCart(creditId: string) {
    setAdding(creditId);
    setError(null);
    try {
      const response = await fetch("/api/referrals/credit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creditId }),
      });
      if (response.ok) {
        router.push("/cart");
        router.refresh();
        return;
      }
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      setError(result.error ?? "We couldn't add your credit. Please try again.");
    } catch {
      setError("We couldn't add your credit. Check your connection and try again.");
    }
    setAdding(null);
  }

  return (
    <div className="mt-4">
      <h3 className="font-sub text-xs font-bold uppercase tracking-widest text-muted">Your store credit</h3>
      <ul className="mt-2 divide-y divide-border">
        {credits.map((credit) => (
          <li key={credit.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="font-mono text-sm text-white">${(credit.available / 100).toFixed(2)}</p>
              <p className="mt-1 text-xs text-muted">
                Code ending {credit.last4} · Use by {formatDay(credit.expiresAt.slice(0, 10))}
              </p>
            </div>
            {canSpend && (
              <Button size="sm" variant="outline" disabled={adding !== null} onClick={() => addToCart(credit.id)}>
                {adding === credit.id ? "Adding…" : "Use in cart"}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {!canSpend && <p className="text-xs text-muted">Store credit can&apos;t be used right now. Your balance is safe.</p>}
      <p role="alert" className="text-sm text-redline">
        {error}
      </p>
    </div>
  );
}
