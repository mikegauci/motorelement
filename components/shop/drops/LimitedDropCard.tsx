"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { dropPhase } from "@/lib/drops/phase";
import DropBadge from "./DropBadge";
import type { DropStock, ProductDrop } from "@/types/drop";
import type { Product } from "@/types/product";

function formatPrice(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

export default function LimitedDropCard({
  drop,
  product,
  now,
  stock,
}: {
  drop: ProductDrop;
  product: Product;
  now: number | null;
  stock: DropStock | undefined;
}) {
  const left = stock?.left ?? null;
  const phase = now === null ? null : dropPhase(drop, now, left);
  if (phase === "ended") return null;
  const image = drop.backgroundUrl || product.thumbnailUrl;

  return (
    <Link
      href={`/product/${product.slug}`}
      data-testid="limited-drop-card"
      className="group flex w-full flex-col border border-border bg-obsidian transition-colors hover:border-ignition/60 sm:w-[calc(50%-12px)] lg:w-[calc(33.333%-16px)]"
    >
      <div className="relative aspect-square overflow-hidden bg-void">
        {image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={image}
            alt={drop.backgroundLabel || product.name}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            loading="lazy"
          />
        )}
        <div className="absolute left-3 top-3">
          <DropBadge drop={drop} phase={phase} now={now} left={left} size="sm" />
        </div>
      </div>
      <div className="flex items-end justify-between gap-3 p-5">
        <div className="min-w-0">
          <h3 className="truncate font-heading text-2xl uppercase text-white">{product.name}</h3>
          <p className="mt-1 font-body text-sm text-muted">
            From {formatPrice(product.basePrice)}
            {drop.backgroundLabel ? ` · ${drop.backgroundLabel}` : ""}
          </p>
        </div>
        <ArrowRight
          size={20}
          aria-hidden
          className="shrink-0 text-ignition transition-transform group-hover:translate-x-1"
        />
      </div>
    </Link>
  );
}
