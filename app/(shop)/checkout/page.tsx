import { headers } from "next/headers";
import { toShippingCountry } from "@/lib/shop/shipping";
import { CheckoutForm } from "./CheckoutForm";

export default async function CheckoutPage() {
  const detected = (await headers()).get("x-vercel-ip-country");
  return <CheckoutForm detectedCountry={toShippingCountry(detected) ?? "US"} />;
}
