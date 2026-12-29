"use client";

import { useEffect, useRef } from "react";
import { trackEvent } from "@/lib/analytics/ga";

export function AnalyticsEvent({
  name,
  params,
  onceKey,
}: {
  name: string;
  params: Record<string, unknown>;
  onceKey?: string;
}) {
  const latest = useRef({ name, params, onceKey });

  useEffect(() => {
    const { name, params, onceKey } = latest.current;
    if (onceKey) {
      try {
        const key = `ga:${onceKey}`;
        if (window.localStorage.getItem(key)) return;
        window.localStorage.setItem(key, "1");
      } catch {}
    }
    trackEvent(name, params);
  }, []);

  return null;
}
