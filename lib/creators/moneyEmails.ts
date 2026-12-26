import {
  renderCreatorCommissionEmail,
  renderCreatorPaypalChangedEmail,
  renderCreatorPaypalConfirmEmail,
  renderCreatorPayoutEmail,
} from "@/lib/email/templates/creatorEmails";
import { isStripeTestMode } from "@/lib/stripe/client";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Tables } from "@/types/supabase";
import { creatorBalance } from "./balances";
import { creatorDashboardUrl, creatorUrl, getCreator } from "./creators";
import { deliverCreatorEmail, NO_ADDRESS, UNDELIVERABLE } from "./emails";

const RETRY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const RETRY_LIMIT = 20;

type EmailedTable = "creator_commissions" | "creator_payouts";

async function recordEmail(table: EmailedTable, id: string, problem: string | null) {
  const { error } = await requireServiceClient()
    .from(table)
    .update(problem ? { email_error: problem.slice(0, 2000) } : { email_sent_at: new Date().toISOString(), email_error: null })
    .eq("id", id);
  if (error) console.error("[creators] could not record the email", error.message);
  return problem === null;
}

export async function sendCommissionEmail(commission: Tables<"creator_commissions">): Promise<boolean> {
  if (commission.email_sent_at || commission.amount === 0) return false;
  const creator = await getCreator(commission.creator_id);
  const balance = creator && (await creatorBalance(creator));
  const problem = creator?.email && balance
    ? await deliverCreatorEmail(
        creator.email,
        renderCreatorCommissionEmail({
          name: creator.name,
          amount: commission.amount,
          pending: balance.pending,
          ready: Math.max(0, balance.ready),
          url: creator.status === "approved" ? creatorUrl(creator.code) : null,
          dashboardUrl: creatorDashboardUrl(),
        }),
        `creator-commission/${commission.id}`
      )
    : NO_ADDRESS;
  return recordEmail("creator_commissions", commission.id, problem);
}

export async function sendPayoutEmail(payout: Tables<"creator_payouts">): Promise<boolean> {
  if (payout.status !== "paid" || payout.email_sent_at) return false;
  const creator = await getCreator(payout.creator_id);
  const problem =
    creator?.email && payout.paypal_email
      ? await deliverCreatorEmail(
          creator.email,
          renderCreatorPayoutEmail({
            name: creator.name,
            amount: payout.amount,
            paypalEmail: payout.paypal_email,
            dashboardUrl: creatorDashboardUrl(),
          }),
          `creator-payout/${payout.id}`
        )
      : NO_ADDRESS;
  return recordEmail("creator_payouts", payout.id, problem);
}

export async function sendPaypalConfirmationEmail(
  to: string,
  details: { name: string; paypalEmail: string; url: string }
): Promise<boolean> {
  return (await deliverCreatorEmail(to, renderCreatorPaypalConfirmEmail(details))) === null;
}

export async function sendPaypalChangedEmail(to: string, details: { name: string; paypalEmail: string }) {
  await deliverCreatorEmail(to, renderCreatorPaypalChangedEmail(details));
}

const retryable = (row: { email_error: string | null }) => ![NO_ADDRESS, UNDELIVERABLE].includes(row.email_error ?? "");

export async function retryMoneyEmails(): Promise<number> {
  const db = requireServiceClient();
  const since = new Date(Date.now() - RETRY_WINDOW_MS).toISOString();
  const [commissions, payouts] = await Promise.all([
    db
      .from("creator_commissions")
      .select("*")
      .eq("test_mode", isStripeTestMode())
      .is("email_sent_at", null)
      .gt("amount", 0)
      .gt("created_at", since)
      .order("created_at", { ascending: true })
      .limit(RETRY_LIMIT),
    db
      .from("creator_payouts")
      .select("*")
      .eq("test_mode", isStripeTestMode())
      .eq("status", "paid")
      .is("email_sent_at", null)
      .gt("paid_at", since)
      .order("paid_at", { ascending: true })
      .limit(RETRY_LIMIT),
  ]);
  if (commissions.error) throw new Error(`Commission emails: ${commissions.error.message}`);
  if (payouts.error) throw new Error(`Payout emails: ${payouts.error.message}`);
  const unsentCommissions = commissions.data.filter(retryable);
  const unsentPayouts = payouts.data.filter(retryable);
  for (const commission of unsentCommissions) await sendCommissionEmail(commission);
  for (const payout of unsentPayouts) await sendPayoutEmail(payout);
  return unsentCommissions.length + unsentPayouts.length;
}
