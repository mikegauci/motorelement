"use client";

import { useHydrated } from "@/hooks/useHydrated";
import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "./SectionHeading";
import type { GalleryBuild } from "@/lib/shop/galleryBuilds";
import { CUSTOMERS_CORNER_ENABLED } from "@/lib/shop/customersCorner";

type GalleryItem = GalleryBuild;

const SWIPE_THRESHOLD = 50;

function shuffleItems(items: GalleryItem[]): GalleryItem[] {
  const credited = items.filter((item) => item.credit);
  const next = items.filter((item) => !item.credit);
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return [...credited, ...next];
}

function GalleryCard({ item }: { item: GalleryItem }) {
  return (
    <div className="relative overflow-hidden rounded-xl border border-border bg-carbon">
      <div className="grid md:grid-cols-2">
        <div className="relative aspect-[4/3]">
          <Image
            src={item.before}
            alt={`${item.label} before`}
            fill
            draggable={false}
            className="pointer-events-none select-none object-contain md:object-cover"
            sizes="(max-width: 767px) 100vw, (min-width: 1280px) 616px, 50vw"
          />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-void/70 to-transparent px-3 pb-1 pt-8">
            <span className="font-sub text-[10px] font-bold uppercase tracking-widest text-white/80 md:text-xs">
              Before
            </span>
          </div>
        </div>
        <div className="relative aspect-[4/3]">
          <Image
            src={item.after}
            alt={`${item.label} after`}
            fill
            draggable={false}
            className="pointer-events-none select-none object-contain md:object-cover"
            sizes="(max-width: 767px) 100vw, (min-width: 1280px) 616px, 50vw"
          />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-void/70 to-transparent px-3 pb-1 pt-8">
            <span className="font-sub text-[10px] font-bold uppercase tracking-widest text-white/80 md:text-xs">
              After
            </span>
          </div>
        </div>
      </div>
      {item.credit && (
        <div className="pointer-events-none absolute left-3 top-3 z-10 bg-void/80 px-2 py-1 font-sub text-[10px] font-bold uppercase tracking-widest text-white backdrop-blur-sm md:text-xs">
          {item.label} · {item.credit}&apos;s artwork
        </div>
      )}
      <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
        <Image
          src="/images/gallery/arrow-red.png"
          alt=""
          width={400}
          height={262}
          draggable={false}
          className="h-9 w-auto rotate-90 select-none md:rotate-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.55)] md:h-20"
          aria-hidden
        />
      </div>
    </div>
  );
}

