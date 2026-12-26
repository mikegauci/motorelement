import { StatusBadge, type BadgeTone } from "@/components/admin/ui/StatusBadge";
import type { CreatorSummary } from "@/lib/supabase/queries/creators";

export const CREATOR_STATUS_LABELS: Record<CreatorSummary["status"], { label: string; tone: BadgeTone }> = {
  applied: { label: "Needs review", tone: "attention" },
  approved: { label: "Active", tone: "success" },
  paused: { label: "Paused", tone: "warning" },
  rejected: { label: "Rejected", tone: "neutral" },
  erased: { label: "Erased", tone: "neutral" },
};

export function CreatorStatus({ status }: { status: CreatorSummary["status"] }) {
  const { label, tone } = CREATOR_STATUS_LABELS[status];
  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}
