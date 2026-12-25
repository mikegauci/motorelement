import { renderReferralOfferEmail } from "@/lib/email/templates/referralEmails";
import { sendMarketingEmail } from "@/lib/marketing/sendMarketingEmail";
import { isMarketingSuppressed, normalizeEmail } from "@/lib/marketing/suppression";
import { hasUnsubscribeSecret, unsubscribePageUrl } from "@/lib/marketing/unsubscribeToken";
import { getStripe, isStripeTestMode } from "@/lib/stripe/client";
import { createReferralCode } from "@/lib/stripe/referralCode";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Tables } from "@/types/supabase";

type ReferralRow = Tables<"referrals">;
type OfferOutcome = "sent" | "ineligible" | "failed";

const UNDELIVERABLE = ["bounced", "complained", "anonymised"];

async function loadReferral(id: string): Promise<ReferralRow> {
  const { data, error } = await requireServiceClient().from("referrals").select("*").eq("id", id).single();
  if (error) throw new Error(`Referral lookup: ${error.message}`);
  return data;
}

async function withCode(row: ReferralRow): Promise<ReferralRow> {
  if (row.promotion_code) return row;
  const code = await createReferralCode(row.id);
  const { data, error } = await requireServiceClient()
    .from("referrals")
    .update({
      promotion_code_id: code.id,
      promotion_code: code.code,
      code_expires_at: code.expiresAt.toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", row.id)
    .is("promotion_code", null)
    .select("*");
  if (!error && data.length === 1) return data[0];
  await getStripe().promotionCodes.update(code.id, { active: false });
  if (error) throw new Error(`Referral code: ${error.message}`);
  return loadReferral(row.id);
}

async function emailOffer(row: ReferralRow): Promise<OfferOutcome> {
  if (!row.friend_email || !row.promotion_code || !row.code_expires_at) return "failed";
  const { error } = await sendMarketingEmail({
    to: row.friend_email,
    ...renderReferralOfferEmail({
      code: row.promotion_code,
      expiresAt: new Date(row.code_expires_at),
      unsubscribeUrl: unsubscribePageUrl(row.friend_email),
    }),
    idempotencyKey: `referral-offer/${row.promotion_code}/${row.code_sent_at ?? "first"}`,
  });
  if (error) return "failed";
  const now = new Date().toISOString();
  const saved = await requireServiceClient()
    .from("referrals")
    .update({ code_sent_at: now, updated_at: now })
    .eq("id", row.id);
  if (saved.error) console.error("[referrals] could not record the code email", saved.error.message);
  return "sent";
}

async function canEmail(email: string) {
  if (!hasUnsubscribeSecret()) throw new Error("MARKETING_UNSUBSCRIBE_SECRET is not set");
  const suppressed = await isMarketingSuppressed(email);
  return suppressed === null || !UNDELIVERABLE.includes(suppressed);
}

export async function claimReferralOffer(linkId: string, email: string): Promise<OfferOutcome> {
  if (!(await canEmail(email))) return "ineligible";
  const { data: id, error } = await requireServiceClient().rpc("claim_referral", {
    p_link_id: linkId,
    p_email: email,
    p_test_mode: isStripeTestMode(),
  });
  if (error) throw new Error(`Referral claim: ${error.message}`);
  if (!id) return "ineligible";
  return emailOffer(await withCode(await loadReferral(id)));
}

async function openOffer(email: string): Promise<ReferralRow | null> {
  const { data, error } = await requireServiceClient()
    .from("referrals")
    .select("*")
    .eq("friend_email", normalizeEmail(email))
    .eq("test_mode", isStripeTestMode())
    .eq("status", "invited")
    .gt("code_expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw new Error(`Referral offer lookup: ${error.message}`);
  return data;
}

export async function hasReferralOffer(email: string) {
  return (await openOffer(email)) !== null;
}

export async function resendReferralOffer(email: string): Promise<OfferOutcome | null> {
  const row = await openOffer(email);
  if (!row) return null;
  return (await canEmail(email)) ? emailOffer(row) : "ineligible";
}

export async function referralCodeEmail(promotionCodeId: string): Promise<string | null> {
  const { data, error } = await requireServiceClient().rpc("referral_code_email", {
    p_promotion_code_id: promotionCodeId,
  });
  if (error) throw new Error(`Referral code lookup: ${error.message}`);
  return data;
}

export async function referralCodeProblem(promotionCodeId: string, email: string): Promise<string | null> {
  const owner = await referralCodeEmail(promotionCodeId);
  if (!owner) return "This code is for a first order and can't be used any more.";
  const { data: same, error } = await requireServiceClient().rpc("same_inbox", { p_a: owner, p_b: email });
  if (error) throw new Error(`Referral code owner: ${error.message}`);
  return same ? null : "This code was sent to a different email. Enter the email that received it.";
}
