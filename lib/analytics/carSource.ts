import { isCarSlug } from "@/lib/cars/path";
import { isInternalBrowser } from "@/lib/observability/client";
import { readConsent, type ConsentChoice } from "@/lib/analytics/consent";

const STORAGE_KEY = "me_car";

let lastCar: string | null = null;

function store(car: string | null) {
  try {
    if (car) window.sessionStorage.setItem(STORAGE_KEY, car);
    else window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {}
}

export function rememberCar(car: string) {
  const consent = readConsent();
  if (consent === "rejected" || isInternalBrowser() || !isCarSlug(car)) return;
  lastCar = car;
  if (consent === "accepted") store(car);
}

export function carSource(): string | null {
  try {
    const consent = readConsent();
    if (consent === "rejected" || isInternalBrowser()) return null;
    if (lastCar || consent !== "accepted") return lastCar;
    const stored = window.sessionStorage.getItem(STORAGE_KEY);
    return isCarSlug(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function applyCarSourceConsent(consent: ConsentChoice) {
  if (consent === "rejected") lastCar = null;
  store(lastCar);
}
