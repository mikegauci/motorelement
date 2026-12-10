"use client";

import { Clock } from "lucide-react";
import { formatCountdown } from "@/lib/drops/phase";
import type { DropPhase, ProductDrop } from "@/types/drop";

export function dropBadgeText(
  drop: Pick<ProductDrop, "availableFrom" | "availableUntil">,
  phase: DropPhase,
  now: number,
  left: number | null
): string {
  if (phase === "upcoming") {
    return `Drops in ${formatCountdown(Date.parse(drop.availableFrom) - now)}`;
  }
  if (phase === "ended") return "Drop ended";
  if (phase === "sold_out") return "Sold out";
  const ends = `Ends in ${formatCountdown(Date.parse(drop.availableUntil) - now)}`;
  return left !== null ? `${ends} · ${left} left` : ends;
}

export default function DropBadge({
  drop,
  phase,
  now,
  left,
  size = "md",
}: {
  drop: Pick<ProductDrop, "availableFrom" | "availableUntil">;
  phase: DropPhase | null;
  now: number | null;
  left: number | null;
  size?: "sm" | "md";
}) {
  const live = phase === "live";
  const closed = phase === "ended" || phase === "sold_out";
  return (
    <span
      data-testid="drop-badge"
      className={`inline-flex items-center gap-2 font-sub font-bold uppercase tracking-widest ${
        size === "sm" ? "px-2 py-1 text-[10px]" : "px-3 py-1.5 text-xs"
      } ${
        closed
          ? "border border-border bg-carbon/90 text-muted"
          : live
            ? "bg-ignition text-white"
            : "border border-ignition bg-void/85 text-white backdrop-blur"
      }`}
    >
      <span>Limited</span>
      {phase && now !== null && (
        <>
          <span aria-hidden className="opacity-60">·</span>
          <Clock size={size === "sm" ? 11 : 13} aria-hidden className="shrink-0" />
          <span className="tabular-nums" suppressHydrationWarning>
            {dropBadgeText(drop, phase, now, left)}
          </span>
        </>
      )}
    </span>
  );
}
