import { emailFrom, emailReplyTo, siteUrl } from "@/lib/email/layout";
import { getResend, reportEmailFailure } from "@/lib/email/resend";
import { sendAdminAlert } from "@/lib/email/sendAdminAlert";
import {
  renderOwnerPaypalChangedEmail,
  renderOwnerPaypalConfirmEmail,
  renderOwnerPayoutEmail,
  renderOwnerReadyEmail,
  renderOwnerSaleEmail,
} from "@/lib/email/templates/cornerOwnerEmails";
import { isMarketingSuppressed } from "@/lib/marketing/suppression";
import { captureServerError } from "@/lib/observability/server";
import { formatCents } from "@/lib/shop/upsells";
import { isStripeTestMode } from "@/lib/stripe/client";
import { allRows } from "@/lib/supabase/pages";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Tables, TablesUpdate } from "@/types/supabase";
import { carName } from "./brands";
import { getOwner, ownerBalance, ownerCredit, type OwnerCommission, type OwnerPayout, type OwnerPerson } from "./owners";
import { OWNER_MINIMUM_PAYOUT_CENTS, OWNER_PAYOUTS_PATH } from "./terms";

const NO_ADDRESS = "There is no address to send to";
const BLOCKED = "This address can't receive email";
const STOPS_ACCOUNT_EMAIL = ["bounced", "complained", "anonymised", "admin"];
const DAY_MS = 24 * 60 * 60 * 1000;
const RETRY_DAYS = 7;
const READY_WINDOW_DAYS = 45;
const READY_GAP_DAYS = 7;
const RETRY_LIMIT = 20;

type Email = { subject: string; html: string; text: string };

const accountUrl = () => `${siteUrl()}/account#corner`;
const retryable = (row: { email_error: string | null }) => ![NO_ADDRESS, BLOCKED].includes(row.email_error ?? "");
const firstName = (owner: OwnerPerson) => owner.customers?.name?.trim().split(/\s+/)[0] || "there";
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString();

async function deliver(to: string | null | undefined, email: Email, idempotencyKey?: string): Promise<string | null> {
  if (!to) return NO_ADDRESS;
  try {
    if (STOPS_ACCOUNT_EMAIL.includes((await isMarketingSuppressed(to)) ?? "")) return BLOCKED;
    const { error } = await getResend().emails.send(
      { from: emailFrom(), to, replyTo: emailReplyTo(), ...email },
      idempotencyKey ? { idempotencyKey } : undefined
    );
    if (!error) return null;
    await reportEmailFailure("corner_owner", error);
    return error.message;
  } catch (failure) {
    await reportEmailFailure("corner_owner", failure);
    return failure instanceof Error ? failure.message : String(failure);
  }
}

async function recordCommissions(ids: string[], update: TablesUpdate<"customers_corner_commissions">) {
  const { error } = await requireServiceClient().from("customers_corner_commissions").update(update).in("id", ids);
  if (error) throw new Error(`Corner commission email: ${error.message}`);
}

const outcome = (problem: string | null, column: "sale_email_sent_at" | "ready_email_sent_at") =>
  problem ? { email_error: problem.slice(0, 2000) } : { [column]: new Date().toISOString(), email_error: null };

async function designName(commission: OwnerCommission): Promise<string> {
  if (!commission.listing_id) return "Your design";
  const { data, error } = await requireServiceClient()
    .from("customers_corner_listings")
    .select("brand,model,year")
    .eq("id", commission.listing_id)
    .maybeSingle();
  if (error) throw new Error(`Corner design: ${error.message}`);
  return data ? carName(data) : "Your design";
}

async function sendSaleEmail(commission: OwnerCommission) {
  const owner = await getOwner(commission.owner_id);
  if (!owner) return;
  const problem = await deliver(
    owner.customers?.email,
    renderOwnerSaleEmail({
      name: firstName(owner),
      design: await designName(commission),
      quantity: commission.quantity,
      amount: commission.amount,
      chosen: owner.payout_method !== null,
      accountUrl: accountUrl(),
    }),
    `corner-sale/${commission.id}`
  );
  await recordCommissions([commission.id], outcome(problem, "sale_email_sent_at"));
}

export async function sendSaleEmails(commissions: OwnerCommission[]) {
  for (const commission of commissions) {
    if (commission.sale_email_sent_at || commission.status !== "ok" || commission.on_hold || commission.amount === 0) continue;
    if (!retryable(commission)) continue;
    await sendSaleEmail(commission).catch((error) =>
      captureServerError(error, "customers_corner", { step: "sale_email", id: commission.id })
    );
  }
}

export async function alertSalesInReview(commissions: OwnerCommission[]) {
  const waiting = commissions.filter((row) => row.status === "review" && !row.review_alert_sent_at);
  if (waiting.length === 0) return;
  const sent = await sendAdminAlert({
    subject: "A Customer's Corner sale needs your review",
    orderId: waiting[0].order_id,
    lines: [
      ["Why", "The order goes to an address the design's owner has used, so it may be their own order."],
      ["Commission", formatCents(waiting.reduce((sum, row) => sum + row.amount, 0))],
      ["Next step", `Approve or reject it at ${siteUrl()}${OWNER_PAYOUTS_PATH}/${waiting[0].owner_id}`],
    ],
  });
  if (sent) await recordCommissions(waiting.map(({ id }) => id), { review_alert_sent_at: new Date().toISOString() });
}

