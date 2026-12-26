"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useCart } from "@/hooks/useCart";
import { toCheckoutItem } from "@/lib/checkout/cartItem";
import type { GiftCardQuote } from "@/lib/giftCards/cart";
import type { ShippingCountry, ShippingMethod } from "@/lib/shop/shipping";

type GiftCardChange =
  | { type: "add"; code: string }
  | { type: "remove"; cardId: string }
  | { type: "discount"; code: string }
  | { type: "email"; email: string }
  | { type: "remove-discount" };

const OFFLINE = "Network error. Please try again.";

export function useCartGiftCards(shippingMethod: ShippingMethod, shippingCountry?: ShippingCountry) {
  const { items, hydrated } = useCart();
  const [enabled, setEnabled] = useState(false);
  const [active, setActive] = useState(false);
  const [quote, setQuote] = useState<GiftCardQuote | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const send = useCallback(
    async (change?: GiftCardChange): Promise<string | null> => {
      latest.current += 1;
      const request = latest.current;
      setLoading(true);
      const previous = queue.current;
      let finish = () => {};
      queue.current = new Promise<void>((resolve) => {
        finish = resolve;
      });
      await previous;
      let failure: string | null = null;
      try {
        const response = await fetch("/api/cart/gift-cards", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: items.map(toCheckoutItem), shippingMethod, shippingCountry, change }),
        });
        const data = (await response.json().catch(() => ({}))) as { quote?: GiftCardQuote | null; error?: string };
        if (!response.ok) failure = data.error ?? "We couldn't check your gift card. Please try again.";
        else if (request === latest.current) {
          setQuote(data.quote ?? null);
          setActive(Boolean(data.quote));
          setError(null);
        }
      } catch {
        failure = OFFLINE;
      } finally {
        finish();
      }
      if (request === latest.current) {
        setLoading(false);
        if (!change) setError(failure);
      }
      return failure;
    },
    [items, shippingMethod, shippingCountry]
  );

  useEffect(() => {
    let live = true;
    fetch("/api/cart/gift-cards", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { enabled?: boolean; active?: boolean } | null) => {
        if (!live || !data) return;
        setEnabled(data.enabled === true);
        setActive(data.active === true);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!active || !hydrated || items.length === 0) return;
    const timer = setTimeout(() => void send(), 150);
    return () => clearTimeout(timer);
  }, [active, hydrated, items.length, send]);

  return { enabled, active, quote: active ? quote : null, loading, error, send };
}

export type CartGiftCards = ReturnType<typeof useCartGiftCards>;
