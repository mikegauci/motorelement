import { captureServerError } from "@/lib/observability/server";
import { referralUrlFor } from "@/lib/referrals/links";
import { referralsOpen } from "@/lib/referrals/settings";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { SharedDesign } from "./designs";

type Owner = Pick<SharedDesign, "customerId" | "orderId">;

async function ownerEmails({ customerId, orderId }: Owner) {
  const db = requireServiceClient();
  const [order, customer] = await Promise.all([
    orderId ? db.from("orders").select("customer_email").eq("id", orderId).not("paid_at", "is", null).maybeSingle() : null,
    customerId ? db.from("customers").select("email").eq("id", customerId).maybeSingle() : null,
  ]);
  const error = order?.error ?? customer?.error;
  if (error) throw new Error(`Shared design owner: ${error.message}`);
  return [order?.data?.customer_email, customer?.data?.email].flatMap((email) => (email ? [email] : []));
}

export async function friendOfferPath(owner: Owner): Promise<string | null> {
  try {
    if (!(owner.customerId || owner.orderId) || !(await referralsOpen())) return null;
    for (const email of await ownerEmails(owner)) {
      const url = await referralUrlFor(email);
      if (url) return new URL(url).pathname;
    }
  } catch (error) {
    await captureServerError(error, "shared_designs", { step: "friend_offer" });
  }
  return null;
}
