import { createHash, randomBytes } from "node:crypto";
import { siteUrl } from "@/lib/email/layout";
import { isStripeTestMode } from "@/lib/stripe/client";
import { requireServiceClient } from "@/lib/supabase/storage";
import { settleOwnerCreditSafely } from "./commission";
import { sendOwnerPaypalChanged, sendOwnerPaypalConfirmation } from "./ownerEmails";
import { getOwner, ownerForEmail } from "./owners";
import { OWNER_PAYPAL_LINK_DAYS, OWNER_PAYPAL_PATH } from "./terms";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

type PayoutChoice = { method: "credit" } | { method: "paypal"; paypalEmail: string };
type PayoutChoiceResult = "saved" | "confirm" | "not_sent" | "unknown";

export async function choosePayout(email: string, choice: PayoutChoice): Promise<PayoutChoiceResult> {
  const found = await ownerForEmail(email);
  if (!found) return "unknown";
  const token = randomBytes(32).toString("base64url");
  const { data, error } = await requireServiceClient().rpc("set_corner_payout_method", {
    p_customer_id: found.customerId,
    p_test_mode: isStripeTestMode(),
    p_method: choice.method,
    ...(choice.method === "paypal" && {
      p_paypal_email: choice.paypalEmail,
      p_token_hash: hashToken(token),
      p_expires_at: new Date(Date.now() + OWNER_PAYPAL_LINK_DAYS * DAY_MS).toISOString(),
    }),
  });
  if (error) throw new Error(`Corner payout choice: ${error.message}`);
  if (data === "confirm" && choice.method === "paypal") {
    const sent = await sendOwnerPaypalConfirmation(email, {
      paypalEmail: choice.paypalEmail,
      url: `${siteUrl()}${OWNER_PAYPAL_PATH}?t=${token}`,
    });
    return sent ? "confirm" : "not_sent";
  }
  if (choice.method === "credit") {
    const saved = await ownerForEmail(email);
    if (saved?.owner) await settleOwnerCreditSafely(saved.owner.id);
  }
  return "saved";
}

export async function findOwnerPaypalChange(token: unknown): Promise<string | null> {
  if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) return null;
  const { data, error } = await requireServiceClient()
    .from("customers_corner_owners")
    .select("new_paypal_email")
    .eq("new_paypal_token_hash", hashToken(token))
    .gt("new_paypal_expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw new Error(`Corner PayPal lookup: ${error.message}`);
  return data?.new_paypal_email ?? null;
}

export async function confirmOwnerPaypal(token: unknown): Promise<boolean> {
  if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) return false;
  const { data, error } = await requireServiceClient().rpc("confirm_corner_paypal", { p_token_hash: hashToken(token) });
  if (error) throw new Error(`Corner PayPal: ${error.message}`);
  if (!data) return false;
  const owner = await getOwner(data);
  if (owner) await sendOwnerPaypalChanged(owner);
  return true;
}