async function sendReadyEmail(ownerId: string, rows: OwnerCommission[]) {
  const owner = await getOwner(ownerId);
  if (!owner) return;
  const [balance, credit] = await Promise.all([ownerBalance(owner), ownerCredit(owner)]);
  const asCredit = owner.payout_method === "credit";
  if (asCredit ? balance.ready > 0 || !credit : balance.ready <= 0) return;
  const problem = await deliver(
    owner.customers?.email,
    renderOwnerReadyEmail({
      name: firstName(owner),
      method: owner.payout_method as "paypal" | "credit" | null,
      amount: asCredit ? credit!.available : balance.ready,
      enough: balance.ready >= OWNER_MINIMUM_PAYOUT_CENTS,
      accountUrl: accountUrl(),
    }),
    `corner-ready/${rows[0].id}`
  );
  await recordCommissions(rows.map(({ id }) => id), outcome(problem, "ready_email_sent_at"));
}

async function emailedLately(ownerId: string): Promise<boolean> {
  const { data, error } = await requireServiceClient()
    .from("customers_corner_commissions")
    .select("id")
    .eq("owner_id", ownerId)
    .gt("ready_email_sent_at", daysAgo(READY_GAP_DAYS))
    .limit(1);
  if (error) throw new Error(`Corner ready emails: ${error.message}`);
  return data.length > 0;
}

export async function sendReadyEmails(): Promise<number> {
  const rows = await allRows<OwnerCommission>("Corner ready emails", (from, to) => requireServiceClient()
    .from("customers_corner_commissions")
    .select("*")
    .eq("test_mode", isStripeTestMode())
    .eq("status", "ok")
    .eq("on_hold", false)
    .gt("amount", 0)
    .is("ready_email_sent_at", null)
    .lte("payable_at", new Date().toISOString())
    .gt("payable_at", daysAgo(READY_WINDOW_DAYS))
    .order("payable_at").order("id").range(from, to),
    { accept: retryable });
  const byOwner = new Map<string, OwnerCommission[]>();
  for (const row of rows) byOwner.set(row.owner_id, [...(byOwner.get(row.owner_id) ?? []), row]);
  for (const [ownerId, own] of byOwner) {
    await (async () => {
      if (!(await emailedLately(ownerId))) await sendReadyEmail(ownerId, own);
    })().catch((error) => captureServerError(error, "customers_corner", { step: "ready_email", ownerId }));
  }
  return byOwner.size;
}

export async function sendOwnerPayoutEmail(payout: OwnerPayout): Promise<boolean> {
  if (payout.method !== "paypal" || payout.status !== "paid" || payout.email_sent_at) return false;
  const owner = await getOwner(payout.owner_id);
  const problem =
    owner && payout.paypal_email
      ? await deliver(
          owner.customers?.email,
          renderOwnerPayoutEmail({
            name: firstName(owner),
            amount: payout.amount,
            paypalEmail: payout.paypal_email,
            accountUrl: accountUrl(),
          }),
          `corner-payout/${payout.id}`
        )
      : NO_ADDRESS;
  const { error } = await requireServiceClient()
    .from("customers_corner_payouts")
    .update(problem ? { email_error: problem.slice(0, 2000) } : { email_sent_at: new Date().toISOString(), email_error: null })
    .eq("id", payout.id);
  if (error) console.error("[customers-corner] could not record the payout email", error.message);
  return problem === null;
}

export async function sendOwnerPaypalConfirmation(to: string, details: { paypalEmail: string; url: string }): Promise<boolean> {
  return (await deliver(to, renderOwnerPaypalConfirmEmail(details))) === null;
}

export async function sendOwnerPaypalChanged(owner: OwnerPerson) {
  if (owner.paypal_email) await deliver(owner.customers?.email, renderOwnerPaypalChangedEmail({ paypalEmail: owner.paypal_email }));
}

export async function retryOwnerEmails(): Promise<number> {
  const db = requireServiceClient();
  const since = daysAgo(RETRY_DAYS);
  const [sales, reviews, payouts] = await Promise.all([
    allRows<OwnerCommission>("Corner sale emails", (from, to) => db
      .from("customers_corner_commissions")
      .select("*")
      .eq("test_mode", isStripeTestMode())
      .eq("status", "ok")
      .eq("on_hold", false)
      .gt("amount", 0)
      .is("sale_email_sent_at", null)
      .gt("created_at", since)
      .order("created_at").order("id").range(from, to),
      { accept: retryable, limit: RETRY_LIMIT }),
    allRows<OwnerCommission>("Corner reviews", (from, to) => db
      .from("customers_corner_commissions")
      .select("*")
      .eq("test_mode", isStripeTestMode())
      .eq("status", "review")
      .is("review_alert_sent_at", null)
      .gt("created_at", since)
      .order("created_at").order("id").range(from, to),
      { limit: RETRY_LIMIT }),
    allRows<Tables<"customers_corner_payouts">>("Corner payout emails", (from, to) => db
      .from("customers_corner_payouts")
      .select("*")
      .eq("test_mode", isStripeTestMode())
      .eq("method", "paypal")
      .eq("status", "paid")
      .is("email_sent_at", null)
      .gt("paid_at", since)
      .order("paid_at").order("id").range(from, to),
      { accept: retryable, limit: RETRY_LIMIT }),
  ]);
  await sendSaleEmails(sales);
  for (const review of reviews) await alertSalesInReview([review]);
  for (const payout of payouts) await sendOwnerPayoutEmail(payout);
  return sales.length + reviews.length + payouts.length;
}
