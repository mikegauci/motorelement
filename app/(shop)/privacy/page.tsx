import type { Metadata } from "next";
import { PolicyPage } from "@/components/shop/legal/PolicyPage";

export const metadata: Metadata = {
  title: "Privacy Policy — Motor Element",
  description:
    "How Motor Element collects, uses and protects your personal data, photos and order details.",
};

export default function PrivacyPage() {
  return <PolicyPage slug="privacy" />;
}
