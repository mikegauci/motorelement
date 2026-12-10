import type { DropPhase, ProductDrop } from "@/types/drop";

export const DROP_CHECKOUT_EXPIRY_MINUTES = 31;

export function dropPhase(
  drop: Pick<ProductDrop, "availableFrom" | "availableUntil">,
  now: number,
  left: number | null = null
): DropPhase {
  if (now < Date.parse(drop.availableFrom)) return "upcoming";
  if (now >= Date.parse(drop.availableUntil)) return "ended";
  if (left !== null && left <= 0) return "sold_out";
  return "live";
}

export function unitsLeft(stockCap: number | null, taken: number): number | null {
  return stockCap === null ? null : Math.max(0, stockCap - taken);
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const clock = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  return days > 0 ? `${days}d ${clock}` : clock;
}
