"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { CONSENT_CHANGE_EVENT, onConsentFromOtherTab, readConsent } from "@/lib/analytics/consent";
import { syncGoogleAnalytics, trackPageView } from "@/lib/analytics/ga";

export function GoogleAnalytics() {
  const pathname = usePathname();

  useEffect(() => {
    let wasRejected = readConsent() === "rejected";
    const onChange = () => {
      const rejected = readConsent() === "rejected";
      if (wasRejected && !rejected) trackPageView();
      else syncGoogleAnalytics();
      wasRejected = rejected;
    };
    window.addEventListener(CONSENT_CHANGE_EVENT, onChange);
    document.addEventListener("visibilitychange", onChange);
    const stopListening = onConsentFromOtherTab(onChange);
    return () => {
      stopListening();
      window.removeEventListener(CONSENT_CHANGE_EVENT, onChange);
      document.removeEventListener("visibilitychange", onChange);
    };
  }, []);

  useEffect(() => {
    trackPageView();
  }, [pathname]);

  return null;
}
