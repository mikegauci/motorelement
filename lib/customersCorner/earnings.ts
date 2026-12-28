import { provenEmail } from "@/lib/creators/session";
import { maskEmail } from "@/lib/creators/dashboard";
import { siteUrl } from "@/lib/email/layout";
import { giftCardSpendingAccess } from "@/lib/giftCards/sales";
import { requireServiceClient } from "@/lib/supabase/storage";
import { designSales, ownerBalance, ownerCredit, ownerForEmail, paypalChangeOpen } from "./owners";
import { ownerLinkPath } from "./terms";

const PAYOUTS_SHOWN = 12;

export interface DesignEarnings {
  sold: number;
  pending: number;
  ready: number;
  earned: number;
}

export interface OwnerPayoutView {
  key: number;
  paidAt: string;
  amount: number;
  method: "paypal" | "credit";
}

export interface OwnerEarnings {
  method: "paypal" | "credit" | null;
  paypal: string | null;
  confirming: string | null;
  pending: number;
  ready: number;
  sending: number;
  paid: number;
  credited: number;
  credit: { last4: string; available: number; usable: boolean } | null;
  payouts: OwnerPayoutView[];
  hasSales: boolean;
}

export interface OwnerAccount {
  proven: boolean;
  earnings: OwnerEarnings | null;
  links: Map<string, string>;
  sales: Map<string, DesignEarnings>;
}

async function designLinks(customerId: string): Promise<Map<string, string>> {
  const { data, error } = await requireServiceClient()
    .from("customers_corner_listings")
    .select("id,link_code")
    .eq("customer_id", customerId)
    .eq("status", "live");
  if (error) throw new Error(`Corner links: ${error.message}`);
  return new Map(data.map((row) => [row.id, `${siteUrl()}${ownerLinkPath(row.link_code)}`]));
}

async function recentPayouts(ownerId: string): Promise<OwnerPayoutView[]> {
  const { data, error } = await requireServiceClient()
    .from("customers_corner_payouts")
    .select("paid_at,amount,method")
    .eq("owner_id", ownerId)
    .eq("status", "paid")
    .order("paid_at", { ascending: false })
    .limit(PAYOUTS_SHOWN);
  if (error) throw new Error(`Corner payouts: ${error.message}`);
  return data.map((row, key) => ({
    key,
    paidAt: row.paid_at!,
    amount: row.amount,
    method: row.method as OwnerPayoutView["method"],
  }));
}

export async function ownerAccount(): Promise<OwnerAccount> {
  const email = await provenEmail();
  const nothing = { proven: email !== null, earnings: null, links: new Map(), sales: new Map() };
  const found = email ? await ownerForEmail(email) : null;
  if (!found) return nothing;
  const links = await designLinks(found.customerId);
  const { owner } = found;
  if (!owner) {
    return {
      ...nothing,
      links,
      earnings: links.size > 0 ? emptyEarnings : null,
    };
  }
  const [balance, credit, payouts, sales, spending] = await Promise.all([
    ownerBalance(owner),
    ownerCredit(owner),
    recentPayouts(owner.id),
    designSales(owner.id),
    giftCardSpendingAccess(),
  ]);
  return {
    proven: true,
    links,
    sales: new Map(
      sales.flatMap(({ listing_id, sold, pending, ready, earned }) =>
        listing_id ? [[listing_id, { sold: sold ?? 0, pending, ready, earned }] as const] : []
      )
    ),
    earnings: {
      method: owner.payout_method as OwnerEarnings["method"],
      paypal: maskEmail(owner.paypal_email),
      confirming: paypalChangeOpen(owner) ? maskEmail(owner.new_paypal_email) : null,
      pending: balance.pending,
      ready: balance.ready,
      sending: balance.sending,
      paid: balance.paid,
      credited: balance.credited,
      credit: credit && { last4: credit.last4, available: credit.available, usable: credit.active && spending !== "closed" },
      payouts,
      hasSales: sales.length > 0,
    },
  };
}

const emptyEarnings: OwnerEarnings = {
  method: null,
  paypal: null,
  confirming: null,
  pending: 0,
  ready: 0,
  sending: 0,
  paid: 0,
  credited: 0,
  credit: null,
  payouts: [],
  hasSales: false,
};
