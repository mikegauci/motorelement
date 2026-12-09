import type { ContactMessageStatus } from "@/types/customer";
import type { BadgeTone } from "@/components/admin/ui/StatusBadge";

export const MESSAGE_STATUS_TONES: Record<ContactMessageStatus, BadgeTone> = {
  new: "attention",
  read: "info",
  replied: "success",
  archived: "neutral",
};

export function customerEventTone(type: string): BadgeTone {
  if (type === "note") return "info";
  if (type === "consent_granted") return "success";
  if (type === "consent_revoked" || type === "anonymised") return "danger";
  if (type === "data_exported") return "attention";
  return "neutral";
}
