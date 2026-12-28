"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ListingProblems } from "@/lib/customersCorner/details";
import { listingFeeCents } from "@/lib/customersCorner/fees";
import type { ListingType } from "@/lib/customersCorner/path";
import { formatCents } from "@/lib/shop/upsells";
import { EMPTY_LISTING, ListingFields, type ListingDraft } from "./ListingFields";

const buttonClass =
  "inline-flex min-h-11 items-center justify-center px-5 font-sub text-xs font-bold uppercase tracking-widest text-white disabled:cursor-wait disabled:opacity-60";

async function send(method: "POST" | "DELETE", body: unknown): Promise<{ url?: string }> {
  const response = await fetch("/api/customers-corner/listing", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);
  const data = await response?.json().catch(() => null);
  if (!response?.ok) throw new Error(data?.error ?? "Something went wrong. Please try again.");
  return data;
}

export function ListOwnDesign({
  itemId,
  name,
  openTypes,
  paid,
  suggested,
  teePrice,
}: {
  itemId: string;
  name: string;
  openTypes: ListingType[];
  paid: number;
  suggested: { brand: string; first_name: string } | null;
  teePrice: number | null;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ListingDraft>({ ...EMPTY_LISTING, ...suggested });
  const [problems, setProblems] = useState<ListingProblems | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const adding = suggested === null;

  async function pay() {
    setBusy(true);
    setError(null);
    try {
      const { listingProblems } = await import("@/lib/customersCorner/details");
      const found = listingProblems(adding ? { ...draft, brand: "other", model: "-", first_name: "-" } : draft);
      setProblems(found);
      if (found) return setBusy(false);
      const { product_types: types, agreed, ...details } = draft;
      const { url } = await send("POST", { itemId, types, agreed, details: adding ? null : details });
      if (!url) throw new Error("We couldn't start the payment. Please try again.");
      window.location.assign(url);
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`${adding ? "Sell on more products" : "List my design"}: ${name}`}
        className={`${buttonClass} mt-3 border border-border hover:border-ignition`}
      >
        {adding ? "Sell on more products" : "List my design"}
      </button>
    );
  }

  const cents = listingFeeCents(draft.product_types, paid);
  return (
    <div className="mt-4 border border-border bg-carbon p-4 sm:p-5">
      <ListingFields
        draft={draft}
        onChange={(next) => {
          setDraft(next);
          setProblems(null);
        }}
        problems={problems}
        openTypes={openTypes}
        paid={paid}
        withDetails={!adding}
        teePrice={teePrice}
      />
      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={pay}
          disabled={busy || draft.product_types.length === 0}
          className={`${buttonClass} bg-ignition hover:bg-ignition/90 disabled:cursor-not-allowed`}
        >
          {busy ? "Opening payment…" : draft.product_types.length === 0 ? "Choose a product" : `Pay ${formatCents(cents)}`}
        </button>
        <button type="button" onClick={() => setOpen(false)} disabled={busy} className={`${buttonClass} border border-border`}>
          Cancel
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-3 font-body text-sm text-redline">
          {error}
        </p>
      )}
    </div>
  );
}

export function TakeDownOwnDesign({ listingId, name }: { listingId: string; name: string }) {
  const router = useRouter();
  const [step, setStep] = useState<"idle" | "asking" | "busy">("idle");
  const [error, setError] = useState<string | null>(null);
  const linkClass = "min-h-11 underline underline-offset-4 hover:text-white disabled:opacity-50";

  async function takeDown() {
    setStep("busy");
    setError(null);
    try {
      await send("DELETE", { listingId });
      router.refresh();
    } catch (failure) {
      setError((failure as Error).message);
      setStep("asking");
    }
  }

  if (step === "idle") {
    return (
      <button type="button" onClick={() => setStep("asking")} aria-label={`Take down: ${name}`} className={linkClass}>
        Take down
      </button>
    );
  }
  return (
    <div role="group" aria-label={`Take down ${name}`} className="w-full py-2">
      <p className="text-white">Take this design down?</p>
      <p className="mt-1">
        Nobody can buy it after that. Orders people have already paid for will still be made. The listing fee isn&apos;t refunded, and
        you&apos;ll need to contact us to list it again.
      </p>
      <div className="mt-1 flex gap-5">
        <button type="button" onClick={takeDown} disabled={step === "busy"} className={`${linkClass} text-white`}>
          {step === "busy" ? "Taking down…" : "Yes, take it down"}
        </button>
        <button type="button" onClick={() => setStep("idle")} disabled={step === "busy"} className={linkClass}>
          Keep it
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-1 text-redline">
          {error}
        </p>
      )}
    </div>
  );
}
