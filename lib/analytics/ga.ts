import { carSource } from "@/lib/analytics/carSource";
import { capturePostHogEvent, isInternalBrowser } from "@/lib/observability/client";

export const GA_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() || "";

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

export function trackEvent(name: string, params: Record<string, unknown> = {}) {
  if (typeof window === "undefined" || isInternalBrowser()) return;
  const car = CAR_EVENTS.has(name) ? carSource() : null;
  const properties = car ? { ...params, car } : params;
  capturePostHogEvent(name, properties);
  if (!GA_MEASUREMENT_ID || !window.gtag) return;
  window.gtag("event", name, properties);
}
