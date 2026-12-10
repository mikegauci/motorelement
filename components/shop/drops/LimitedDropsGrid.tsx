"use client";

import { useMemo } from "react";
import { useDropStock, useNow } from "@/hooks/useDropStatus";
import LimitedDropCard from "./LimitedDropCard";
import type { StorefrontDrop } from "@/types/drop";

export default function LimitedDropsGrid({ drops }: { drops: StorefrontDrop[] }) {
  const now = useNow();
  const cappedIds = useMemo(
    () => drops.filter(({ drop }) => drop.stockCap !== null).map(({ drop }) => drop.productId),
    [drops]
  );
  const stock = useDropStock(cappedIds);

  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {drops.map(({ drop, product }) => (
        <LimitedDropCard
          key={product.id}
          drop={drop}
          product={product}
          now={now}
          stock={stock.get(product.id)}
        />
      ))}
    </div>
  );
}
