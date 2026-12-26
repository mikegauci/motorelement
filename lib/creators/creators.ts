import { siteUrl } from "@/lib/email/layout";
import { isStripeTestMode } from "@/lib/stripe/client";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Tables } from "@/types/supabase";
import { isCreatorCode } from "./codes";

export type CreatorRow = Tables<"creators">;

export function creatorUrl(code: string) {
  return `${siteUrl()}/c/${code}`;
}

export async function getCreator(id: string): Promise<CreatorRow | null> {
  const { data, error } = await requireServiceClient().from("creators").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Creator lookup: ${error.message}`);
  return data;
}

export async function findActiveCreatorCode(input: string): Promise<string | null> {
  const code = input.trim().toUpperCase();
  if (!isCreatorCode(code)) return null;
  const { data, error } = await requireServiceClient()
    .from("creators")
    .select("code")
    .eq("code", code)
    .eq("test_mode", isStripeTestMode())
    .eq("status", "approved")
    .maybeSingle();
  if (error) throw new Error(`Creator link: ${error.message}`);
  return data?.code ?? null;
}

export async function creatorIdForPromotion(promotionCodeId: string): Promise<string | null> {
  const { data, error } = await requireServiceClient()
    .from("creators")
    .select("id")
    .eq("promotion_code_id", promotionCodeId)
    .maybeSingle();
  if (error) throw new Error(`Creator for code: ${error.message}`);
  return data?.id ?? null;
}

export async function attributeOrderToCode(orderId: string, promotionCodeId: string) {
  const { error } = await requireServiceClient()
    .from("orders")
    .update({ creator_id: await creatorIdForPromotion(promotionCodeId) })
    .eq("id", orderId);
  if (error) throw new Error(`Creator order: ${error.message}`);
}
