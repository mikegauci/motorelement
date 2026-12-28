export type SaleState = "review" | "on_hold" | "pending" | "ready" | "in_payout" | "comes_off" | "refunded" | "cancelled";

interface SaleAmounts {
  amount: number;
  paid_out: number;
  payable_at: string | null;
  status: string;
  on_hold: boolean;
}

const isPayable = (row: SaleAmounts, now: number) => row.payable_at !== null && Date.parse(row.payable_at) <= now;

export function saleState(row: SaleAmounts, now = Date.now()): SaleState {
  if (row.status === "review") return "review";
  if (row.on_hold) return "on_hold";
  if (row.amount < row.paid_out) return "comes_off";
  if (row.status === "cancelled") return "cancelled";
  if (row.amount === 0) return "refunded";
  if (row.amount === row.paid_out) return "in_payout";
  return isPayable(row, now) ? "ready" : "pending";
}

export function payoutContribution(row: SaleAmounts, now = Date.now()): number {
  if (row.on_hold || row.status === "review") return 0;
  return row.amount < row.paid_out || isPayable(row, now) ? row.amount - row.paid_out : 0;
}
