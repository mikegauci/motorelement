import { carSource } from "@/lib/analytics/carSource";
import { readConsent } from "@/lib/analytics/consent";
import { capturePostHogEvent, isInternalBrowser } from "@/lib/observability/client";
import { CREATOR_PAYPAL_PATH } from "@/lib/creators/terms";
import { GIFT_CARD_PRINT_PATH } from "@/lib/giftCards/options";
import { isSharedDesignPath, SHARE_PAGE_PATH } from "@/lib/sharedDesigns/path";
import { REMINDERS_PATH } from "@/lib/shop/giftIdeas";

const GA_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() || "";

const DISABLE_FLAG = `ga-disable-${GA_MEASUREMENT_ID}`;
const HIT_HOST = /(^|\.)(google-analytics\.com|analytics\.google\.com)$/;
const PRIVATE_PATHS: string[] = [GIFT_CARD_PRINT_PATH, REMINDERS_PATH, CREATOR_PAYPAL_PATH, SHARE_PAGE_PATH];
const CAR_EVENTS = new Set(["add_to_cart", "begin_checkout", "purchase"]);

type GtagArgs = unknown[];

declare global {
  interface Window {
    dataLayer?: GtagArgs[];
    gtag?: (...args: GtagArgs) => void;
  }
}

export type GaItem = {
  item_id: string;
  item_name: string;
  item_variant?: string;
  price: number;
  quantity: number;
};

export function dollars(cents: number): number {
  return Math.round(cents) / 100;
}

function disableFlags() {
  return window as unknown as Record<string, boolean>;
}

function isAllowed() {
  const { pathname } = window.location;
  return (
    !!GA_MEASUREMENT_ID &&
    readConsent() !== "rejected" &&
    !isInternalBrowser() &&
    !pathname.startsWith("/admin") &&
    !pathname.startsWith("/auth/") &&
    !isSharedDesignPath(pathname) &&
    !PRIVATE_PATHS.includes(pathname)
  );
}

function deleteCookies() {
  const names = document.cookie
    .split("; ")
    .map((part) => part.split("=")[0])
    .filter((name) => name === "_ga" || name.startsWith("_ga_"));
  const labels = window.location.hostname.split(".");
  const domains = ["", ...labels.map((_, index) => `; Domain=${labels.slice(index).join(".")}`)];
  for (const name of names) {
    for (const domain of domains) document.cookie = `${name}=; Max-Age=0; Path=/${domain}`;
  }
}

function isBlockedHit(target: RequestInfo | URL) {
  if (!disableFlags()[DISABLE_FLAG]) return false;
  try {
    const url = target instanceof Request ? target.url : String(target);
    return HIT_HOST.test(new URL(url, window.location.origin).hostname);
  } catch {
    return false;
  }
}

function dropQueuedHitsWhenOff() {
  const send = window.fetch.bind(window);
  window.fetch = (input, init) =>
    isBlockedHit(input) ? Promise.resolve(new Response(null, { status: 204 })) : send(input, init);
  const beacon = navigator.sendBeacon?.bind(navigator);
  if (beacon) navigator.sendBeacon = (url, data) => isBlockedHit(url) || beacon(url, data);
}

function load() {
  dropQueuedHitsWhenOff();
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer?.push(arguments as unknown as GtagArgs);
  };
  window.gtag("consent", "default", {
    analytics_storage: "granted",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });
  window.gtag("js", new Date());
  window.gtag("config", GA_MEASUREMENT_ID, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
  document.head.appendChild(script);
}

export function syncGoogleAnalytics(): boolean {
  if (!GA_MEASUREMENT_ID || typeof window === "undefined") return false;
  const allowed = isAllowed();
  disableFlags()[DISABLE_FLAG] = !allowed;
  if (allowed && !window.gtag) load();
  if (readConsent() === "rejected") deleteCookies();
  return allowed;
}

export function trackPageView() {
  if (!syncGoogleAnalytics()) return;
  const { origin, pathname } = window.location;
  window.gtag?.("event", "page_view", {
    page_location: `${origin}${pathname}`,
    page_path: pathname,
    page_title: document.title,
  });
}

export function trackEvent(name: string, params: Record<string, unknown> = {}) {
  if (typeof window === "undefined" || isInternalBrowser()) return;
  const car = CAR_EVENTS.has(name) ? carSource() : null;
  const properties = car ? { ...params, car } : params;
  capturePostHogEvent(name, properties);
  if (syncGoogleAnalytics()) window.gtag?.("event", name, properties);
}
