"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { CustomerOrderDetails } from "@/components/shop/orders/CustomerOrderDetails";
import type { CustomerOrderView } from "@/lib/orders/customerOrderView";

const inputClass =
  "w-full bg-carbon border border-border rounded-none p-3 text-white font-body text-sm placeholder:text-muted focus:outline-none focus:border-ignition";
const labelClass =
  "block font-sub font-bold uppercase tracking-widest text-label text-muted mb-2";

export function TrackOrderForm() {
  const [email, setEmail] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<CustomerOrderView | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setOrder(null);
    try {
      const res = await fetch("/api/orders/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, orderNumber }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        order?: CustomerOrderView;
        error?: string;
      };
      if (!res.ok || !data.order) {
        setError(data.error || "We couldn't look up that order. Please try again.");
      } else {
        setOrder(data.order);
      }
    } catch {
      setError("We couldn't look up that order. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <form onSubmit={handleSubmit} className="mt-8 grid gap-4 sm:grid-cols-[1fr_200px_auto] sm:items-end">
        <div>
          <label htmlFor="lookup-email" className={labelClass}>
            Email
          </label>
          <input
            id="lookup-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="lookup-number" className={labelClass}>
            Order number
          </label>
          <input
            id="lookup-number"
            type="text"
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value)}
            placeholder="e.g. 4F2A9C1B"
            required
            maxLength={40}
            autoCapitalize="characters"
            spellCheck={false}
            className={`${inputClass} font-mono uppercase`}
          />
        </div>
        <Button type="submit" variant="primary" size="lg" disabled={loading}>
          {loading ? "SEARCHING..." : "FIND ORDER"}
        </Button>
      </form>

      {error && (
        <p role="alert" className="mt-4 font-body text-sm text-redline">
          {error}
        </p>
      )}

      {order && (
        <div className="mt-10 border border-border bg-obsidian p-6 sm:p-8" aria-live="polite">
          <CustomerOrderDetails order={order} />
        </div>
      )}
    </div>
  );
}
