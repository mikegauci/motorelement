import { requireServiceClient } from "@/lib/supabase/storage";
import { createFirstOrderCode } from "@/lib/stripe/firstOrderCode";
import { addSignupContact, sendFirstOrderCode } from "@/lib/email/sendFirstOrderCode";
import {
  addCustomerEvent,
  setMarketingConsent,
  upsertCustomerByEmail,
} from "@/lib/supabase/queries/customers";
import { liftMarketingSuppression } from "@/lib/marketing/suppression";
import { resendReferralOffer } from "@/lib/referrals/offers";

const STALE_PENDING_MS = 10 * 60 * 1000;

type SignupOutcome = "sent" | "already_sent" | "in_progress" | "customer" | "failed";

interface SignupRow {
  id: string;
  status: string;
  updated_at: string;
  attempts: number;
  promotion_code_id: string | null;
  promotion_code: string | null;
  expires_at: string | null;
}

const ROW_COLUMNS = "id, status, updated_at, attempts, promotion_code_id, promotion_code, expires_at";

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export async function hasPaidWebOrder(email: string) {
  const supabase = requireServiceClient();
  const { data, error } = await supabase
    .from("orders")
    .select("id")
    .ilike("customer_email", email.replace(/[\\%_]/g, (match) => `\\${match}`))
    .neq("channel", "etsy")
    .not("paid_at", "is", null)
    .limit(1);
  if (error) throw new Error(`hasPaidWebOrder: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

async function claimSignup(
  email: string,
  ipHash: string | null
): Promise<{ row: SignupRow } | { outcome: SignupOutcome }> {
  const supabase = requireServiceClient();
  const { data: inserted, error: insertError } = await supabase
    .from("first_order_signups")
    .upsert({ email, ip_hash: ipHash }, { onConflict: "email", ignoreDuplicates: true })
    .select(ROW_COLUMNS);
  if (insertError) throw new Error(`claimSignup: ${insertError.message}`);
  if (inserted && inserted.length > 0) return { row: inserted[0] };

  const { data: existing, error: selectError } = await supabase
    .from("first_order_signups")
    .select(ROW_COLUMNS)
    .eq("email", email)
    .single();
  if (selectError) throw new Error(`claimSignup: ${selectError.message}`);
  if (existing.status === "sent") return { outcome: "already_sent" };
  if (existing.status === "ineligible") return { outcome: "customer" };

  const staleBefore = new Date(Date.now() - STALE_PENDING_MS).toISOString();
  const retryable =
    existing.status === "failed" || (existing.status === "pending" && existing.updated_at < staleBefore);
  if (!retryable) return { outcome: "in_progress" };

  const { data: reclaimed, error: reclaimError } = await supabase
    .from("first_order_signups")
    .update({
      status: "pending",
      error: null,
      attempts: existing.attempts + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("id", existing.id)
    .eq("updated_at", existing.updated_at)
    .select(ROW_COLUMNS);
  if (reclaimError) throw new Error(`claimSignup: ${reclaimError.message}`);
  return reclaimed && reclaimed.length > 0 ? { row: reclaimed[0] } : { outcome: "in_progress" };
}

async function updateSignup(id: string, values: Record<string, string | null>) {
  const { error } = await requireServiceClient()
    .from("first_order_signups")
    .update({ ...values, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) console.error("[first-order] signup update failed", id, error.message);
}

async function recordMarketingConsent(email: string, signupId: string | null) {
  const { data: customer, error } = await upsertCustomerByEmail({ email, name: null });
  if (error || !customer) {
    console.error("[first-order] customer upsert failed", error);
    return null;
  }
  await liftMarketingSuppression(email, "first_order_popup");
  const { data: consent } = await setMarketingConsent(customer.id, true, "newsletter");
  if (consent?.changed) {
    await addCustomerEvent({
      customerId: customer.id,
      type: "consent_granted",
      message: "Opted in to marketing emails via the first-order popup",
      data: { source: "first_order_popup", signupId },
    });
  }
  return customer.id;
}

function liveCode(row: SignupRow) {
  if (!row.promotion_code_id || !row.promotion_code || !row.expires_at) return null;
  const expiresAt = new Date(row.expires_at);
  if (expiresAt.getTime() <= Date.now()) return null;
  return { id: row.promotion_code_id, code: row.promotion_code, expiresAt };
}

export async function processFirstOrderSignup(
  email: string,
  ipHash: string | null
): Promise<SignupOutcome> {
  if (await hasPaidWebOrder(email)) {
    await requireServiceClient()
      .from("first_order_signups")
      .upsert({ email, ip_hash: ipHash, status: "ineligible" }, { onConflict: "email", ignoreDuplicates: true });
    return "customer";
  }

  const referralOffer = await resendReferralOffer(email);
  if (referralOffer) {
    await addSignupContact(email).catch((error) =>
      console.error("[first-order] resend contact failed", errorMessage(error))
    );
    await recordMarketingConsent(email, null);
    return referralOffer === "failed" ? "failed" : "sent";
  }

  const claim = await claimSignup(email, ipHash);
  if ("outcome" in claim) return claim.outcome;
  const { row } = claim;

  let code = liveCode(row);
  if (!code) {
    try {
      code = await createFirstOrderCode({ signupId: row.id });
    } catch (error) {
      console.error("[first-order] promotion code failed", errorMessage(error));
      await updateSignup(row.id, { status: "failed", error: `stripe: ${errorMessage(error)}` });
      return "failed";
    }
    await updateSignup(row.id, {
      promotion_code_id: code.id,
      promotion_code: code.code,
      expires_at: code.expiresAt.toISOString(),
    });
  }

  let contactId: string | null = null;
  try {
    contactId = await addSignupContact(email);
  } catch (error) {
    console.error("[first-order] resend contact failed", errorMessage(error));
  }

  const customerId = await recordMarketingConsent(email, row.id);

  const sent = await sendFirstOrderCode({ to: email, code: code.code, expiresAt: code.expiresAt });
  if (sent.error) {
    console.error("[first-order] email failed", sent.error);
    await updateSignup(row.id, {
      status: "failed",
      error: `email: ${sent.error}`,
      customer_id: customerId,
      ...(contactId && { resend_contact_id: contactId }),
    });
    return "failed";
  }

  await updateSignup(row.id, {
    status: "sent",
    error: null,
    resend_email_id: sent.id,
    customer_id: customerId,
    ...(contactId && { resend_contact_id: contactId }),
  });
  if (customerId) {
    await addCustomerEvent({
      customerId,
      type: "first_order_code_sent",
      message: `Emailed first-order code ${code.code}`,
      data: { signupId: row.id, code: code.code, expiresAt: code.expiresAt.toISOString() },
    });
  }
  return "sent";
}
