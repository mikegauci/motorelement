import type { BadgeTone } from "@/components/admin/ui/StatusBadge";
import { formatCents } from "@/components/admin/orders/format";
import type { GiftCardEntry, GiftCardSummary } from "@/lib/supabase/queries/giftCards";

export const KIND_LABELS: Record<string, string> = {
  gift_card: "Gift card",
  store_credit: "Store credit",
};

export const SOURCE_LABELS: Record<string, string> = {
  purchase: "Purchase",
  admin: "Staff",
  referral: "Referral",
};

export const ENTRY_LABELS: Record<string, { label: string; tone: BadgeTone }> = {
  issue: { label: "Issued", tone: "success" },
  hold: { label: "Held", tone: "attention" },
  capture: { label: "Spent", tone: "info" },
  release: { label: "Released", tone: "neutral" },
  refund: { label: "Refunded", tone: "success" },
  adjust: { label: "Adjusted", tone: "warning" },
  disable: { label: "Disabled", tone: "danger" },
  enable: { label: "Enabled", tone: "success" },
};

export function giftCardState(
  card: Pick<GiftCardSummary, "status" | "expires_at" | "balance">
): { label: string; tone: BadgeTone } {
  if (card.status === "disabled") return { label: "Disabled", tone: "danger" };
  if (card.expires_at && Date.parse(card.expires_at) <= Date.now()) return { label: "Expired", tone: "warning" };
  if (card.balance === 0) return { label: "Used", tone: "neutral" };
  return { label: "Active", tone: "success" };
}

export function entryAmount(entry: GiftCardEntry) {
  if (entry.type === "hold" || entry.type === "release") return formatCents(Math.abs(entry.held_change));
  if (entry.balance_change === 0) return "—";
  return `${entry.balance_change > 0 ? "+" : ""}${formatCents(entry.balance_change)}`;
}
