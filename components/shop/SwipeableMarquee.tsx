"use client";

import { useEffect, useRef, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from "react";

const DRAG_SLOP_PX = 6;
const GLIDE_DECAY_MS = 325;
const GLIDE_STOP_SPEED = 0.03;
const MAX_SPEED = 3;
const STALE_MOVE_MS = 80;

interface Drag {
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
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const glideRef = useRef<number | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(
    () => () => {
      if (glideRef.current !== null) cancelAnimationFrame(glideRef.current);
    },
    []
  );

  function setHeld(held: boolean) {
    if (trackRef.current) trackRef.current.style.animationPlayState = held ? "paused" : "";
  }

  function stopGlide() {
    if (glideRef.current !== null) cancelAnimationFrame(glideRef.current);
    glideRef.current = null;
  }

  function shift(dx: number) {
    const track = trackRef.current;
    const animation = track?.getAnimations()[0];
    if (!track || !animation) return;
    const loopWidth = track.offsetWidth / 2;
    const loopMs = durationSeconds * 1000;
    if (loopWidth <= 0 || loopMs <= 0) return;
    const change = (dx / loopWidth) * loopMs * (direction === "left" ? -1 : 1);
    const time = (Number(animation.currentTime ?? 0) + change) % loopMs;
    animation.currentTime = time < 0 ? time + loopMs : time;
  }

  function glide(initialSpeed: number) {
    let speed = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, initialSpeed));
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
    if (dragRef.current || !e.isPrimary || e.button !== 0) return;
    if (!trackRef.current?.getAnimations().length) return;
    stopGlide();
    setHeld(true);
    suppressClickRef.current = false;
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

  return (
    <div
      data-review-row
      className="marquee-fade overflow-hidden motion-safe:cursor-grab motion-safe:select-none motion-safe:[touch-action:pan-y_pinch-zoom] motion-safe:active:cursor-grabbing motion-reduce:overflow-x-auto"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onPointerLeave={onPointerEnd}
      onClickCapture={onClickCapture}
      onDragStart={(e) => e.preventDefault()}
    >
      <div
        ref={trackRef}
        className={`${direction === "left" ? "animate-scroll-left" : "animate-scroll-right"} flex w-max gap-4 pr-4 md:gap-6 md:pr-6`}
        style={{ "--marquee-duration": `${durationSeconds}s` } as CSSProperties}
      >
        {children}
      </div>
    </div>
  );
}
