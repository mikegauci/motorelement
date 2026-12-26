import { formatPrice } from "@/lib/email/layout";
import { sendAdminAlert } from "@/lib/email/sendAdminAlert";
import { isStripeTestMode } from "@/lib/stripe/client";
import { requireServiceClient } from "@/lib/supabase/storage";
import { settleDueCommissions } from "./commission";
import { retryMoneyEmails } from "./moneyEmails";
import { listPayable } from "./payouts";

const DAY_MS = 24 * 60 * 60 * 1000;
const SEND_WINDOW_DAYS = 2;
const SEND_HOUR_UTC = 7;

export function payoutListDate(now: Date): string | null {
  const first = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const monday = first + ((8 - new Date(first).getUTCDay()) % 7) * DAY_MS;
  const start = monday + SEND_HOUR_UTC * 60 * 60 * 1000;
  const due = now.getTime() >= start && now.getTime() < monday + SEND_WINDOW_DAYS * DAY_MS;
  return due ? new Date(monday).toISOString().slice(0, 10) : null;
}

async function claimPayoutList(date: string): Promise<boolean> {
  const { data, error } = await requireServiceClient()
    .from("creator_settings")
    .update({ payout_list_sent_on: date })
    .eq("id", 1)
    .or(`payout_list_sent_on.is.null,payout_list_sent_on.lt.${date}`)
    .select("id");
  if (error) throw new Error(`Payout list: ${error.message}`);
  return data.length === 1;
}

async function releasePayoutList() {
  const { error } = await requireServiceClient().from("creator_settings").update({ payout_list_sent_on: null }).eq("id", 1);
  if (error) console.error("[creators] could not release the payout list", error.message);
}

export async function sendPayoutList(now = new Date()): Promise<"sent" | "nobody" | "not_due" | "failed"> {
  const date = payoutListDate(now);
  if (!date || process.env.VERCEL_ENV === "preview" || !(await claimPayoutList(date))) return "not_due";
  try {
    const payable = await listPayable();
    if (payable.length === 0) return "nobody";
    const total = payable.reduce((sum, { balance }) => sum + balance.ready, 0);
    const people = payable.length === 1 ? "1 creator" : `${payable.length} creators`;
    const sent = await sendAdminAlert({
      subject: `${isStripeTestMode() ? "Test: " : ""}Pay ${people} this month: ${formatPrice(total)}`,
      link: { label: "Open payouts", path: "/admin/creators/payouts" },
      lines: [
        ...payable.map(({ creator, balance }) => [`${creator.name} (${creator.code})`, formatPrice(balance.ready)] as [string, string]),
        ["Next step", "Check each creator's orders, send the money in PayPal, then mark the payout as paid."],
      ],
    });
    if (sent) return "sent";
  } catch (error) {
    await releasePayoutList();
    throw error;
  }
  await releasePayoutList();
  return "failed";
}

async function deleteOldApplications(): Promise<number> {
  const { data, error } = await requireServiceClient().rpc("delete_old_creator_applications");
  if (error) throw new Error(`Old creator applications: ${error.message}`);
  return data;
}

export async function sweepCreators() {
  const settled = await settleDueCommissions();
  const emailsRetried = await retryMoneyEmails();
  const payoutList = await sendPayoutList();
  return { settled, emailsRetried, payoutList, applicationsDeleted: await deleteOldApplications() };
}
