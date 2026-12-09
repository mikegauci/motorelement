import type { Metadata } from "next";
import { PolicyPage } from "@/components/shop/legal/PolicyPage";

export const metadata: Metadata = {
  title: "Terms of Service — Motor Element",
  description:
    "The terms that apply when you use the Motor Element website and order custom car apparel and merch.",
};

export default function TermsPage() {
  return <PolicyPage slug="terms" />;
}
