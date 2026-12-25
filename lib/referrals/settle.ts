import { formatPrice } from "@/lib/email/layout";
import { sendAdminAlert } from "@/lib/email/sendAdminAlert";
import { renderReferralRewardEmail } from "@/lib/email/templates/referralEmails";
import { readGiftCardCode } from "@/lib/giftCards/balance";
import {
  encryptGiftCardCode,
  generateGiftCardCode,
  hashGiftCardCode,
} from "@/lib/giftCards/codes";
import { sendMarketingEmail } from "@/lib/marketing/sendMarketingEmail";
import { isMarketingSuppressed } from "@/lib/marketing/suppression";
import { hasUnsubscribeSecret, unsubscribePageUrl } from "@/lib/marketing/unsubscribeToken";
import { captureServerError } from "@/lib/observability/server";
import { isStripeTestMode } from "@/lib/stripe/client";
import { requireServiceClient } from "@/lib/supabase/storage";
import { REFERRAL_CREDIT } from "./terms";

const SKIPPED = "skipped:";
const RETRY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const RETRY_LIMIT = 20;

interface Settlement {
  id: string;
  from: string;
  to: string;
  reason: string | null;
  spent: number | null;
  held: number;
}

async function recordRewardEmail(id: string, error: string | null) {
  const now = new Date().toISOString();
  const saved = await requireServiceClient()
    .from("referrals")
    .update({ reward_email_error: error, ...(error ? {} : { reward_email_sent_at: now }), updated_at: now })
    .eq("id", id);
  if (saved.error) throw new Error(`Referral reward email: ${saved.error.message}`);
}

async function sendReward(id: string) {
  const db = requireServiceClient();
  const { data: row, error } = await db.from("referrals").select("*").eq("id", id).single();
  if (error) throw new Error(`Referral lookup: ${error.message}`);
  if (row.status !== "released" || row.reward_email_sent_at) return;
  const [link, card] = await Promise.all([
    db.from("referral_links").select("email").eq("id", row.link_id).single(),
    db.from("gift_cards").select("*").eq("id", row.gift_card_id).single(),
  ]);
  if (link.error) throw new Error(`Referral link lookup: ${link.error.message}`);
  if (card.error) throw new Error(`Referral credit lookup: ${card.error.message}`);
  const email: string | null = link.data.email;
  const suppressed = email ? await isMarketingSuppressed(email) : "no email";
  if (!email || suppressed) return recordRewardEmail(id, `${SKIPPED} ${suppressed}`);
  if (!hasUnsubscribeSecret()) throw new Error("MARKETING_UNSUBSCRIBE_SECRET is not set");

  const sent = await sendMarketingEmail({
    to: email,
    ...renderReferralRewardEmail({
      code: readGiftCardCode(card.data),
      amount: card.data.initial_amount,
      expiresAt: new Date(card.data.expires_at),
      unsubscribeUrl: unsubscribePageUrl(email),
    }),
    idempotencyKey: `referral-reward/${id}`,
  });
  await recordRewardEmail(id, sent.error && sent.error.slice(0, 2000));
}

async function followUp(orderId: string, settled: Settlement) {
  if (settled.from === settled.to) return;
  if (settled.to === "released") {
    await sendReward(settled.id);
  } else if (settled.to === "review") {
    await sendAdminAlert({
      subject: "A referral needs your review",
      orderId,
      lines: [
        ["Why", "The friend's order goes to the same address as the person who referred them."],
        ["Next step", `Approve or reject the ${REFERRAL_CREDIT} credit in Admin, under Referrals.`],
      ],
    });
  } else if (settled.from === "released" && (settled.spent ?? 0) + settled.held > 0) {
    await sendAdminAlert({
      subject: "Referral credit was used before the friend's order was refunded",
      orderId,
      lines: [
        ["Already spent", formatPrice(settled.spent ?? 0)],
        ["In an open checkout", settled.held > 0 ? formatPrice(settled.held) : null],
        ["What happened", "The unspent credit was frozen. The spent part was not taken back."],
      ],
    });
  }
}

export async function settleReferral(orderId: string): Promise<Settlement | null> {
  const code = generateGiftCardCode();
  const { data, error } = await requireServiceClient().rpc("settle_referral", {
    p_order_id: orderId,
    p_code_hash: hashGiftCardCode(code),
    p_code_encrypted: encryptGiftCardCode(code),
    p_code_last4: code.slice(-4),
  });
  if (error) throw new Error(`Referral settlement: ${error.message}`);
  const settled = data as Settlement | null;
  if (settled) await followUp(orderId, settled);
  return settled;
}

export async function settleReferralSafely(orderId: string): Promise<void> {
  await settleReferral(orderId).catch(async (error) => {
    console.error("[referrals] settle failed", orderId, error instanceof Error ? error.message : error);
    await captureServerError(error, "referrals", { step: "settle", orderId });
  });
}

export async function sweepReferrals() {
  const db = requireServiceClient();
  const due = await db.rpc("referral_orders_to_settle", { p_test_mode: isStripeTestMode() });
  if (due.error) throw new Error(`Referral sweep: ${due.error.message}`);
  const orderIds = due.data as string[];
  for (const orderId of orderIds) await settleReferralSafely(orderId);

  const unsent = await db
    .from("referrals")
    .select("id, reward_email_error")
    .eq("status", "released")
    .eq("test_mode", isStripeTestMode())
    .is("reward_email_sent_at", null)
    .gt("released_at", new Date(Date.now() - RETRY_WINDOW_MS).toISOString())
    .order("released_at", { ascending: false })
    .limit(RETRY_LIMIT);
  if (unsent.error) throw new Error(`Referral reward emails: ${unsent.error.message}`);
  const retry = (unsent.data as { id: string; reward_email_error: string | null }[]).filter(
    (row) => !row.reward_email_error?.startsWith(SKIPPED)
  );
  for (const { id } of retry) {
    await sendReward(id).catch((error) => captureServerError(error, "referrals", { step: "reward_email", id }));
  }
  return { settled: orderIds.length, emailsRetried: retry.length };
}
