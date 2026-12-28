"use client";

import { useCallback, useEffect, useState } from "react";
import { useCart } from "@/hooks/useCart";
import { discountedPrice } from "@/lib/offers/settings";

interface CartOwnerLink {
  name: string;
  percent: number;
  slugs: string[];
}

export function useOwnerLink() {
  const { items, unitPrice } = useCart();
  const [link, setLink] = useState<CartOwnerLink | null>(null);
  const slugs = [...new Set(items.flatMap((item) => item.listing?.slug ?? []))].sort().join(",");

  useEffect(() => {
    if (!slugs) return;
    let live = true;
    const query = new URLSearchParams(slugs.split(",").map((slug) => ["slug", slug]));
    fetch(`/api/customers-corner/link?${query}`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : { link: null }))
      .then((result: { link: CartOwnerLink | null }) => {
        if (live) setLink(result.link);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [slugs]);

  const remove = useCallback(async () => {
    const response = await fetch("/api/customers-corner/link", { method: "DELETE" }).catch(() => null);
    if (!response?.ok) return false;
    setLink(null);
    return true;
  }, []);

  const savings = items.reduce((sum, item) => {
    if (!link || !item.listing || !link.slugs.includes(item.listing.slug)) return sum;
    const price = unitPrice(item);
    return sum + (price - discountedPrice(price, link.percent)) * item.quantity;
  }, 0);

  return { link: savings > 0 ? link : null, savings, remove };
}
