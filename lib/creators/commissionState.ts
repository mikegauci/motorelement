export type CommissionState = "pending" | "ready" | "in_payout" | "comes_off" | "refunded" | "cancelled";

interface CommissionAmounts {
  amount: number;
  paid_out: number;
  payable_at: string | null;
  cancelled_at: string | null;
}

export function commissionState(row: CommissionAmounts, now = Date.now()): CommissionState {
  if (row.amount < row.paid_out) return "comes_off";
  if (row.cancelled_at) return "cancelled";
  if (row.amount === 0) return "refunded";
  if (row.amount === row.paid_out) return "in_payout";
  return row.payable_at && Date.parse(row.payable_at) <= now ? "ready" : "pending";
}

// An open payout is a snapshot. Refunds after it opens affect the next payout.
export function payoutContribution(row: CommissionAmounts, saved?: number, now = Date.now()) {
  if (saved !== undefined) return saved;
  return row.amount < row.paid_out || (row.payable_at && Date.parse(row.payable_at) <= now)
    ? row.amount - row.paid_out
    : 0;
}