export function GallerySection({ builds }: { builds: GalleryBuild[] }) {
  const hydrated = useHydrated();
  const [shuffled, setShuffled] = useState(() => shuffleItems(builds));
  const [source, setSource] = useState(builds);
  if (source !== builds) {
    setSource(builds);
    setShuffled(shuffleItems(builds));
  }
  const items = hydrated ? shuffled : builds;
  const [activeIndex, setActiveIndex] = useState(0);
  const [seenIds, setSeenIds] = useState<ReadonlySet<string>>(() => new Set());
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [slideDistance, setSlideDistance] = useState(1);
  const activeIndexRef = useRef(0);
  const dragOffsetRef = useRef(0);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);
  const axisLock = useRef<"x" | "y" | null>(null);
  const [trackWidth, setTrackWidth] = useState(1);
  const viewportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);

  const goTo = useCallback((index: number) => {
    const current = activeIndexRef.current;
    const next = items.length ? ((index % items.length) + items.length) % items.length : 0;
    setSlideDistance(Math.max(1, Math.abs(next - current)));
    if (items.length) {
      setSeenIds((prev) => new Set([...prev, items[current % items.length].id, items[(current + 1) % items.length].id]));
    }
    setActiveIndex(next);
    dragOffsetRef.current = 0;
    setDragOffset(0);
  }, [items]);

  useEffect(() => {
    if (items.length < 2 || isDragging || isHovered) return;
    const id = window.setInterval(() => {
      goTo(activeIndexRef.current + 1);
    }, 2500);
    return () => window.clearInterval(id);
  }, [items.length, isDragging, isHovered, activeIndex, goTo]);

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (items.length < 2 || e.button !== 0) return;
    pointerStart.current = { x: e.clientX, y: e.clientY };
    axisLock.current = null;
    setTrackWidth(viewportRef.current?.clientWidth || 1);
    dragOffsetRef.current = 0;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!pointerStart.current || !isDragging) return;
    const dx = e.clientX - pointerStart.current.x;
    const dy = e.clientY - pointerStart.current.y;

    if (!axisLock.current) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      axisLock.current = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (axisLock.current === "y") {
        pointerStart.current = null;
        setIsDragging(false);
        dragOffsetRef.current = 0;
        setDragOffset(0);
        return;
      }
    }

    if (axisLock.current === "x") {
      e.preventDefault();
      dragOffsetRef.current = dx;
      setDragOffset(dx);
    }
  }

  function onPointerUp() {
    if (!pointerStart.current) {
      setIsDragging(false);
      dragOffsetRef.current = 0;
      setDragOffset(0);
      return;
    }

    const dx = dragOffsetRef.current;
    pointerStart.current = null;
    axisLock.current = null;
    setIsDragging(false);

    if (Math.abs(dx) >= SWIPE_THRESHOLD) {
      goTo(activeIndexRef.current + (dx < 0 ? 1 : -1));
    } else {
      dragOffsetRef.current = 0;
      setDragOffset(0);
    }
  }

  const dragPercent = isDragging ? (dragOffset / trackWidth) * 100 : 0;
  const transitionMs = 300 + (slideDistance - 1) * 180;

  return (
    <section id="builds" className="relative scroll-mt-16 bg-void py-10 md:py-20">
      <Container>
        <SectionHeading
          eyebrow="COMMUNITY ARTWORKS"
          title="BEFORE &amp; AFTER"
          subtitle="See each owner’s original photo alongside the finished artwork."
        />

        <div
          className="relative"
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
        >
          <div
            ref={viewportRef}
            className="touch-pan-y cursor-grab overflow-hidden active:cursor-grabbing"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            <div
              className={`flex ${isDragging ? "" : "ease-out"}`}
              style={{
                transform: `translateX(calc(-${activeIndex * 100}% + ${dragPercent}%))`,
                transition: isDragging
                  ? undefined
                  : `transform ${transitionMs}ms ease-out`,
              }}
            >
              {items.map((item) => (
                <div key={item.id} className="w-full shrink-0">
                  {hydrated && (seenIds.has(item.id) || item === items[activeIndex % items.length] || item === items[(activeIndex + 1) % items.length]) ? (
                    <GalleryCard item={item} />
                  ) : (
                    <div className="aspect-[2/3] rounded-xl border border-border bg-carbon md:aspect-[8/3]" />
                  )}
                </div>
              ))}
            </div>
          </div>

          {items.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => goTo(activeIndex - 1)}
                aria-label="Previous artwork"
                className="absolute left-2 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-void/80 text-white backdrop-blur-sm transition hover:border-ignition hover:text-ignition md:left-3 md:flex"
              >
                <ChevronLeft size={20} />
              </button>
              <button
                type="button"
                onClick={() => goTo(activeIndex + 1)}
                aria-label="Next artwork"
                className="absolute right-2 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-void/80 text-white backdrop-blur-sm transition hover:border-ignition hover:text-ignition md:right-3 md:flex"
              >
                <ChevronRight size={20} />
              </button>

              <div className="mt-2 flex items-center justify-center">
                {items.map((item, index) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => goTo(index)}
                    aria-label={`Go to ${item.label}`}
                    aria-current={index === activeIndex ? "true" : undefined}
                    className="group flex h-11 min-w-[28px] items-center justify-center px-1"
                  >
                    <span
                      className={`block h-2 rounded-full transition-all ${
                        index === activeIndex
                          ? "w-6 bg-ignition"
                          : "w-2 bg-white/25 group-hover:bg-white/50"
                      }`}
                    />
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        {CUSTOMERS_CORNER_ENABLED && (
          <p className="mt-4 text-center font-body text-sm text-muted">
            Ordered one? Tick the Customer&apos;s Corner box and yours could be next.{" "}
            <Link
              href="/customers-corner"
              className="font-sub text-xs font-bold uppercase tracking-widest text-white underline-offset-4 hover:text-ignition hover:underline"
            >
              See Customer&apos;s Corner
            </Link>
          </p>
        )}
      </Container>
    </section>
  );
}
