"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { GIFT_CARD_PRINT_PATH } from "@/lib/giftCards/options";
import { CREATOR_PAYPAL_PATH } from "@/lib/creators/terms";
import { isSharedDesignPath, SHARE_PAGE_PATH } from "@/lib/sharedDesigns/path";
import { REMINDERS_PATH } from "@/lib/shop/giftIdeas";
import { CONSENT_CHANGE_EVENT, readConsent } from "@/lib/analytics/consent";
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

function isTrackedPath(pathname: string) {
  return (
    !pathname.startsWith("/auth/") &&
    !pathname.startsWith("/admin") &&
    !pathname.startsWith("/api") &&
    !isSharedDesignPath(pathname) &&
    pathname !== GIFT_CARD_PRINT_PATH &&
    pathname !== REMINDERS_PATH &&
    pathname !== CREATOR_PAYPAL_PATH &&
    pathname !== SHARE_PAGE_PATH
  );
}

function withPageUrl<T extends { url: string }>(event: T): T | null {
  if (isInternalBrowser() || new URL(event.url, window.location.origin).pathname.startsWith("/admin")) {
    return null;
  }
  return { ...event, url: pageUrl(event.url) };
}

export function Observability() {
  const [consented, setConsented] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    if (!isTrackedPath(pathname)) return;
    const initial = readConsent();
    setConsented(initial === "accepted");
    startPostHog(initial);

    const onChange = (event: Event) => {
      const choice = (event as CustomEvent<string>).detail === "accepted" ? "accepted" : "rejected";
      setConsented(choice === "accepted");
      applyPostHogConsent(choice);
      applyCarSourceConsent(choice);
      applySharedSourceConsent(choice);
    };
    window.addEventListener(CONSENT_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(CONSENT_CHANGE_EVENT, onChange);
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
