"use client";

import { useHydrated } from "@/hooks/useHydrated";
import { useEffect, useMemo, useState } from "react";
import { dropPhase } from "@/lib/drops/phase";
import type { DropPhase, DropStock, ProductDrop } from "@/types/drop";

const STOCK_REFRESH_MS = 30_000;

export function useNow(enabled = true): number | null {
  const hydrated = useHydrated();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [enabled]);
  return enabled && hydrated ? now : null;
}

export function useDropStock(productIds: string[]): Map<string, DropStock> {
  const key = productIds.slice().sort().join(",");
  const [stock, setStock] = useState<Map<string, DropStock>>(() => new Map());

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch(`/api/drops/stock?ids=${key}`, { cache: "no-store" });
        if (!res.ok) return;
        const body = (await res.json()) as { stock: DropStock[] };
        if (!cancelled) setStock(new Map(body.stock.map((row) => [row.productId, row])));
      } catch {
        return;
      }
    }
    void load();
    const id = window.setInterval(load, STOCK_REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [key]);

  return stock;
}

interface DropStatus {
  phase: DropPhase | null;
  now: number | null;
  left: number | null;
}

export function useDropStatus(drop: ProductDrop | null | undefined): DropStatus {
  const now = useNow(!!drop);
  const ids = useMemo(() => (drop?.stockCap != null ? [drop.productId] : []), [drop]);
  const stock = useDropStock(ids);
  const left = drop ? stock.get(drop.productId)?.left ?? null : null;
  if (!drop || now === null) return { phase: null, now, left };
  return { phase: dropPhase(drop, now, left), now, left };
}
