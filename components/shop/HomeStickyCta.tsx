"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import {
  FINAL_CTA_ID,
  HERO_CTA_ID,
  PRIMARY_BUILD_HREF,
  PRIMARY_BUILD_LABEL,
} from "@/components/shop/homeCta";

function formatFromPrice(cents: number) {
  const dollars = cents / 100;
  return `$${Number.isInteger(dollars) ? dollars : dollars.toFixed(2)}`;
}

export function HomeStickyCta({ fromPrice }: { fromPrice: number | null }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const hero = document.getElementById(HERO_CTA_ID);
    const finalCta = document.getElementById(FINAL_CTA_ID);
    if (!hero) return;

    const update = () => {
      const heroPassed = hero.getBoundingClientRect().bottom < 0;
      const finalReached = finalCta
        ? finalCta.getBoundingClientRect().top < window.innerHeight
        : false;
      setVisible(heroPassed && !finalReached);
    };

    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <div
      aria-hidden={!visible}
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-border bg-obsidian/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur transition-transform duration-300 md:hidden ${
        visible ? "translate-y-0" : "pointer-events-none translate-y-full"
      }`}
    >
      <div className="mx-auto flex max-w-xl items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-heading text-xl leading-none text-white">
            YOUR CAR, ILLUSTRATED
          </p>
          <p className="mt-1 truncate font-sub text-[10px] font-bold uppercase tracking-widest text-muted">
            {fromPrice
              ? `From ${formatFromPrice(fromPrice)} · Free AI art`
              : "Free AI illustration included"}
          </p>
        </div>
        <Link
          href={PRIMARY_BUILD_HREF}
          tabIndex={visible ? 0 : -1}
          className="flex h-12 shrink-0 items-center gap-2 bg-ignition px-5 font-sub text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-ignition/90"
        >
          {PRIMARY_BUILD_LABEL}
          <ArrowRight size={16} />
        </Link>
      </div>
    </div>
  );
}
