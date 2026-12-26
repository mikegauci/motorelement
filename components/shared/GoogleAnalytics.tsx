"use client";

import { useEffect } from "react";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { CONSENT_CHANGE_EVENT } from "@/components/shared/CookieConsent";
import { GA_MEASUREMENT_ID } from "@/lib/analytics/ga";
import { GIFT_CARD_PRINT_PATH } from "@/lib/giftCards/options";
import { CREATOR_PAYPAL_PATH } from "@/lib/creators/terms";
import { REMINDERS_PATH } from "@/lib/shop/giftIdeas";
import { isInternalBrowser } from "@/lib/observability/client";

function isUntrackedPath(pathname: string) {
  return (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/auth/") ||
    pathname === GIFT_CARD_PRINT_PATH ||
    pathname === REMINDERS_PATH ||
    pathname === CREATOR_PAYPAL_PATH
  );
}

const BOOTSTRAP = `
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
window.gtag = gtag;
var granted = document.cookie.split("; ").indexOf("me_consent=accepted") !== -1;
gtag("consent", "default", {
  analytics_storage: granted ? "granted" : "denied",
  ad_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied",
  wait_for_update: 500
});
gtag("js", new Date());
gtag("config", "${GA_MEASUREMENT_ID}", { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false });
`;

export function GoogleAnalytics() {
  const pathname = usePathname();

  useEffect(() => {
    if (!GA_MEASUREMENT_ID) return;
    const onChange = (event: Event) => {
      const accepted = (event as CustomEvent<string>).detail === "accepted";
      window.gtag?.("consent", "update", {
        analytics_storage: accepted ? "granted" : "denied",
      });
    };
    window.addEventListener(CONSENT_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(CONSENT_CHANGE_EVENT, onChange);
  }, []);

  useEffect(() => {
    if (!GA_MEASUREMENT_ID || !pathname || isUntrackedPath(pathname) || isInternalBrowser()) return;
    window.gtag?.("event", "page_view", {
      page_location: `${window.location.origin}${pathname}`,
      page_path: pathname,
      page_title: document.title,
    });
  }, [pathname]);

  if (!GA_MEASUREMENT_ID || isUntrackedPath(pathname)) return null;

  return (
    <>
      <Script id="ga-bootstrap" strategy="afterInteractive">
        {BOOTSTRAP}
      </Script>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
        strategy="afterInteractive"
      />
    </>
  );
}
