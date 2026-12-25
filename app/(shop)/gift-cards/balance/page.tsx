import type { Metadata } from "next";
import { BalanceForm } from "@/components/shop/giftCards/BalanceForm";

export const metadata: Metadata = {
  title: "Check your gift card balance | Motor Element",
  description: "See how much is left on your Motor Element gift card or store credit.",
  robots: { index: false, follow: true },
};

export default function GiftCardBalancePage() {
  return (
    <div className="mx-auto max-w-2xl px-6 py-16 md:py-24">
      <h1 className="font-heading text-[44px] leading-none text-white md:text-display">Check your balance</h1>
      <p className="mt-6 text-white/80">Enter the 16-character code from your gift card or store credit.</p>
      <BalanceForm />
    </div>
  );
}
