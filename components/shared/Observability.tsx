"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { isTrackedPath } from "@/lib/analytics/paths";
import { readConsent, subscribeConsent } from "@/lib/analytics/consent";
import { applyCarSourceConsent } from "@/lib/analytics/carSource";
import { applySharedSourceConsent } from "@/lib/analytics/sharedSource";
import {
  applyPostHogConsent,
  capturePostHogEvent,
  isInternalBrowser,
  markInternalBrowser,
  pageUrl,
  startPostHog,
} from "@/lib/observability/client";

const PING_INTERVAL_MS = 60_000;
const MAX_PINGS_PER_PAGE = 30;

function withPageUrl<T extends { url: string }>(event: T): T | null {
  if (readConsent() !== "accepted" || isInternalBrowser() || !isTrackedPath(new URL(event.url, window.location.origin).pathname)) {
    return null;
  }
  return { ...event, url: pageUrl(event.url) };
}

function watchConsent(update: () => void) {
  const initial = readConsent();
  if (initial === "rejected") {
    applyCarSourceConsent(initial);
    applySharedSourceConsent(initial);
  }
  return subscribeConsent((choice) => {
    applyCarSourceConsent(choice);
    applySharedSourceConsent(choice);
    applyPostHogConsent(choice);
    update();
  });
}

export function Observability() {
  const consented = useSyncExternalStore(watchConsent, readConsent, () => null) === "accepted";
  const pathname = usePathname();

  useEffect(() => {
    if (isTrackedPath(pathname)) startPostHog(readConsent());
  }, [pathname]);

  useEffect(() => {
    if (pathname?.startsWith("/admin")) markInternalBrowser();
    if (!pathname || !isTrackedPath(pathname) || isInternalBrowser()) return;
    capturePostHogEvent("$pageview");
    let pings = 0;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      pings += 1;
      capturePostHogEvent("page_ping");
      if (pings >= MAX_PINGS_PER_PAGE) window.clearInterval(timer);
    }, PING_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [pathname]);

  if (!consented || !isTrackedPath(pathname)) return null;

  return (
    <>
      <Analytics beforeSend={withPageUrl} />
      <SpeedInsights beforeSend={withPageUrl} />
    </>
  );
}
