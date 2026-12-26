import { siteUrl } from "@/lib/email/layout";
import { isStripeTestMode } from "@/lib/stripe/client";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Tables } from "@/types/supabase";
import { isCreatorCode } from "./codes";
import { CREATOR_DASHBOARD_PATH } from "./terms";

export type CreatorRow = Tables<"creators">;

export function creatorUrl(code: string) {
  return `${siteUrl()}/c/${code}`;
}

export async function getCreator(id: string): Promise<CreatorRow | null> {
  const { data, error } = await requireServiceClient().from("creators").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Creator lookup: ${error.message}`);
  return data;
}

export function creatorDashboardUrl() {
  return `${siteUrl()}${CREATOR_DASHBOARD_PATH}`;
}

export async function findActiveCreator(input: string): Promise<Pick<CreatorRow, "id" | "code"> | null> {
  const code = input.trim().toUpperCase();
  if (!isCreatorCode(code)) return null;
  const { data, error } = await requireServiceClient()
    .from("creators")
    .select("id, code")
    .eq("code", code)
    .eq("test_mode", isStripeTestMode())
    .eq("status", "approved")
    .maybeSingle();
  if (error) throw new Error(`Creator link: ${error.message}`);
  return data;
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

export type DashboardCreator = Pick<CreatorRow, "id" | "code" | "status" | "paypal_email" | "test_mode" | "created_at">;

export async function findCreatorByEmail(email: string): Promise<DashboardCreator | null> {
  const { data, error } = await requireServiceClient()
    .from("creators")
    .select("id, code, status, paypal_email, test_mode, created_at")
    .eq("email", email.trim().toLowerCase())
    .eq("test_mode", isStripeTestMode())
    .in("status", ["approved", "paused"])
    .maybeSingle();
  if (error) throw new Error(`Creator by email: ${error.message}`);
  return data;
}
