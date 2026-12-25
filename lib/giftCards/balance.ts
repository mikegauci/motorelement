import { ipRule, type RateLimitRule } from "@/lib/api/rateLimit";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Tables } from "@/types/supabase";
import {
  decryptGiftCardCode,
  encryptGiftCardCode,
  formatGiftCardCode,
  generateGiftCardCode,
  hashGiftCardCode,
  normaliseGiftCardCode,
} from "./codes";

export type GiftCardRow = Tables<"gift_cards">;
export type GiftCardHoldRow = Tables<"gift_card_holds">;
export type GiftCardKind = "gift_card" | "store_credit";
export type GiftCardSource = "purchase" | "admin" | "referral";

const ERROR_MESSAGES = {
  card_not_found: "Gift card not found.",
  card_disabled: "This card is disabled.",
  expired: "This credit has expired.",
  insufficient_balance: "There isn't enough available balance.",
  invalid_amount: "Enter a valid amount.",
  reason_required: "Enter a reason.",
  key_reused: "This was already submitted with different details. Close the form and try again.",
  hold_not_found: "This payment hold was not found.",
  hold_captured: "This hold has already been spent.",
  hold_released: "This hold has already been released.",
  hold_not_captured: "Nothing has been spent from this hold yet.",
  refund_too_large: "The refund is more than this order spent from the card.",
} as const;

export type GiftCardErrorCode = keyof typeof ERROR_MESSAGES;

export class GiftCardError extends Error {
  constructor(readonly code: GiftCardErrorCode) {
    super(ERROR_MESSAGES[code]);
    this.name = "GiftCardError";
  }
}

async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await requireServiceClient().rpc(name, args);
  if (!error) return data as T;
  if (error.message in ERROR_MESSAGES) throw new GiftCardError(error.message as GiftCardErrorCode);
  throw new Error(`${name} failed: ${error.message}`);
}

export function availableBalance(card: Pick<GiftCardRow, "balance" | "held">) {
  return card.balance - card.held;
}

export function isExpired(card: Pick<GiftCardRow, "expires_at">) {
  return card.expires_at !== null && Date.parse(card.expires_at) <= Date.now();
}

export function giftCardLookupRules(request: Request): RateLimitRule[] {
  const message = "Too many gift card checks. Please wait a few minutes and try again.";
  return [
    ipRule(request, "gift-card-lookup", 10, 15 * 60, message),
    ipRule(request, "gift-card-lookup-daily", 50, 24 * 60 * 60, message),
  ];
}

export async function findGiftCardByCode(input: unknown): Promise<GiftCardRow | null> {
  const code = normaliseGiftCardCode(input);
  if (!code) return null;
  const { data, error } = await requireServiceClient()
    .from("gift_cards")
    .select("*")
    .eq("code_hash", hashGiftCardCode(code))
    .maybeSingle();
  if (error) throw new Error(`Gift card lookup failed: ${error.message}`);
  return data;
}

export function readGiftCardCode(card: Pick<GiftCardRow, "code_encrypted" | "code_hash">) {
  return formatGiftCardCode(decryptGiftCardCode(card.code_encrypted, card.code_hash));
}

export async function issueGiftCard(input: {
  key: string;
  kind: GiftCardKind;
  source: GiftCardSource;
  amount: number;
  expiresAt?: Date | null;
  customerId?: string | null;
  orderId?: string | null;
  actor?: string | null;
  reason?: string | null;
}): Promise<{ card: GiftCardRow; code: string }> {
  const code = generateGiftCardCode();
  const card = await call<GiftCardRow>("issue_gift_card", {
    p_key: input.key,
    p_code_hash: hashGiftCardCode(code),
    p_code_encrypted: encryptGiftCardCode(code),
    p_code_last4: code.slice(-4),
    p_kind: input.kind,
    p_source: input.source,
    p_amount: input.amount,
    p_expires_at: input.expiresAt?.toISOString() ?? null,
    p_customer_id: input.customerId ?? null,
    p_order_id: input.orderId ?? null,
    p_actor: input.actor ?? null,
    p_reason: input.reason ?? null,
  });
  return { card, code: readGiftCardCode(card) };
}

export function holdGiftCard(input: { key: string; cardId: string; amount: number; orderId?: string | null }) {
  return call<GiftCardHoldRow>("hold_gift_card", {
    p_key: input.key,
    p_card_id: input.cardId,
    p_amount: input.amount,
    p_order_id: input.orderId ?? null,
  });
}

export function captureGiftCardHold(holdId: string) {
  return call<GiftCardHoldRow>("capture_gift_card_hold", { p_hold_id: holdId });
}

export function releaseGiftCardHold(holdId: string) {
  return call<GiftCardHoldRow>("release_gift_card_hold", { p_hold_id: holdId });
}

export function refundGiftCard(input: {
  key: string;
  holdId: string;
  amount: number;
  actor?: string | null;
  reason?: string | null;
}) {
  return call<GiftCardHoldRow>("refund_gift_card", {
    p_key: input.key,
    p_hold_id: input.holdId,
    p_amount: input.amount,
    p_actor: input.actor ?? null,
    p_reason: input.reason ?? null,
  });
}

export function adjustGiftCard(input: {
  key: string;
  cardId: string;
  change: number;
  actor: string;
  reason: string;
}) {
  return call<GiftCardRow>("adjust_gift_card", {
    p_key: input.key,
    p_card_id: input.cardId,
    p_change: input.change,
    p_actor: input.actor,
    p_reason: input.reason,
  });
}

export function setGiftCardDisabled(input: {
  key: string;
  cardId: string;
  disabled: boolean;
  actor: string;
  reason: string;
}) {
  return call<GiftCardRow>("set_gift_card_disabled", {
    p_key: input.key,
    p_card_id: input.cardId,
    p_disabled: input.disabled,
    p_actor: input.actor,
    p_reason: input.reason,
  });
}
