"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Product } from "@/types/product";
import { ProductCard } from "./ProductCard";

const arrowClass =
  "flex h-11 w-11 items-center justify-center border border-border text-white transition-colors hover:border-white disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:border-border focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

export default function ShopTheRest({ products }: { products: Product[] }) {
  const trackRef = useRef<HTMLUListElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  const updateEnds = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    setAtStart(track.scrollLeft <= 1);
    setAtEnd(track.scrollLeft + track.clientWidth >= track.scrollWidth - 1);
  }, []);

  useEffect(() => {
    updateEnds();
    window.addEventListener("resize", updateEnds);
    return () => window.removeEventListener("resize", updateEnds);
  }, [updateEnds]);

  const scrollByCard = (direction: 1 | -1) => {
    const track = trackRef.current;
    const card = track?.firstElementChild as HTMLElement | null;
    if (!track || !card) return;
    const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    track.scrollBy({ left: direction * (card.offsetWidth + gap) });
  };

  if (products.length === 0) return null;

  return (
    <section aria-labelledby="shop-the-rest-heading" className="bg-void py-12 md:py-24">
      <div className="mx-auto w-full max-w-7xl px-6">
        <div className="mb-8 flex items-end justify-between gap-6 md:mb-10">
          <div>
            <p className="mb-3 font-sub text-sm font-bold uppercase tracking-[0.18em] text-redline">Shop the rest</p>
            <h2 id="shop-the-rest-heading" className="font-heading text-4xl sm:text-5xl">
              Put your car on something else
            </h2>
          </div>
          <div className="hidden shrink-0 gap-2 md:flex">
            <button
              type="button"
              aria-label="Previous products"
              aria-controls="shop-the-rest-track"
              disabled={atStart}
              onClick={() => scrollByCard(-1)}
              className={arrowClass}
            >
              <ChevronLeft size={20} aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Next products"
              aria-controls="shop-the-rest-track"
              disabled={atEnd}
              onClick={() => scrollByCard(1)}
              className={arrowClass}
            >
              <ChevronRight size={20} aria-hidden />
            </button>
          </div>
        </div>
        <ul
          id="shop-the-rest-track"
          ref={trackRef}
          onScroll={updateEnds}
          className="-mx-6 flex snap-x snap-mandatory scroll-px-6 gap-6 overflow-x-auto px-6 py-2 [scrollbar-width:none] motion-safe:scroll-smooth md:mx-0 md:scroll-px-0 md:px-0 [&::-webkit-scrollbar]:hidden"
        >
          {products.map((product) => (
            <li
              key={product.id}
              className="flex w-[80%] shrink-0 snap-start sm:w-[calc((100%-1.5rem)/2)] lg:w-[calc((100%-3rem)/3)]"
            >
              <ProductCard
                product={product}
                headingLevel="h3"
                sizes="(min-width: 1280px) 395px, (min-width: 1024px) 33vw, (min-width: 640px) 50vw, 80vw"
                className="w-full"
              />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
