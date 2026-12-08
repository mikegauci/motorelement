"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { SectionWrapper } from "./SectionWrapper";
import { SectionHeading } from "./SectionHeading";
import type { GalleryBuild } from "@/lib/shop/galleryBuilds";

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
      <div className="grid grid-cols-2">
        <div className="relative aspect-[4/5] md:aspect-[4/3]">
          <Image
            src={item.before}
            alt={`${item.label} before`}
            fill
            draggable={false}
            className="pointer-events-none select-none object-cover"
            sizes="(max-width: 768px) 50vw, 40vw"
          />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-void/70 to-transparent px-3 pb-1 pt-8">
            <span className="font-sub text-[10px] font-bold uppercase tracking-widest text-white/80 md:text-xs">
              Before
            </span>
          </div>
        </div>
        <div className="relative aspect-[4/5] md:aspect-[4/3]">
          <Image
            src={item.after}
            alt={`${item.label} after`}
            fill
            draggable={false}
            className="pointer-events-none select-none object-cover"
            sizes="(max-width: 768px) 50vw, 40vw"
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
          {item.label} · {item.credit}&apos;s build
        </div>
      )}
      <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
        <Image
          src="/images/gallery/arrow-red.png"
          alt=""
          width={400}
          height={262}
          draggable={false}
          className="h-10 w-auto select-none drop-shadow-[0_2px_6px_rgba(0,0,0,0.55)] md:h-20"
          aria-hidden
        />
      </div>
    </div>
  );
}

export function GallerySection({ builds }: { builds: GalleryBuild[] }) {
  const [items, setItems] = useState<GalleryItem[]>(builds);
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
  const trackWidthRef = useRef(0);
  const viewportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setItems(shuffleItems(builds));
  }, [builds]);

  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);

  useEffect(() => {
    if (items.length === 0 || items === builds) return;
    const nearby = [
      items[activeIndex % items.length].id,
      items[(activeIndex + 1) % items.length].id,
    ];
    setSeenIds((prev) =>
      nearby.every((id) => prev.has(id)) ? prev : new Set([...Array.from(prev), ...nearby])
    );
  }, [items, builds, activeIndex]);

  useEffect(() => {
    if (items.length < 2 || isDragging || isHovered) return;
    const id = window.setInterval(() => {
      goTo(activeIndexRef.current + 1);
    }, 2500);
    return () => window.clearInterval(id);
  }, [items.length, isDragging, isHovered, activeIndex]);

  function wrapIndex(index: number) {
    if (items.length === 0) return 0;
    return ((index % items.length) + items.length) % items.length;
  }

  function goTo(index: number) {
    const current = activeIndexRef.current;
    const next = wrapIndex(index);
    setSlideDistance(Math.max(1, Math.abs(next - current)));
    setActiveIndex(next);
    dragOffsetRef.current = 0;
    setDragOffset(0);
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (items.length < 2 || e.button !== 0) return;
    pointerStart.current = { x: e.clientX, y: e.clientY };
    axisLock.current = null;
    trackWidthRef.current = viewportRef.current?.clientWidth ?? 0;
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

  const width = trackWidthRef.current || 1;
  const dragPercent = isDragging ? (dragOffset / width) * 100 : 0;
  const transitionMs = 300 + (slideDistance - 1) * 180;

  return (
    <SectionWrapper id="builds" className="relative scroll-mt-16 lg:mt-[-100px]">
      <Container>
        <SectionHeading
          eyebrow="COMMUNITY BUILDS"
          title="SEE WHAT'S BEEN MADE"
          subtitle="Before-and-afters from owners like you. Upload your ride and get your own."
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
                  {seenIds.has(item.id) ? (
                    <GalleryCard item={item} />
                  ) : (
                    <div className="aspect-[8/5] rounded-xl border border-border bg-carbon md:aspect-[8/3]" />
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
                aria-label="Previous build"
                className="absolute left-2 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-void/80 text-white backdrop-blur-sm transition hover:border-ignition hover:text-ignition md:left-3 md:flex"
              >
                <ChevronLeft size={20} />
              </button>
              <button
                type="button"
                onClick={() => goTo(activeIndex + 1)}
                aria-label="Next build"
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
        <p className="mt-4 text-center font-body text-sm text-muted">
          Ordered one? Tick the Customer&apos;s Corner box and yours could be next.{" "}
          <Link
            href="/customers-corner"
            className="font-sub text-xs font-bold uppercase tracking-widest text-white underline-offset-4 hover:text-ignition hover:underline"
          >
            See Customer&apos;s Corner
          </Link>
        </p>
      </Container>
    </SectionWrapper>
  );
}
