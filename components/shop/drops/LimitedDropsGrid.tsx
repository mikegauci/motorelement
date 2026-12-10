"use client";

import { useMemo } from "react";
import { useDropStock, useNow } from "@/hooks/useDropStatus";
import { dropPhase } from "@/lib/drops/phase";
import { SectionWrapper } from "@/components/shop/SectionWrapper";
import { SectionHeading } from "@/components/shop/SectionHeading";
import LimitedDropCard from "./LimitedDropCard";
import type { StorefrontDrop } from "@/types/drop";

export default function LimitedDropsGrid({
  drops,
  variant = "list",
}: {
  drops: StorefrontDrop[];
  variant?: "home" | "list";
}) {
  const now = useNow();
  const cappedIds = useMemo(
    () => drops.filter(({ drop }) => drop.stockCap !== null).map(({ drop }) => drop.productId),
    [drops]
  );
  const stock = useDropStock(cappedIds);

  const anyOpen = now === null || drops.some(({ drop }) => dropPhase(drop, now) !== "ended");
  if (drops.length === 0 || !anyOpen) return null;

  const grid = (
    <div className="flex flex-wrap justify-center gap-6">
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

  if (variant === "list") {
    return (
      <section className="mt-12" aria-label="Limited drops">
        <h2 className="mb-6 font-heading text-3xl uppercase text-white">Limited drops</h2>
        {grid}
      </section>
    );
  }

  return (
    <SectionWrapper bg="obsidian" id="limited">
      <div className="mx-auto max-w-7xl px-6">
        <SectionHeading
          eyebrow="Limited"
          title="LIMITED DROPS"
          subtitle="Your car on a one-off scene, for a short time only. When it's gone, it's gone."
        />
        {grid}
      </div>
    </SectionWrapper>
  );
}
