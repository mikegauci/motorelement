import { payoutListDate } from "@/lib/creators/sweep";
import { sendAdminAlert } from "@/lib/email/sendAdminAlert";
import { formatCents } from "@/lib/shop/upsells";
import { isStripeTestMode } from "@/lib/stripe/client";
import { requireServiceClient } from "@/lib/supabase/storage";
import { settleDueCornerCommissions, settleDueCredits } from "./commission";
import { retryOwnerEmails, sendOwnerPayoutEmail, sendReadyEmails } from "./ownerEmails";
import { getOwner, listOwners, ownerBalances, type OwnerBalance, type OwnerPayout, type OwnerPerson } from "./owners";
import { OWNER_MINIMUM_PAYOUT_CENTS, OWNER_PAYOUTS_PATH } from "./terms";

type Outcome = { ok: boolean; message: string };

const WRONG_MODE: Outcome = { ok: false, message: "This was made in a different Stripe mode, so it can't be changed here." };

const PROBLEMS: Record<string, string> = {
  below_minimum: "The amount changed and is now too small to pay. Refresh to see it.",
  not_paypal: "This owner doesn't use PayPal any more. Refresh and try again.",
  owner_not_found: "This owner can't be paid. Refresh and try again.",
};

export interface OwnerWithBalance {
  owner: OwnerPerson;
  balance: OwnerBalance;
}

export function ownerName(owner: OwnerPerson) {
  return owner.customers?.name?.trim() || owner.customers?.email || "Anonymised customer";
}

export async function ownersWithBalances(): Promise<OwnerWithBalance[]> {
  const [owners, balances] = await Promise.all([listOwners(), ownerBalances()]);
  const byId = new Map(owners.map((owner) => [owner.id, owner]));
  return balances
    .flatMap((balance) => {
      const owner = byId.get(balance.owner_id);
      return owner ? [{ owner, balance }] : [];
    })
    .sort((a, b) => b.balance.ready - a.balance.ready || b.balance.pending - a.balance.pending);
}

export function isPayable({ owner, balance }: OwnerWithBalance) {
  return owner.payout_method === "paypal" && balance.sending === 0 && balance.ready >= OWNER_MINIMUM_PAYOUT_CENTS;
}

async function getPayout(id: string): Promise<OwnerPayout | null> {
  const { data, error } = await requireServiceClient().from("customers_corner_payouts").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Corner payout: ${error.message}`);
  return data;
}

export async function openOwnerPayout(ownerId: string, actor: string): Promise<Outcome> {
  const owner = await getOwner(ownerId);
  if (!owner) return { ok: false, message: "Owner not found." };
  if (owner.test_mode !== isStripeTestMode()) return WRONG_MODE;
  const { error } = await requireServiceClient().rpc("open_corner_payout", {
    p_owner_id: ownerId,
    p_minimum: OWNER_MINIMUM_PAYOUT_CENTS,
    p_actor: actor,
  });
  if (!error) return { ok: true, message: "Payout started. Send it in PayPal, then mark it as paid." };
  if (PROBLEMS[error.message]) return { ok: false, message: PROBLEMS[error.message] };
  throw new Error(`Corner payout: ${error.message}`);
}

export async function markOwnerPayoutPaid(payoutId: string, reference: string, actor: string): Promise<Outcome> {
  const payout = await getPayout(payoutId);
  if (payout && payout.test_mode !== isStripeTestMode()) return WRONG_MODE;
  const { data, error } = await requireServiceClient().rpc("mark_corner_payout_paid", {
    p_payout_id: payoutId,
    p_reference: reference,
    p_actor: actor,
  });
  if (error) throw new Error(`Corner payout: ${error.message}`);
  if (!data) return { ok: false, message: "This payout was already marked as paid or cancelled. Refresh to see it." };
  const paid = await getPayout(payoutId);
  const sent = paid !== null && (await sendOwnerPayoutEmail(paid));
  return { ok: true, message: sent ? "Marked as paid, and the owner was emailed." : "Marked as paid. The email couldn't be sent." };
}

export async function cancelOwnerPayout(payoutId: string): Promise<Outcome> {
  const payout = await getPayout(payoutId);
  if (payout && payout.test_mode !== isStripeTestMode()) return WRONG_MODE;
  const { data, error } = await requireServiceClient().rpc("cancel_corner_payout", { p_payout_id: payoutId });
  if (error) throw new Error(`Corner payout: ${error.message}`);
  return data
    ? { ok: true, message: "Payout cancelled. The money is owed again." }
    : { ok: false, message: "This payout is no longer open. Refresh to see it." };
}

async function claimList(date: string): Promise<boolean> {
  const { data, error } = await requireServiceClient()
    .from("customers_corner_settings")
    .update({ payout_list_sent_on: date })
    .eq("id", 1)
    .or(`payout_list_sent_on.is.null,payout_list_sent_on.lt.${date}`)
    .select("id");
  if (error) throw new Error(`Corner payout list: ${error.message}`);
  return data.length === 1;
}

async function releaseList() {
  const { error } = await requireServiceClient()
    .from("customers_corner_settings")
    .update({ payout_list_sent_on: null })
    .eq("id", 1);
  if (error) console.error("[customers-corner] could not release the payout list", error.message);
}

async function sendOwnerPayoutList(now: Date): Promise<"sent" | "nobody" | "not_due" | "failed"> {
  const date = payoutListDate(now);
  if (!date || process.env.VERCEL_ENV === "preview" || !(await claimList(date))) return "not_due";
  try {
    const payable = (await ownersWithBalances()).filter(isPayable);
    if (payable.length === 0) return "nobody";
    const total = payable.reduce((sum, { balance }) => sum + balance.ready, 0);
    const people = payable.length === 1 ? "1 design owner" : `${payable.length} design owners`;
    const sent = await sendAdminAlert({
      subject: `${isStripeTestMode() ? "Test: " : ""}Pay ${people} this month: ${formatCents(total)}`,
      link: { label: "Open payouts", path: OWNER_PAYOUTS_PATH },
      lines: [
        ...payable.map(({ owner, balance }) => [ownerName(owner), formatCents(balance.ready)] as [string, string]),
        ["Next step", "Check each owner's sales, send the money in PayPal, then mark the payout as paid."],
      ],
    });
    if (sent) return "sent";
  } catch (error) {
    await releaseList();
    throw error;
  }
  await releaseList();
  return "failed";
}

export async function sweepOwnerCommission(now = new Date()) {
  const settled = await settleDueCornerCommissions();
  const credits = await settleDueCredits();
  return {
    settled,
    credits,
    readyEmails: await sendReadyEmails(),
    emailsRetried: await retryOwnerEmails(),
    payoutList: await sendOwnerPayoutList(now),
  };
}
