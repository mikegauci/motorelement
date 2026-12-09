import type { Metadata } from "next";
import { PolicyPage } from "@/components/shop/legal/PolicyPage";

export const metadata: Metadata = {
  title: "Shipping — Motor Element",
  description:
    "Where we ship, how long production and delivery take, and how tracking works for your custom Motor Element order.",
};

export default function ShippingPage() {
  return <PolicyPage slug="shipping" />;
}
