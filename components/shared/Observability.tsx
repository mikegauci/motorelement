"use client";

import { useEffect, useState } from "react";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { CONSENT_CHANGE_EVENT, readConsent } from "@/components/shared/CookieConsent";
import { applyPostHogConsent, pageUrl, startPostHog } from "@/lib/observability/client";

function withPageUrl<T extends { url: string }>(event: T): T {
  return { ...event, url: pageUrl(event.url) };
}

export function Observability() {
  const [consented, setConsented] = useState(false);

  useEffect(() => {
    const initial = readConsent() === "accepted";
    setConsented(initial);
    startPostHog(initial);

    const onChange = (event: Event) => {
      const accepted = (event as CustomEvent<string>).detail === "accepted";
      setConsented(accepted);
      applyPostHogConsent(accepted);
    };
    window.addEventListener(CONSENT_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(CONSENT_CHANGE_EVENT, onChange);
  }, []);

  if (!consented) return null;

  return (
    <>
      <Analytics beforeSend={withPageUrl} />
      <SpeedInsights beforeSend={withPageUrl} />
    </>
  );
}
