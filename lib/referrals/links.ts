import { randomInt } from "node:crypto";
import { siteUrl } from "@/lib/email/layout";
import { isStripeTestMode } from "@/lib/stripe/client";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Tables } from "@/types/supabase";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const LENGTH = 8;
const VALID = new RegExp(`^[${ALPHABET}]{${LENGTH}}$`);

export interface ReferralCredit {
  id: string;
  last4: string;
  available: number;
  expiresAt: string;
}

interface ReferralSummary {
  url: string;
  waiting: number;
  earned: number;
  credits: ReferralCredit[];
}

function newLinkCode() {
  return Array.from({ length: LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
}

async function linkCodeFor(email: string): Promise<string | null> {
  const { data, error } = await requireServiceClient().rpc("referral_link_code", {
    p_email: email,
    p_new_code: newLinkCode(),
    p_test_mode: isStripeTestMode(),
  });
  if (error) throw new Error(`Referral link: ${error.message}`);
  return data;
}

function linkUrl(code: string) {
  return `${siteUrl()}/r/${code}`;
}

export async function referralUrlFor(email: string): Promise<string | null> {
  const code = await linkCodeFor(email);
  return code && linkUrl(code);
}

export async function findReferralLink(input: unknown): Promise<Tables<"referral_links"> | null> {
  const code = typeof input === "string" ? input.trim().toUpperCase() : "";
  if (!VALID.test(code)) return null;
  const { data, error } = await requireServiceClient()
    .from("referral_links")
    .select("*")
    .eq("code", code)
    .not("email", "is", null)
    .maybeSingle();
  if (error) throw new Error(`Referral link lookup: ${error.message}`);
  return data;
}

export async function referralSummaryFor(email: string): Promise<ReferralSummary | null> {
  const code = await linkCodeFor(email);
  if (!code) return null;
  const db = requireServiceClient();
  const link = await db.from("referral_links").select("id").eq("code", code).single();
  if (link.error) throw new Error(`Referral link lookup: ${link.error.message}`);
  const referrals = await db
    .from("referrals")
    .select("status, gift_card_id")
    .eq("link_id", link.data.id)
    .eq("test_mode", isStripeTestMode())
    .in("status", ["pending", "review", "released"]);
  if (referrals.error) throw new Error(`Referrals: ${referrals.error.message}`);
  const rows = referrals.data as Pick<Tables<"referrals">, "status" | "gift_card_id">[];
  const cardIds = rows.flatMap((row) => (row.gift_card_id ? [row.gift_card_id] : []));
  return {
    url: linkUrl(code),
    waiting: rows.length - cardIds.length,
    earned: cardIds.length,
    credits: cardIds.length > 0 ? await spendableCredits(cardIds) : [],
  };
}

async function spendableCredits(cardIds: string[]): Promise<ReferralCredit[]> {
  const { data, error } = await requireServiceClient()
    .from("gift_cards")
    .select("id, code_last4, balance, held, expires_at")
    .in("id", cardIds)
    .eq("status", "active")
    .gt("expires_at", new Date().toISOString())
    .order("expires_at", { ascending: true });
  if (error) throw new Error(`Referral credit: ${error.message}`);
  return (data as Tables<"gift_cards">[])
    .map((card) => ({
      id: card.id,
      last4: card.code_last4,
      available: card.balance - card.held,
      expiresAt: card.expires_at as string,
    }))
    .filter((card) => card.available > 0);
}
