import { isInternalBrowser } from "@/lib/observability/client";
import { readConsent, type ConsentChoice } from "./consent";

export function createVisitSource(key: string, valid: (value: unknown) => value is string) {
  let last: string | null = null;

  function store() {
    try {
      if (last) window.sessionStorage.setItem(key, last);
      else window.sessionStorage.removeItem(key);
    } catch {}
  }

  function remember(value: string) {
    const consent = readConsent();
    if (consent === "rejected" || isInternalBrowser() || !valid(value)) return;
    last = value;
    if (consent === "accepted") store();
  }

  function source(): string | null {
    try {
      const consent = readConsent();
      if (consent === "rejected" || isInternalBrowser()) return null;
      if (last || consent !== "accepted") return last;
      const stored = window.sessionStorage.getItem(key);
      return valid(stored) ? stored : null;
    } catch {
      return null;
    }
  }

  function applyConsent(consent: ConsentChoice | null) {
    if (consent !== "accepted") last = null;
    store();
  }

  return { remember, source, applyConsent };
}
