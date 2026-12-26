import { createHash, randomBytes } from "node:crypto";
import { siteUrl } from "@/lib/email/layout";
import { isStripeTestMode } from "@/lib/stripe/client";
import { requireServiceClient } from "@/lib/supabase/storage";
import { getCreator } from "./creators";
import { sendPaypalChangedEmail, sendPaypalConfirmationEmail } from "./moneyEmails";
import { CREATOR_PAYPAL_LINK_DAYS, CREATOR_PAYPAL_PATH } from "./terms";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

type Outcome = { ok: boolean; message: string };

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function requestPaypalChange(creatorId: string, paypalEmail: string): Promise<Outcome> {
  const creator = await getCreator(creatorId);
  if (!creator?.email || !["approved", "paused"].includes(creator.status)) {
    return { ok: false, message: "PayPal details can only change for active or paused creators." };
  }
  if (creator.test_mode !== isStripeTestMode()) {
    return { ok: false, message: "This creator is from a different Stripe mode, so it can't be changed here." };
  }
  if (creator.paypal_email === paypalEmail) return { ok: false, message: "That's already their PayPal email." };

  const token = randomBytes(32).toString("base64url");
  const { error } = await requireServiceClient()
    .from("creators")
    .update({
      new_paypal_email: paypalEmail,
      new_paypal_token_hash: hashToken(token),
      new_paypal_expires_at: new Date(Date.now() + CREATOR_PAYPAL_LINK_DAYS * DAY_MS).toISOString(),
    })
    .eq("id", creator.id);
  if (error) throw new Error(`PayPal change: ${error.message}`);
  const sent = await sendPaypalConfirmationEmail(creator.email, {
    name: creator.name,
    paypalEmail,
    url: `${siteUrl()}${CREATOR_PAYPAL_PATH}?t=${token}`,
  });
  return sent
    ? { ok: true, message: `We emailed ${creator.email} a link to confirm.` }
    : { ok: false, message: "The confirmation email couldn't be sent. Try again." };
}

export async function findPaypalChange(token: unknown): Promise<string | null> {
  if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) return null;
  const { data, error } = await requireServiceClient()
    .from("creators")
    .select("new_paypal_email")
    .eq("new_paypal_token_hash", hashToken(token))
    .gt("new_paypal_expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw new Error(`PayPal change lookup: ${error.message}`);
  return data?.new_paypal_email ?? null;
}

export async function confirmPaypalChange(token: unknown): Promise<boolean> {
  if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) return false;
  const { data, error } = await requireServiceClient().rpc("confirm_creator_paypal", { p_token_hash: hashToken(token) });
  if (error) throw new Error(`PayPal change: ${error.message}`);
  if (!data) return false;
  const creator = await getCreator(data as string);
  if (creator?.email && creator.paypal_email) {
    await sendPaypalChangedEmail(creator.email, { name: creator.name, paypalEmail: creator.paypal_email });
  }
  return true;
}
