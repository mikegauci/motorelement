"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { readConsent, subscribeConsent } from "@/lib/analytics/consent";
import { syncGoogleAnalytics, trackPageView } from "@/lib/analytics/ga";

export function GoogleAnalytics() {
  const pathname = usePathname();

  useEffect(() => {
    let wasRejected = readConsent() === "rejected";
    return subscribeConsent((choice) => {
      const rejected = choice === "rejected";
      if (wasRejected && !rejected) trackPageView();
      else syncGoogleAnalytics();
      wasRejected = rejected;
    });
  }, []);

  useEffect(() => {
    trackPageView();
  }, [pathname]);

  return null;
}
