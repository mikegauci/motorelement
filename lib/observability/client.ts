"use client";

import posthog from "posthog-js";
import { REDACTED, scrubPath, scrubUrl, scrubValue } from "./scrub";

const DEFAULT_HOST = "https://us.i.posthog.com";
export const POSTHOG_RELAY_PATH = "/m-relay";

export type ConsentState = "accepted" | "rejected" | null;
const INTERNAL_BROWSER_KEY = "me_internal";

let started = false;

export function pageUrl(url: string): string {
  const scrubbed = scrubUrl(url);
  try {
    const parsed = new URL(scrubbed);
    parsed.search = parsed.search ? `?${REDACTED}` : "";
    return parsed.toString();
  } catch {
    return scrubbed;
  }
}

function uiHost() {
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || DEFAULT_HOST;
  return host.replace(".i.posthog.com", ".posthog.com");
}

export function startPostHog(consent: ConsentState): boolean {
  if (started) return true;
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  if (!key || typeof window === "undefined") return false;

  posthog.init(key, {
    api_host: POSTHOG_RELAY_PATH,
    ui_host: uiHost(),
    persistence: consent === "accepted" ? "localStorage+cookie" : "memory",
    person_profiles: "identified_only",
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: false,
    rageclick: false,
    capture_heatmaps: false,
    capture_dead_clicks: false,
    disable_surveys: true,
    disable_product_tours: true,
    disable_conversations: true,
    capture_exceptions: true,
    disable_session_recording: consent === "rejected",
    mask_all_text: true,
    mask_all_element_attributes: true,
    session_recording: {
      maskAllInputs: true,
      maskTextSelector: "*",
    },
    before_send: (event) => {
      if (!event) return null;
      const properties = scrubValue(event.properties ?? {}) as Record<string, unknown>;
      for (const key of ["$current_url", "$referrer", "$initial_current_url", "$initial_referrer"]) {
        if (typeof properties[key] === "string") properties[key] = pageUrl(properties[key] as string);
      }
      if (typeof properties.$pathname === "string") properties.$pathname = scrubPath(properties.$pathname);
      properties.remembered = posthog.config.persistence !== "memory";
      return { ...event, properties };
    },
  });
  started = true;
  return true;
}

export function applyPostHogConsent(consent: ConsentState) {
  if (!started) return;
  if (consent === "accepted") {
    posthog.set_config({ persistence: "localStorage+cookie", disable_session_recording: false });
    posthog.startSessionRecording();
    return;
  }
  posthog.stopSessionRecording();
  posthog.set_config({ persistence: "memory" });
  posthog.reset();
}

export function markInternalBrowser() {
  try {
    window.localStorage.setItem(INTERNAL_BROWSER_KEY, "1");
  } catch {}
}

export function isInternalBrowser(): boolean {
  try {
    return window.localStorage.getItem(INTERNAL_BROWSER_KEY) === "1";
  } catch {
    return false;
  }
}

export function capturePostHogEvent(name: string, properties: Record<string, unknown> = {}) {
  if (!started || isInternalBrowser()) return;
  posthog.capture(name, properties);
}

export function analyticsId(): string | null {
  if (!started) return null;
  return posthog.get_distinct_id() || null;
}

export function captureClientError(error: unknown, properties: Record<string, unknown> = {}) {
  if (!started) return;
  posthog.captureException(error, { ...properties, area: "client" });
}
