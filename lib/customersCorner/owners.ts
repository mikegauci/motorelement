import { isStripeTestMode } from "@/lib/stripe/client";
import { customerIdForEmail } from "@/lib/marketing/suppression";
import { allRows } from "@/lib/supabase/pages";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Tables } from "@/types/supabase";

export type OwnerRow = Tables<"customers_corner_owners">;
export type OwnerCommission = Tables<"customers_corner_commissions">;
export type OwnerPayout = Tables<"customers_corner_payouts">;
export type OwnerPerson = OwnerRow & { customers: { name: string | null; email: string | null } | null };

export interface OwnerBalance {
  owner_id: string;
  pending: number;
  ready: number;
  sending: number;
  paid: number;
  credited: number;
  in_review: number;
}

interface DesignSales {
  listing_id: string | null;
  owner_id: string;
  sold: number | null;
  pending: number;
  ready: number;
  earned: number;
}

export function paypalChangeOpen({ new_paypal_expires_at: expires }: Pick<OwnerRow, "new_paypal_expires_at">) {
  return expires !== null && Date.parse(expires) > Date.now();
}

const OWNER_COLUMNS = "*, customers(name, email)";

export async function getOwner(id: string): Promise<OwnerPerson | null> {
  const { data, error } = await requireServiceClient()
    .from("customers_corner_owners")
    .select(OWNER_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Corner owner: ${error.message}`);
  return data as OwnerPerson | null;
}

export async function listOwners(): Promise<OwnerPerson[]> {
  return allRows<OwnerPerson>("Corner owners", (from, to) => requireServiceClient()
    .from("customers_corner_owners")
    .select(OWNER_COLUMNS)
    .eq("test_mode", isStripeTestMode())
    .order("created_at").order("id").range(from, to)
    .returns<OwnerPerson[]>());
}

export async function ownerForEmail(email: string): Promise<{ customerId: string; owner: OwnerRow | null } | null> {
  const customerId = await customerIdForEmail(email);
  if (!customerId) return null;
  const { data, error } = await requireServiceClient()
    .from("customers_corner_owners")
    .select("*")
    .eq("customer_id", customerId)
    .eq("test_mode", isStripeTestMode())
    .maybeSingle();
  if (error) throw new Error(`Corner owner: ${error.message}`);
  return { customerId, owner: data };
}

export async function ownerBalances(): Promise<OwnerBalance[]> {
  return allRows<OwnerBalance>("Corner balances", (from, to) => requireServiceClient()
    .rpc("corner_balances", { p_test_mode: isStripeTestMode() })
    .order("owner_id").range(from, to));
}

export async function ownerBalance(owner: Pick<OwnerRow, "id" | "test_mode">): Promise<OwnerBalance> {
  const { data, error } = await requireServiceClient().rpc("corner_balances", {
    p_test_mode: owner.test_mode,
    p_owner_id: owner.id,
  });
  if (error) throw new Error(`Corner balance: ${error.message}`);
  return data[0] ?? { owner_id: owner.id, pending: 0, ready: 0, sending: 0, paid: 0, credited: 0, in_review: 0 };
}

export async function designSales(ownerId?: string): Promise<DesignSales[]> {
  const { data, error } = await requireServiceClient().rpc("corner_design_sales", {
    p_test_mode: isStripeTestMode(),
    ...(ownerId && { p_owner_id: ownerId }),
  });
  if (error) throw new Error(`Corner design sales: ${error.message}`);
  return data;
}

export async function ownerCredit(owner: Pick<OwnerRow, "gift_card_id">) {
  if (!owner.gift_card_id) return null;
  const { data, error } = await requireServiceClient()
    .from("gift_cards")
    .select("id, code_last4, balance, held, status")
    .eq("id", owner.gift_card_id)
    .single();
  if (error) throw new Error(`Corner credit: ${error.message}`);
  return { id: data.id, last4: data.code_last4, available: data.balance - data.held, active: data.status === "active" };
}
