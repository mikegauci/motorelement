"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ShoppingBag, X } from "lucide-react";
import type { RecentOrderToast } from "@/lib/conversion/recentOrders";
import { readConsent } from "@/lib/analytics/consent";

const SESSION_KEY = "me_recent_toasts";
const FIRST_DELAY_MS = 10000;
const INTERVAL_MS = 25000;
const VISIBLE_MS = 6000;
const MAX_PER_VISIT = 3;
const HOUR_MS = 60 * 60 * 1000;

interface ToastSession {
  shown: string[];
  stopped: boolean;
}

function readSession(): ToastSession {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "null");
    if (parsed && Array.isArray(parsed.shown)) return { shown: parsed.shown, stopped: Boolean(parsed.stopped) };
  } catch {}
  return { shown: [], stopped: false };
}

function writeSession(session: ToastSession) {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {}
}

function showsOn(pathname: string) {
  return pathname === "/" || pathname === "/products" || pathname.startsWith("/products/") || pathname.startsWith("/product/");
}

function timeAgo(iso: string) {
  const hours = Math.floor((Date.now() - Date.parse(iso)) / HOUR_MS);
  if (hours < 1) return "just now";
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

function article(product: string) {
  return /^[aeiou]/i.test(product) ? "an" : "a";
}

export function RecentOrderToasts({ toasts }: { toasts: RecentOrderToast[] }) {
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  const [current, setCurrent] = useState<RecentOrderToast | null>(null);

  useEffect(() => {
    pathnameRef.current = pathname;
    if (!showsOn(pathname)) setCurrent(null);
  }, [pathname]);

  useEffect(() => {
    if (toasts.length === 0) return;
    let hideTimer: number | undefined;

    const tick = () => {
      const session = readSession();
      if (session.stopped || session.shown.length >= MAX_PER_VISIT) return;
      if (!showsOn(pathnameRef.current) || !readConsent() || document.hidden) return;
      if (document.body.dataset.meOverlay) return;
      const next = toasts.find((toast) => !session.shown.includes(toast.key));
      if (!next) return;
      writeSession({ ...session, shown: [...session.shown, next.key] });
      setCurrent(next);
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => setCurrent(null), VISIBLE_MS);
    };

    let interval: number | undefined;
    const first = window.setTimeout(() => {
      tick();
      interval = window.setInterval(tick, INTERVAL_MS);
    }, FIRST_DELAY_MS);

    return () => {
      window.clearTimeout(first);
      window.clearInterval(interval);
      window.clearTimeout(hideTimer);
    };
  }, [toasts]);

  if (!current) return null;

  function dismiss() {
    setCurrent(null);
    writeSession({ ...readSession(), stopped: true });
  }

  const who = current.firstName ?? "Someone";

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[55] sm:inset-x-auto sm:left-4 sm:w-80 lg:bottom-[calc(1rem+env(safe-area-inset-bottom))]"
    >
      <div className="relative flex items-start gap-3 border border-border bg-obsidian/95 p-3 pr-9 shadow-lg backdrop-blur-sm">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center bg-ignition/15 text-ignition">
          <ShoppingBag className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm leading-snug text-white">
            <span className="font-semibold">{who}</span> in {current.place} ordered {article(current.product)}{" "}
            <span className="font-semibold">{current.product}</span>
          </p>
          <p className="mt-0.5 text-xs text-muted">{timeAgo(current.orderedAt)}</p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Hide recent orders"
          className="absolute right-1.5 top-1.5 p-1.5 text-muted transition-colors hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
