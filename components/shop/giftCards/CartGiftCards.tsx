"use client";

import { useState, type FormEvent, type InputHTMLAttributes } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { CartGiftCards as GiftCardState } from "@/hooks/useCartGiftCards";
import { formatDay } from "@/lib/giftCards/options";

function formatPrice(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

export function CodeForm({
  id,
  label,
  action,
  onSubmit,
  ...input
}: {
  id: string;
  label: string;
  action: string;
  onSubmit: (value: string) => Promise<string | null>;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "onSubmit">) {
  const [value, setValue] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending || !value.trim()) return;
    setPending(true);
    setError(null);
    const failure = await onSubmit(value);
    setPending(false);
    setError(failure);
    if (!failure) setValue("");
  }

  return (
    <form onSubmit={handleSubmit}>
      <label
        htmlFor={id}
        className="mb-2 block font-sub text-xs font-bold uppercase tracking-widest text-white"
      >
        {label}
      </label>
      <div className="flex gap-2">
        <input
          {...input}
          id={id}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`ph-no-capture w-full min-w-0 flex-1 border border-border bg-carbon px-3 py-3 text-base text-white outline-none transition-colors placeholder:text-muted/70 focus:border-ignition ${input.className ?? ""}`}
        />
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "..." : action}
        </Button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-2 font-body text-sm text-redline">
          {error}
        </p>
      )}
    </form>
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="-m-2 shrink-0 p-2 text-muted transition-colors hover:text-redline"
    >
      <X size={16} aria-hidden />
    </button>
  );
}

export function CartGiftCards({ giftCards, className = "" }: { giftCards: GiftCardState; className?: string }) {
  const { enabled, active, quote, error, send } = giftCards;
  const [open, setOpen] = useState(false);
  if (!enabled) return null;

  const codeInput = { autoComplete: "off", autoCapitalize: "characters", spellCheck: false } as const;
  const cardForm = (
    <CodeForm
      id="cart-gift-card"
      label={quote ? "Add another gift card" : "Gift card or store credit code"}
      action="Apply"
      placeholder="XXXX-XXXX-XXXX-XXXX"
      maxLength={40}
      className="font-mono uppercase"
      {...codeInput}
      onSubmit={(code) => send({ type: "add", code })}
    />
  );

  return (
    <section aria-label="Gift cards" className={`space-y-4 ${className}`}>
      {quote && (
        <ul className="space-y-3">
          {quote.cards.map((card) => (
            <li key={card.id} className="border border-border px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-body text-sm text-white">
                    {card.kind === "store_credit" ? "Store credit" : "Gift card"}{" "}
                    <span className="font-mono text-muted">•••• {card.last4}</span>
                  </p>
                  {card.problem ? (
                    <p className="mt-1 font-body text-sm text-redline">{card.problem}</p>
                  ) : (
                    <p className="mt-1 font-body text-xs text-muted">
                      {formatPrice(card.available)} available
                      {card.expiresAt ? `, use by ${formatDay(card.expiresAt.slice(0, 10))}` : ""}
                    </p>
                  )}
                </div>
                <RemoveButton
                  label={`Remove card ending ${card.last4}`}
                  onClick={() => void send({ type: "remove", cardId: card.id })}
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      {error && (
        <div role="alert" className="font-body text-sm text-redline">
          <p>{error}</p>
          <button type="button" onClick={() => void send()} className="mt-1 underline hover:text-white">
            Try again
          </button>
        </div>
      )}

      {active && !quote ? (
        !error && <p className="font-body text-sm text-muted">Checking your gift card...</p>
      ) : open ? (
        cardForm
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="font-body text-sm text-white underline underline-offset-4 transition-colors hover:text-ignition"
        >
          {quote ? "Add another gift card" : "Have a gift card or store credit?"}
        </button>
      )}

      {quote && (
        <div className="border-t border-border pt-4">
          {quote.discountCode ? (
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="break-words font-body text-sm text-white">
                  Discount code <span className="font-mono text-ignition">{quote.discountCode}</span>
                </p>
                {quote.discountNote && (
                  <p className="mt-1 font-body text-sm text-muted">{quote.discountNote}</p>
                )}
                {quote.email && (
                  <p className="mt-1 break-words font-body text-xs text-muted">
                    First order for {quote.email}. This email is used at checkout.
                  </p>
                )}
              </div>
              <RemoveButton
                label={`Remove discount code ${quote.discountCode}`}
                onClick={() => void send({ type: "remove-discount" })}
              />
            </div>
          ) : (
            <CodeForm
              id="cart-discount"
              label="Discount code"
              action="Apply"
              maxLength={100}
              className="font-mono uppercase"
              {...codeInput}
              onSubmit={(code) => send({ type: "discount", code })}
            />
          )}
          {quote.needsEmail && (
            <div className="mt-4">
              <CodeForm
                id="cart-discount-email"
                label="Your email"
                action="Use code"
                type="email"
                autoComplete="email"
                maxLength={320}
                onSubmit={(email) => send({ type: "email", email })}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function GiftCardTotals({ giftCards }: { giftCards: GiftCardState }) {
  const { quote, loading } = giftCards;
  if (!quote) return null;
  const rows: Array<[string, number]> = [
    ["Products", quote.subtotal],
    ...(quote.discount ? [[`Discount (${quote.discount.code})`, -quote.discount.amount] as [string, number]] : []),
    ["Shipping", quote.shipping],
    ["Gift card", -quote.giftCardAmount],
  ];
  return (
    <div aria-live="polite" aria-busy={loading} className={loading ? "opacity-60" : undefined}>
      <dl className="space-y-2">
        {rows.map(([label, amount]) => (
          <div key={label} className="flex justify-between gap-4 font-body text-sm">
            <dt className="min-w-0 break-words text-muted">{label}</dt>
            <dd className="shrink-0 text-white">
              {amount < 0 ? "−" : ""}
              {formatPrice(Math.abs(amount))}
            </dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 pt-3 font-heading text-xl text-white">
          <dt>LEFT TO PAY</dt>
          <dd>{formatPrice(quote.due)}</dd>
        </div>
      </dl>
    </div>
  );
}
