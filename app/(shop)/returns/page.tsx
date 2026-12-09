import type { Metadata } from "next";
import { PolicyPage } from "@/components/shop/legal/PolicyPage";

export const metadata: Metadata = {
  title: "Returns & Refunds — Motor Element",
  description:
    "Our returns and refunds policy for custom, made-to-order Motor Element apparel and merch.",
};

export default function ReturnsPage() {
  return <PolicyPage slug="returns" />;
}
