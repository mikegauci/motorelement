import { allRows } from "@/lib/supabase/pages";
import { isStripeTestMode } from "@/lib/stripe/client";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Tables } from "@/types/supabase";
import { creatorBalances, type CreatorBalance } from "./balances";
import { getCreator, type CreatorRow } from "./creators";
import { sendPayoutEmail } from "./moneyEmails";
import { CREATOR_LEAVING_MINIMUM_CENTS, CREATOR_MINIMUM_PAYOUT_CENTS } from "./terms";

export type PayoutRow = Tables<"creator_payouts">;
export type CommissionRow = Tables<"creator_commissions">;

type Outcome = { ok: boolean; message: string };

const WRONG_MODE: Outcome = { ok: false, message: "This was made in a different Stripe mode, so it can't be changed here." };

const PROBLEMS: Record<string, string> = {
  below_minimum: "The amount changed and is now too small to pay. Refresh to see it.",
  creator_not_payable: "This creator can't be paid. Refresh and try again.",
};

export function minimumPayout(status: string) {
  return status === "paused" ? CREATOR_LEAVING_MINIMUM_CENTS : CREATOR_MINIMUM_PAYOUT_CENTS;
}

export interface PayableCreator {
  creator: CreatorRow;
  balance: CreatorBalance;
}

export async function listPayable(): Promise<PayableCreator[]> {
  const balances = await creatorBalances();
  const data = await allRows("Creators to pay", (from, to) => requireServiceClient()
    .from("creators")
    .select("*")
    .eq("test_mode", isStripeTestMode())
    .in("status", ["approved", "paused"])
    .order("id").range(from, to));
  const creators = new Map(data.map((creator) => [creator.id, creator]));
  return balances
    .flatMap((balance) => {
      const creator = creators.get(balance.creator_id);
      return creator && balance.sending === 0 && balance.ready >= minimumPayout(creator.status) ? [{ creator, balance }] : [];
    })
    .sort((a, b) => b.balance.ready - a.balance.ready);
}

async function getPayout(id: string): Promise<PayoutRow | null> {
  const { data, error } = await requireServiceClient().from("creator_payouts").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Payout lookup: ${error.message}`);
  return data;
}

export async function openPayout(creatorId: string, actor: string): Promise<Outcome> {
  const creator = await getCreator(creatorId);
  if (!creator) return { ok: false, message: "Creator not found." };
  if (creator.test_mode !== isStripeTestMode()) return WRONG_MODE;
  const { error } = await requireServiceClient().rpc("open_creator_payout", {
    p_creator_id: creatorId,
    p_minimum: CREATOR_MINIMUM_PAYOUT_CENTS,
    p_leaving_minimum: CREATOR_LEAVING_MINIMUM_CENTS,
    p_actor: actor,
  });
  if (!error) return { ok: true, message: "Payout started. Send it in PayPal, then mark it as paid." };
  if (PROBLEMS[error.message]) return { ok: false, message: PROBLEMS[error.message] };
  throw new Error(`Payout: ${error.message}`);
}

export async function markPayoutPaid(payoutId: string, reference: string, actor: string): Promise<Outcome> {
  const payout = await getPayout(payoutId);
  if (payout && payout.test_mode !== isStripeTestMode()) return WRONG_MODE;
  const { data, error } = await requireServiceClient().rpc("mark_creator_payout_paid", {
    p_payout_id: payoutId,
    p_reference: reference,
    p_actor: actor,
  });
  if (error) throw new Error(`Payout: ${error.message}`);
  if (!data) return { ok: false, message: "This payout was already marked as paid or cancelled. Refresh to see it." };
  const paid = await getPayout(payoutId);
  const sent = paid !== null && (await sendPayoutEmail(paid));
  return { ok: true, message: sent ? "Marked as paid, and the creator was emailed." : "Marked as paid. The email couldn't be sent." };
}

export async function cancelPayout(payoutId: string): Promise<Outcome> {
  const payout = await getPayout(payoutId);
  if (payout && payout.test_mode !== isStripeTestMode()) return WRONG_MODE;
  const { data, error } = await requireServiceClient().rpc("cancel_creator_payout", { p_payout_id: payoutId });
  if (error) throw new Error(`Payout: ${error.message}`);
  return data
    ? { ok: true, message: "Payout cancelled. The money is owed again." }
    : { ok: false, message: "This payout is no longer open. Refresh to see it." };
}
