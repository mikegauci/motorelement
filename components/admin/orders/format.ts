import type { OrderStatus } from "@/types/order";
import type { BadgeTone } from "@/components/admin/ui/StatusBadge";

export const ORDER_STATUS_TONES: Record<OrderStatus, BadgeTone> = {
  pending: "warning",
  paid: "success",
  awaiting_artwork: "attention",
  in_production: "info",
  shipped: "progress",
  delivered: "success",
  cancelled: "danger",
  expired: "neutral",
  refunded: "neutral",
  fulfillment_failed: "danger",
};

export const ORDER_STATUSES = Object.keys(ORDER_STATUS_TONES) as OrderStatus[];

export function formatCents(cents: number) {
  return `${cents < 0 ? "−" : ""}$${(Math.abs(cents) / 100).toFixed(2)}`;
}

export function humanize(value: string) {
  return value.replace(/[_-]/g, " ");
}

export function formatDateTime(value: string) {
  return `${new Date(value).toLocaleString("en-GB", {
    timeZone: "UTC",
    dateStyle: "medium",
    timeStyle: "short",
  })} UTC`;
}

export function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function eventTone(type: string): BadgeTone {
  if (type === "note") return "info";
  if (/failed|problem|unfulfillable|cancel/.test(type)) return "danger";
  if (/refund/.test(type)) return "warning";
  if (/awaiting|artwork_uploaded|artwork_removed|dry_run|skipped/.test(type)) return "attention";
  if (/shipped|delivered|submitted|approved|paid|sent/.test(type)) return "success";
  return "neutral";
}
