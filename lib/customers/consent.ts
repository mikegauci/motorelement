import { addCustomerEvent, setMarketingConsent } from "@/lib/supabase/queries/customers";
import { liftMarketingSuppression } from "@/lib/marketing/suppression";

export async function recordCheckoutConsent(customerId: string, orderId: string, email: string | null) {
  if (email) await liftMarketingSuppression(email, "checkout");
  const { data, error } = await setMarketingConsent(customerId, true, "checkout");
  if (error) {
    console.error("[consent] checkout opt-in failed", customerId, error);
    return;
  }
  if (!data?.changed) return;
  await addCustomerEvent({
    customerId,
    type: "consent_granted",
    message: "Opted in to marketing emails at checkout",
    data: { source: "checkout", orderId },
  });
}
