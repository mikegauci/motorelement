import { addCustomerEvent, setMarketingConsent } from "@/lib/supabase/queries/customers";

export async function recordCheckoutConsent(customerId: string, orderId: string) {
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
