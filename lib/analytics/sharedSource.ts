import { readConsent, type ConsentChoice } from "@/lib/analytics/consent";
import { isInternalBrowser } from "@/lib/observability/client";
import { isSharedDesignToken } from "@/lib/sharedDesigns/path";

const STORAGE_KEY = "me_shared";

let lastShared: string | null = null;

function store(token: string | null) {
  try {
    if (token) window.sessionStorage.setItem(STORAGE_KEY, token);
    else window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {}
}

export function rememberShared(token: string) {
  const consent = readConsent();
  if (consent === "rejected" || isInternalBrowser() || !isSharedDesignToken(token)) return;
  lastShared = token;
  if (consent === "accepted") store(token);
}

export function sharedSource(): string | null {
  try {
    const consent = readConsent();
    if (consent === "rejected" || isInternalBrowser()) return null;
    if (lastShared || consent !== "accepted") return lastShared;
    const stored = window.sessionStorage.getItem(STORAGE_KEY);
    return isSharedDesignToken(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function applySharedSourceConsent(consent: ConsentChoice) {
  if (consent === "rejected") lastShared = null;
  store(lastShared);
}
