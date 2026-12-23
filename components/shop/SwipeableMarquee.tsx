"use client";

import { useEffect, useRef, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from "react";

const COPIES = 3;
const DRAG_SLOP_PX = 6;
const GLIDE_DECAY_MS = 325;
const GLIDE_STOP_SPEED = 0.03;
const STALE_MOVE_MS = 80;
const SETTLE_MS = 160;

interface MouseDrag {
  pointerId: number;
  startX: number;
  lastX: number;
  lastTime: number;
  speed: number;
  moved: boolean;
}

export function SwipeableMarquee({
  direction,
  durationSeconds,
  children,
}: {
  direction: "left" | "right";
  durationSeconds: number;
  children: ReactNode;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<MouseDrag | null>(null);
  const glideRef = useRef<number | null>(null);
  const positionRef = useRef(0);
  const suppressClickRef = useRef(false);

  function loopWidth() {
    return (trackRef.current?.offsetWidth ?? 0) / COPIES;
  }

  function centred(position: number) {
    const loop = loopWidth();
    return loop > 0 ? loop + (((position % loop) + loop) % loop) : position;
  }

  function setHeld(held: boolean) {
    if (trackRef.current) trackRef.current.style.animationPlayState = held ? "paused" : "";
  }

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    let touching = false;
    let settleTimer: ReturnType<typeof setTimeout> | undefined;

    const recentre = () => {
      const target = centred(scroller.scrollLeft);
      if (Math.abs(target - scroller.scrollLeft) > 1) scroller.scrollLeft = target;
    };
    const settle = () => {
      if (touching || dragRef.current || glideRef.current !== null) return;
      recentre();
      setHeld(false);
    };
    const settleSoon = () => {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(settle, SETTLE_MS);
    };
    const onTouchStart = () => {
      touching = true;
      clearTimeout(settleTimer);
      setHeld(true);
    };
    const onTouchEnd = (e: TouchEvent) => {
      touching = e.touches.length > 0;
      settleSoon();
    };

    recentre();
    const resize = new ResizeObserver(settleSoon);
    resize.observe(scroller);
    scroller.addEventListener("scroll", settleSoon, { passive: true });
    scroller.addEventListener("touchstart", onTouchStart, { passive: true });
    scroller.addEventListener("touchend", onTouchEnd, { passive: true });
    scroller.addEventListener("touchcancel", onTouchEnd, { passive: true });
    return () => {
      clearTimeout(settleTimer);
      if (glideRef.current !== null) cancelAnimationFrame(glideRef.current);
      resize.disconnect();
      scroller.removeEventListener("scroll", settleSoon);
      scroller.removeEventListener("touchstart", onTouchStart);
      scroller.removeEventListener("touchend", onTouchEnd);
      scroller.removeEventListener("touchcancel", onTouchEnd);
    };
  }, []);

  function shift(dx: number) {
    positionRef.current = centred(positionRef.current - dx);
    if (scrollerRef.current) scrollerRef.current.scrollLeft = positionRef.current;
  }

  function stopGlide() {
    if (glideRef.current !== null) cancelAnimationFrame(glideRef.current);
    glideRef.current = null;
  }

  function glide(initialSpeed: number) {
    let speed = initialSpeed;
    let last = performance.now();
    const step = (now: number) => {
      const elapsed = Math.max(0, now - last);
      last = now;
      shift(speed * elapsed);
      speed *= Math.exp(-elapsed / GLIDE_DECAY_MS);
      if (Math.abs(speed) < GLIDE_STOP_SPEED) {
        glideRef.current = null;
        setHeld(false);
        return;
      }
      glideRef.current = requestAnimationFrame(step);
    };
    glideRef.current = requestAnimationFrame(step);
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    suppressClickRef.current = false;
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    stopGlide();
    setHeld(true);
    positionRef.current = e.currentTarget.scrollLeft;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      lastX: e.clientX,
      lastTime: e.timeStamp,
      speed: 0,
      moved: false,
    };
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (!drag.moved) {
      if (Math.abs(e.clientX - drag.startX) < DRAG_SLOP_PX) return;
      drag.moved = true;
      suppressClickRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const dx = e.clientX - drag.lastX;
    const elapsed = e.timeStamp - drag.lastTime;
    if (elapsed > 0) drag.speed = drag.speed * 0.4 + (dx / elapsed) * 0.6;
    drag.lastX = e.clientX;
    drag.lastTime = e.timeStamp;
    shift(dx);
  }

  function onPointerEnd(e: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    const released = e.type === "pointerup" && drag.moved && e.timeStamp - drag.lastTime < STALE_MOVE_MS;
    if (released && Math.abs(drag.speed) >= GLIDE_STOP_SPEED) glide(drag.speed);
    else setHeld(false);
  }

  function onClickCapture(e: MouseEvent<HTMLDivElement>) {
    if (!suppressClickRef.current) return;
    suppressClickRef.current = false;
    if (e.detail === 0) return;
    e.preventDefault();
    e.stopPropagation();
  }

  const copy = <div className="flex shrink-0 gap-4 pr-4 md:gap-6 md:pr-6">{children}</div>;

  return (
    <div className="marquee-fade">
      <div
        ref={scrollerRef}
        data-review-row
        className="cursor-grab select-none overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] active:cursor-grabbing [&::-webkit-scrollbar]:hidden"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onPointerLeave={onPointerEnd}
        onClickCapture={onClickCapture}
        onDragStart={(e) => e.preventDefault()}
      >
        <div className="w-max overflow-hidden">
          <div
            ref={trackRef}
            data-review-track
            className={`${direction === "left" ? "animate-scroll-left" : "animate-scroll-right"} relative flex w-max`}
            style={{ "--marquee-duration": `${durationSeconds}s` } as CSSProperties}
          >
            {copy}
            {copy}
            {copy}
            <div className="absolute inset-y-0 left-full flex">{copy}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
