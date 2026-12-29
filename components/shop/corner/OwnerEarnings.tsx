"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import type { OwnerEarnings as Earnings } from "@/lib/customersCorner/earnings";
import { OWNER_MINIMUM_PAYOUT, OWNER_PAYABLE_DAYS } from "@/lib/customersCorner/terms";
import { formatDay } from "@/lib/giftCards/options";
import { formatCents } from "@/lib/shop/upsells";

const FAILED = "Something went wrong. Please try again.";
const linkClass = "min-h-11 text-white underline underline-offset-4 hover:text-ignition disabled:opacity-50";

async function post(path: string, body?: unknown): Promise<{ result?: string }> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  }).catch(() => null);
  const data = await response?.json().catch(() => null);
  if (!response?.ok) throw new Error(data?.error ?? FAILED);
  return data;
}

function money(cents: number) {
  return cents < 0 ? `−${formatCents(-cents)}` : formatCents(cents);
}

function PayoutChoice({ earnings }: { earnings: Earnings }) {
  const router = useRouter();
  const [form, setForm] = useState(false);
  const [paypalEmail, setPaypalEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const { method, paypal, confirming } = earnings;

  async function choose(choice: { method: "credit" } | { method: "paypal"; paypalEmail: string }) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const { result } = await post("/api/customers-corner/payout", choice);
      setMessage(result === "confirm" ? "Check your email and confirm the PayPal address. Nothing changes until you do." : "Saved.");
      setForm(false);
      setPaypalEmail("");
      router.refresh();
    } catch (failure) {
      setError((failure as Error).message);
    }
    setBusy(false);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void choose({ method: "paypal", paypalEmail });
  }

  return (
    <div className="mt-6 border-t border-border pt-5">
      <h4 className="font-sub text-xs font-bold uppercase tracking-widest text-white">How you get paid</h4>
      <p className="mt-2 font-body text-sm text-muted">
        {method === "paypal" && (
          <>
            PayPal, to <span className="break-all text-white">{paypal}</span>. We pay at the start of each month once{" "}
            {OWNER_MINIMUM_PAYOUT} is ready.
          </>
        )}
        {method === "credit" && "Store credit. We add it when a sale is ready. There is no minimum, and it doesn't expire."}
        {method === null &&
          `Choose one so we can pay you. PayPal starts at ${OWNER_MINIMUM_PAYOUT}. Store credit is the same amount, with no minimum. Your earnings wait until you choose.`}
      </p>
      {confirming && (
        <p className="mt-2 font-body text-sm text-white">
          Waiting for you to confirm <span className="break-all">{confirming}</span>. We emailed you a link.
        </p>
      )}
      {form ? (
        <form onSubmit={submit} className="mt-3">
          <label htmlFor="corner-paypal" className="block font-body text-sm text-white">
            Your PayPal email
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              id="corner-paypal"
              type="email"
              required
              autoComplete="email"
              maxLength={254}
              value={paypalEmail}
              onChange={(event) => setPaypalEmail(event.target.value)}
              className="ph-no-capture min-h-11 min-w-0 flex-1 basis-52 border border-border bg-carbon px-3 text-base text-white outline-none focus:border-ignition"
            />
            <Button type="submit" disabled={busy}>
              {busy ? "Sending…" : "Send confirmation"}
            </Button>
          </div>
          <button type="button" onClick={() => setForm(false)} disabled={busy} className={`${linkClass} font-body text-sm`}>
            Cancel
          </button>
        </form>
      ) : (
        <div className="mt-2 flex flex-wrap gap-x-6 font-body text-sm">
          <button type="button" onClick={() => setForm(true)} disabled={busy} className={linkClass}>
            {method === "paypal" ? "Change PayPal email" : "Use PayPal"}
          </button>
          {method !== "credit" && (
            <button type="button" onClick={() => choose({ method: "credit" })} disabled={busy} className={linkClass}>
              {busy ? "Saving…" : "Use store credit"}
            </button>
          )}
        </div>
      )}
      <p role="status" className="mt-1 font-body text-sm text-white empty:hidden">
        {message}
      </p>
      {error && (
        <p role="alert" className="mt-1 font-body text-sm text-redline">
          {error}
        </p>
      )}
    </div>
  );
}

function Credit({ credit }: { credit: NonNullable<Earnings["credit"]> }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function use() {
    setBusy(true);
    setError(null);
    try {
      await post("/api/customers-corner/credit");
      router.push("/cart");
      router.refresh();
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5 font-body text-sm">
      <p className="text-white">
        {formatCents(credit.available)} store credit to spend
        <span className="block text-muted">Code ending {credit.last4}</span>
      </p>
      {credit.available > 0 && credit.usable && (
        <Button size="sm" variant="outline" onClick={use} disabled={busy}>
          {busy ? "Adding…" : "Use in cart"}
        </Button>
      )}
      {credit.available > 0 && !credit.usable && (
        <p className="w-full text-muted">Store credit can&apos;t be used right now. Your balance is safe.</p>
      )}
      {error && (
        <p role="alert" className="w-full text-redline">
          {error}
        </p>
      )}
    </div>
  );
}

export function OwnerEarnings({ earnings }: { earnings: Earnings }) {
  const totals: [string, number][] = [
    ["Pending", earnings.pending],
    ["Ready", earnings.ready],
    ...(earnings.sending > 0 ? [["Being sent", earnings.sending] as [string, number]] : []),
    ["Paid", earnings.paid + earnings.credited],
  ];
  return (
    <div className="mt-6 border border-border bg-carbon p-4 sm:p-5">
      <h3 className="font-heading text-xl uppercase text-white">Your earnings</h3>
      <dl className="mt-3 flex flex-wrap gap-x-10 gap-y-4 font-body">
        {totals.map(([label, amount]) => (
          <div key={label}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-1 text-2xl text-white">{money(amount)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 font-body text-sm text-muted">
        A sale is ready {OWNER_PAYABLE_DAYS} days after it&apos;s delivered. Refunds and your own orders don&apos;t count.
        {earnings.ready < 0 && " A sale was refunded after we paid you, so it comes off what you earn next."}
      </p>
      <PayoutChoice earnings={earnings} />
      {earnings.credit && <Credit credit={earnings.credit} />}
      {earnings.payouts.length > 0 && (
        <div className="mt-6 border-t border-border pt-5">
          <h4 className="font-sub text-xs font-bold uppercase tracking-widest text-white">Payments</h4>
          <ul className="mt-2 divide-y divide-border font-body text-sm">
            {earnings.payouts.map((payout) => (
              <li key={payout.key} className="flex justify-between gap-4 py-2.5">
                <span className="text-muted">
                  {formatDay(payout.paidAt.slice(0, 10))},{" "}
                  {payout.method === "paypal" ? "PayPal" : payout.amount < 0 ? "store credit taken back after a refund" : "store credit"}
                </span>
                <span className="text-white">{money(payout.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
