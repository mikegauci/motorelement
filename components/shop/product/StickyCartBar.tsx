"use client";

import { useEffect, useState } from "react";
import { ArrowRight, ShoppingBag } from "lucide-react";

export default function StickyCartBar({
  targetRef,
  price,
  stepLabel,
  actionLabel,
  ready,
  busy,
  onAction,
}: {
  targetRef: React.RefObject<HTMLElement | null>;
  price: string;
  stepLabel: string;
  actionLabel: string;
  ready: boolean;
  busy: boolean;
  onAction: () => void;
}) {
  const [ctaVisible, setCtaVisible] = useState(false);

  useEffect(() => {
    const el = targetRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setCtaVisible(entry.isIntersecting),
      { threshold: 0.2 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [targetRef]);

  return (
    <div
      aria-hidden={ctaVisible}
      className={`fixed inset-x-0 bottom-0 z-[58] border-t border-border bg-obsidian/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur transition-transform duration-300 lg:hidden ${
        ctaVisible ? "pointer-events-none translate-y-full" : "translate-y-0"
      }`}
    >
      <div className="mx-auto flex max-w-xl items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-heading text-xl leading-none text-white">{price}</p>
          <p className="mt-1 truncate font-sub text-[10px] font-bold uppercase tracking-widest text-muted">
            {stepLabel}
          </p>
        </div>
        <button
          type="button"
          onClick={onAction}
          disabled={busy}
          tabIndex={ctaVisible ? -1 : 0}
          className={`flex h-12 shrink-0 items-center gap-2 px-5 font-sub text-xs font-bold uppercase tracking-widest text-white transition-colors disabled:cursor-wait ${
            ready ? "bg-ignition hover:bg-ignition/90" : "border border-ignition bg-ignition/15"
          }`}
        >
          {ready ? <ShoppingBag size={16} /> : <ArrowRight size={16} />}
          {actionLabel}
        </button>
      </div>
    </div>
  );
}
